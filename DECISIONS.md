# Technical Decisions

## 1. PostgreSQL owns inventory, MongoDB stores orders

**Decision:** PostgreSQL holds `events`, `ticket_tiers` and `reservations`. A reservation in
`CONFIRMED` status is the sale. MongoDB holds `orders` as immutable purchase documents (a snapshot of
event, tier, unit price, total and customer), keyed by an order id generated in PostgreSQL and unique
on `reservationId`.

**Why:** Never overselling means checking and writing capacity, active holds and confirmed quantities
in one atomic step, which only a single transactional store can do, so availability is computed from
PostgreSQL alone. An order is written once, read by id and document-shaped. Availability never reads
it, so a late or retried write can neither oversell nor lose a sale.

**Alternatives considered:**

- Events in MongoDB, everything else in PostgreSQL: no cross-database write, but `GET /events` needs
  an application-level join, the tier → event foreign key is lost, and MongoDB would hold four
  fixed-shape documents with no real benefit.
- Reservations in MongoDB with a TTL index: the TTL monitor runs about every 60 s, so expired holds
  keep counting; deleting them makes an expired reservation indistinguishable from a missing one
  (410 vs 404); and the availability check would span two databases.

**Risks / limitations:** "Confirmed" lives in two places. PostgreSQL is written first and is
authoritative. If the process dies before the MongoDB write, the order document is missing until a
retried confirm or the reconciler writes it, normally within a minute (see #4).

## 2. Reservation state machine and expiry

**Decision:** Stored statuses are `HELD`, `CONFIRMED` and `CANCELLED`. Expiry is derived, never
written: a hold is active iff `status = 'HELD'` and `expires_at` is later than PostgreSQL's clock.
Which reading of the clock depends on the statement: confirm and cancel use `clock_timestamp()`,
the time their check actually runs, including the re-check after a row-lock wait; the reserve
check and the new hold's expiry use `statement_timestamp()`, taken after the tier lock is granted;
single-statement reads use `now()`. `EXPIRED` is a read-time status for a `HELD` row past
`expires_at`, returned by `GET /reservations/:id` (#11). Every transition is a conditional
`UPDATE`, so only an active hold can move.

| Request \ state | Active hold | Expired hold | `CONFIRMED`          | `CANCELLED`      | Missing |
| --------------- | ----------- | ------------ | -------------------- | ---------------- | ------- |
| Confirm         | 200 + order | 410          | 409 + existing order | 409              | 404     |
| Cancel          | 200         | 409          | 409                  | 200 (idempotent) | 404     |

**Why:** No lag window: an expired hold stops counting toward availability, and can no longer be
confirmed, from the instant it expires, on every API instance. One boundary rule (`>`) is used
everywhere. A confirm and a reserve on the same tier never overlap (#3), and a confirm reads the
clock only once it holds the tier, so once a reserve has treated a hold as released, no confirm can
commit it. A confirm whose check ran just before expiry still commits, holding the tier until it
does, and the reserve that waited for it then counts the sale. Cancel is a soft delete (the row is kept), so a cancelled reservation stays
distinguishable from a missing one.

**Responses the spec leaves open:** cancelling a `CANCELLED` reservation returns 200, so a retried
DELETE gets the same answer; confirming a `CANCELLED` one returns 409 `RESERVATION_CANCELLED`.

**Alternatives considered:** A sweeper that writes `EXPIRED` — the status would only be correct
after its next run, so it can't be the source of truth; as a cleanup job it adds a process with no
correctness benefit. 409 on a repeated cancel — punishes a legitimate retry.

**Risks / limitations:** Expired holds stay `HELD` in storage and in the partial index
`ix_reservations_tier_counted`; at this scale that costs nothing, in production an archival job
would trim them. Reservations for events that already took place are allowed: the spec doesn't
forbid them and its seed dates are in the past; production would reject them.

## 3. Preventing overselling

**Decision:** `POST /reservations` runs one transaction: lock the tier row
(`SELECT … FOR UPDATE`, filtered by the event so a tier can't be booked under another event), sum
confirmed sales plus active holds for that tier, then insert the hold with the tier's current price
or return 409 with `available` and `requested`. A confirm takes a share lock on the same tier row
(`FOR SHARE`) before its guarded `UPDATE` (#4).

**Why:** Reservations on the same tier serialize on one row lock, so the check and the insert act as
one step; different tiers don't block each other. Without the confirm's share lock, a confirm that
checked a hold just before it expired could commit just after, while a reserve that had already
stopped counting that hold took its tickets: an oversell at the expiry boundary. With it, a confirm
and a reserve on one tier take turns; confirms share the lock, so they don't queue behind each
other. This relies on READ COMMITTED (PostgreSQL's
default): the sum is a new statement, read after the lock is granted, so it sees every hold the
previous lock holder committed. Under REPEATABLE READ the snapshot could predate the wait and the
check could oversell.

**Alternatives considered:** A `remaining` counter on the tier, decremented by a guarded UPDATE —
expired holds would have to give tickets back, which needs a job, and a lagging job shows tickets as
taken when they aren't. SERIALIZABLE with retries — correct, but adds retry logic for no gain at
this scale.

**Risks / limitations:** All reservations for one tier queue behind one lock, and confirms make them
wait too: fine here, a hot spot under very high traffic. Verified by tests that fire 25 concurrent
requests at a 5-seat tier (exactly 5 succeed) and mixed quantities at a 7-seat tier; both fail when
the lock is removed. Two tests hold a lock across a hold's expiry to pin the boundary: a confirm in
flight racing a new reserve (exactly one gets the single ticket; without the share lock both
succeed), and a confirm that only gets the tier after expiry (410; with `now()` instead of
`clock_timestamp()` it confirms an expired hold). The
price is copied onto the reservation, so a confirm never charges a different price.

## 4. Confirm across PostgreSQL and MongoDB

**Decision:** Confirm writes PostgreSQL first, then MongoDB:

1. In one transaction: a share lock on the tier (#3), then one guarded `UPDATE`
   (`status = 'HELD' AND expires_at > clock_timestamp()`) that sets `CONFIRMED`, a new `order_id`
   and `confirmed_at`. This statement is the sale.
2. Insert the order document with `_id = order_id`. A duplicate-key error on `_id` means it was
   already written.
3. Set `order_synced_at`.

If the `UPDATE` matches no row, a read explains why (404, 410 or 409). A 409 for an already
confirmed reservation tries steps 2–3 again and returns the existing order in `details.order`,
built from PostgreSQL; if MongoDB fails during that retry, the failure is logged and the answer is
still the 409 with the order.

**Why:** There is no transaction across the two databases, so the write order decides what a crash
leaves behind. Writing PostgreSQL first means a crash can only leave a sale without its order
document, never an order without a sale, and the sale already counts against availability. The
order id is fixed in step 1, so any number of retries write exactly one order. A client that lost
the first response gets its order back with the 409 that the spec requires.

**Failure scenarios:**

- Process dies after step 1: the reservation is `CONFIRMED` with `order_synced_at IS NULL`. The
  next confirm attempt, or the reconciler, writes the order with `confirmedAt` taken from
  PostgreSQL (the sale time, not the repair time). Covered by tests.
- MongoDB rejects the write after step 1: the client gets a 500, the sale stands, and a retry or
  the reconciler completes it. A retry while MongoDB is still failing gets the 409 with the order,
  and the document is written later. Covered by tests that make the real insert fail.
- Two confirms at once: the second waits on the row lock, re-checks the `WHERE`, matches nothing
  and returns 409 with the same order. Ten concurrent confirms produce one 200 and one document.
- Confirm racing cancel: exactly one wins; the loser gets 409, and an order exists iff the
  reservation is `CONFIRMED`. Covered by a 15-round race test.

**Alternatives considered:** MongoDB first — a crash would leave an order for a reservation that
then expires or is cancelled: an order without a sale. Undoing step 1 in a `catch` when MongoDB
fails — the undo can fail too, and it would release tickets that were sold.

**Reconciliation:** a timer inside the API re-runs steps 2–3 for sales with
`order_synced_at IS NULL` that were confirmed more than 30 seconds ago, in batches of 100, every 30
seconds. Each run is scheduled when the previous one ends, so runs never overlap; a sale that fails
is logged and retried on the next run without blocking the rest of its batch. Shutdown waits for a run in
progress before closing the databases. `npm run reconcile` runs it once, for manual use or an
external scheduler.

**Why the timer lives in the API:** nothing else to deploy, and 30-second runs need no cron (whose
resolution is one minute). Racing a retried confirm, or another API instance, is safe because the
order id is fixed and the write is idempotent; the 30-second grace only avoids duplicate work.

**Risks / limitations:** With several API instances every one of them reconciles; still correct,
but duplicate work. Production would claim rows with `FOR UPDATE SKIP LOCKED` or run the loop in a
single worker. A 500 for a sale that did happen is honest but can confuse a client; a retry returns
409 with the order. The reconciler only looks at `order_synced_at`: an order document deleted by
hand after it was marked synced is not rewritten; that would need a periodic comparison of both
stores. Batches take the oldest pending sales first, so 100 or more sales that fail every time
would keep newer ones from being reached; a failure counter or backoff column would fix that, and
such failures are logged on every run.

## 5. Invariants enforced by the database

**Decision:** CHECK constraints on `reservations`: `status IN ('HELD', 'CONFIRMED', 'CANCELLED')`;
`(status = 'CONFIRMED') = (order_id IS NOT NULL AND confirmed_at IS NOT NULL)`; `order_synced_at`
only on a confirmed row; an idempotency key only together with its request hash
(`ck_reservations_idempotency_pair`, #22); positive quantity, non-negative price. `order_id` is
unique, and so is a non-null idempotency key (`ux_reservations_idempotency_key`).

**Why:** A bug in the service layer can't store a sale without an order id, or void a sale: when the
cancel guard was removed in a test, the database rejected the cancel of a confirmed reservation
instead of silently voiding it.

**Alternatives considered:** Validation in application code only — any new or buggy code path could
still write an inconsistent row.

**Risks / limitations:** Each confirm must set status, order id and sale time in the same statement,
which it does.

## 6. Error model

**Decision:** One error shape for every endpoint: `{ error: { code, message, fields?, details? } }`.
Services throw typed errors (404, 409, 410); a Zod failure becomes 400 `VALIDATION_ERROR` with one
message per field; one module (`error-handler.ts`) writes every error response: the Express error
handler, plus the 404 for unknown routes. Malformed JSON is 400,
an oversized body 413, and anything unexpected a logged, generic 500.

- `code` names the reservation's state, the HTTP status follows the spec: `RESERVATION_EXPIRED` is
  410 on confirm and 409 on cancel.
- An unknown event, or a tier that doesn't belong to the event, in the `POST /reservations` body is
  404 (`EVENT_NOT_FOUND`, `TIER_NOT_FOUND`); a malformed id there is 400. A malformed reservation id
  in the URL is 404: it can't match any reservation. A URL id that isn't even valid
  percent-encoding (`/events/%E0`) fails in the router before any controller runs; it is also a
  404, with the generic `NOT_FOUND` code.

**Why:** The frontend reads one shape and branches on `code`, so "sold out" and "already confirmed"
are told apart without parsing messages. A missing event can't be fixed by editing the form, so it
isn't reported as a field error.

**Alternatives considered:** RFC 9457 `problem+json` — more fields than the UI needs; the shape maps
onto it if required. 400 for an unknown event or tier — it is in the spec's list of body rules, but
it mixes "you typed something wrong" with "that resource doesn't exist".

**Risks / limitations:** The backend's `ErrorCode` and the frontend's `ApiErrorCode` are kept in
sync by hand; there is no shared package.

## 7. Schema migrations

**Decision:** The PostgreSQL schema is created by TypeORM migrations, listed explicitly in
`src/migrations/index.ts`; `synchronize` is off. Migrations run by command
(`npm run migration:run`; `npm run db:deploy` adds the seed, and is what the one-shot `migrate`
service runs in Docker, #19). The server does not run them: it
refuses to start if any are pending. MongoDB has no migrations; the server creates the order
indexes before it accepts requests.

**Why:** Schema changes are reviewable SQL with a `down()`, and two API instances never race to
migrate the same database at boot. Generated migrations are reviewed: TypeORM matches CHECK
constraints by name, so a changed expression (migration 2) had to be written by hand.

**Alternatives considered:** `synchronize: true` — convenient, but it can drop columns and leaves no
history. Running migrations at boot — simple, but every instance would try at once.

**Risks / limitations:** Tests revert and re-apply every migration and assert that the entities and
the schema have no drift.

## 8. Integration tests against real databases

**Decision:** Tests that touch a database run against real PostgreSQL 18 and MongoDB 8 started by
Testcontainers (the same images as `docker-compose.yml`), with migrations applied once per run.
Unit tests (validation, error handler, configuration) run without Docker.

**Why:** The guarantees that matter (row locks, conditional updates, CHECK constraints, duplicate
keys) live in the databases, so mocks would test nothing. Concurrency tests fire real parallel HTTP
requests. Each race test was checked to fail when its guard is removed.

**Alternatives considered:** The compose databases — tests would share and dirty the development
data. In-memory substitutes (pg-mem, mongodb-memory-server) — they don't reproduce PostgreSQL's
locking.

**Risks / limitations:** `npm test` needs a running Docker daemon. Test files share one database
and run one at a time.

## 9. Seed data

**Decision:** The four events and nine tiers from the assessment are inserted in one transaction
with fixed ids and `ON CONFLICT DO NOTHING`. Prices are stored in integer cents, dates in UTC.

**Why:** Running the seed again, or two seeds at once, inserts nothing twice. Fixed ids make
links, tests and manual `curl` calls stable across machines. Integer cents avoid floating-point
rounding in totals.

**Risks / limitations:** The seed never updates an existing row: changing a seeded price requires
a migration or a manual update.

## 10. Availability calculation

**Decision:** Availability is never stored. `GET /events` and `GET /events/:id` compute
`capacity − confirmed − active holds` for every tier in one query: reservations that count are
summed per tier in a single grouped subquery and joined to the tiers. The reserve check uses the
same definition of "counts" (`countsAgainstCapacity`), so the number a user sees and the number
the 409 reports come from one rule.

**Why:** A stored counter would need every confirm, cancel and expiry to update it, and expiry
happens without any write (#2). Computing it on read is always current, and one grouped query keeps
the cost flat as events and tiers grow (no query per event or per tier; a test asserts one query).

**Alternatives considered:** A counter column maintained on each write — fast to read, but it
drifts unless expiry also writes, which brings back the sweeper. A query per tier — simpler code,
N+1 queries.

**Risks / limitations:** The listing scans every counted reservation on each request; at large
scale it would need caching or a maintained counter reconciled against this query. The listing
clamps availability at 0 (`GREATEST`), so an oversell, which the reserve lock prevents, would show
there as "sold out" rather than a negative number; the reserve check doesn't clamp. The number is a
snapshot: it can change before the user reserves, and the reserve check (#3) is what decides.

## 11. `GET /reservations/:id`, an endpoint the spec doesn't list

**Decision:** Added `GET /reservations/:id`, returning the same shape as `POST /reservations`, with
`status` showing the current state (`HELD`, `CONFIRMED`, `CANCELLED` or the derived `EXPIRED`) and
`order: { id, status }` set once the reservation is confirmed (`null` before). A missing or
malformed id is 404.

**Why:** The reservation page (`/reservations/:id`) must survive a reload or a shared link; without
this endpoint it could only show data kept in client memory from the create response. `order` is
read from PostgreSQL, so it appears the moment the sale commits, even while the MongoDB document is
still being written.

**Alternatives considered:** Keeping the reservation only in client state — the page breaks on
reload, and it can't show that a hold expired or was confirmed in another tab.

**Risks / limitations:** Anyone with a reservation id can read it, customer name and email
included, and confirm or cancel it: there is no authentication in scope, on this endpoint or on
the existing ones. UUIDv7 ids are not guessable at random, but they are
not a secret either.

## 12. Frontend data layer: RTK Query with tag invalidation

**Decision:** Every API call goes through one RTK Query `createApi` (`frontend/src/api/api.ts`);
components use its generated hooks and never call `fetch`. Queries provide `Event` and
`Reservation` tags, and mutations invalidate what they change: creating a reservation invalidates
its event and the events list, **also when it fails** (a 409 means the shown availability was
stale); cancelling invalidates the reservation and every event; confirming invalidates only the
reservation. Every page refetches its data on mount (`refetchOnMountOrArgChange`), the events list
included, so going back to it never shows availability from an older cache entry.

**Why:** The UI is almost entirely server state. Tags make "refresh availability after a 409", which
the spec requires, a declaration instead of a refetch call someone has to remember. Confirming
doesn't touch events because it doesn't change availability: the hold already counted. A test
checks each refresh against a mock API whose availability changes, including the 409 case.

**Alternatives considered:** `createAsyncThunk` with hand-written slices — a slice, a status field
and three reducers per endpoint, and every place that changes availability must refetch by hand.
No custom `useAppDispatch` / `useAppSelector`: nothing reads the store outside RTK Query's hooks.

**Risks / limitations:** Shown availability is a snapshot. There is no polling, so another
customer's purchase appears on the next refetch (entering a page, or after a mutation); the backend
still rejects anything stale with 409. Cancel refetches all events because the DELETE call doesn't
carry the event id; with four events that costs nothing, with many it would need the id.

## 13. The UI follows the server's status and error codes

**Decision:** The frontend mirrors the API error shape (#6) in `ApiErrorCode` and normalizes every
failure (API error, network error, non-JSON body) through `getApiError`. Screens branch on `code`,
not on messages. On the reservation page, the status comes from the server: a confirm or cancel
failure that means "the reservation changed" (`RESERVATION_EXPIRED`,
`RESERVATION_ALREADY_CONFIRMED`, `RESERVATION_CANCELLED`, `RESERVATION_NOT_FOUND`) is not shown as
an error; the reservation is refetched and its new status view explains it. Other failures, such as
a network error or a 500, are shown as messages while the hold is still open, and the actions stay
available; only the latest action's error is shown. A confirm that fails after the sale was saved
(#4) refetches a confirmed reservation, so the page shows the order, not the error. When a refetch
fails, the last data stays on screen under a "Couldn't refresh" warning with Retry, which keeps the
actions, an open reserve dialog and its typed values; only a first load that fails replaces the
page with an error.

**Why:** A 409 means three different things (sold out, already confirmed, cancelled), and each needs
a different reaction. Letting the refetched status drive the view makes confirm idempotent for the
user too: a retry that gets "already confirmed" shows the order instead of an error.

**Alternatives considered:** One alert per error code — it would repeat what the status view already
says, and could contradict it after the refetch.

**Risks / limitations:** `ApiErrorCode` is kept in sync with the backend by hand (see #6).

## 14. Reserve form: React Hook Form + Zod, as hints only

**Decision:** The reserve dialog validates with React Hook Form and a Zod schema built from the
tier's current availability (`makeReservationSchema(available)`): quantity is a whole number between
1 and what's available, name is required, email is required and valid. The backend DTO's length
limits (name 200 characters, email 254) and its rule against control characters in the name are
mirrored. The form's field names match the request body, so a 400 `VALIDATION_ERROR` puts each
server message under its field. A 409 shows "only N left, you asked for M" from the error's
`details` and keeps the dialog open; because the event refetches (#12) and the dialog reads the tier
from the latest data, the quantity cap updates at once (covered by a test).

Each request carries an `Idempotency-Key` (#22): a random UUID tied to the request body. Sending
the same body again reuses it; changing any field, or a 4xx answer, which created nothing, starts a
new key. After a network error or a 5xx the hold may exist, so re-sending keeps the key and gets
that hold back instead of a second one (covered by tests that fail when either rule is removed).

**Why:** Fast feedback without a round trip, while the backend stays the only judge: it re-validates
everything, and the tests show a message only the server knows landing under its field. Zod keeps
the same validation language as the backend. The key exists because a lost response is
indistinguishable from a failed request: without it, the natural retry would hold tickets twice.

**Alternatives considered:** Formik + Yup — equivalent, but a second schema library next to the
backend's Zod. A fixed cap read when the dialog opens — stale right after a 409. One key per
dialog opening — a retry after lowering the quantity would reuse it with another body and get a
409 `IDEMPOTENCY_KEY_REUSED`.

**Risks / limitations:** The key lives only in the open dialog: closing it or reloading the page
and reserving again sends a new key, so that retry can still create a second hold, which expires
after 10 minutes if no one confirms it. `crypto.randomUUID` exists only on HTTPS or localhost, so
the key falls back to `crypto.getRandomValues` when the app is opened over HTTP at another address.

## 15. Reservation page: a countdown that defers to the server

**Decision:** A held reservation shows a `mm:ss` countdown and the absolute expiry time. When the
countdown reaches zero the page shows the hold as expired at once and refetches the reservation
once, so the server confirms `EXPIRED`. After confirming, the order id is shown from the confirm
response, and from `reservation.order` after a reload. Confirm and Cancel are both disabled while
either request runs. Cancel asks first ("Cancel this reservation?", with "Keep reservation"
focused), because releasing a hold can't be undone and the tickets may be gone right after; confirm
doesn't ask, because it is what the page is for and the countdown already shows what is at stake.

**Why:** Waiting for the server would leave a Confirm button that is about to fail; trusting only
the client clock would let a wrong clock decide. Confirming late is still safe, because the backend
answers 410 and the page moves to the same expired view (#13).

**Alternatives considered:** Showing only the expiry time — the guide asks for a useful
presentation, and a countdown says how long is left without arithmetic. Polling the reservation —
more requests, and expiry is already known from `expiresAt`.

**Risks / limitations:** The countdown uses the client clock. If it runs ahead of the server, the
page shows "expired" a few seconds early and keeps showing it even if the server still says `HELD`;
if it runs behind, a confirm gets 410. Returning the server time with the reservation would let the
client correct the offset.

## 16. Dates: event times in UTC, the hold in local time

**Decision:** Event dates are formatted with a fixed `en-US` locale and an explicit UTC zone
("Sat, Oct 10, 2026, 6:00 PM UTC"). The hold's expiry is shown in the viewer's local time, next to
the countdown. Money arrives as integer cents and is formatted only for display.

**Why:** The data model stores no venue time zone, so converting an event time to the viewer's zone
would show each viewer a different hour for the same event; the seed data is defined in UTC. A hold
is relative to "now", so local time is the useful one there. A fixed locale keeps the UI and the
tests identical on every machine (tests run with `TZ=UTC`).

**Alternatives considered:** The browser's locale and zone everywhere — friendlier for event dates
only if the venue zone were known; it isn't.

**Risks / limitations:** Showing local event times would need a venue time zone in the model.

## 17. Serving the frontend and proxying the API through Vite

**Decision:** The frontend calls `/api/*` on its own origin, and Vite forwards those requests to the
backend with the `/api` prefix removed. Locally, `npm run dev` does this. In Docker Compose, the
frontend image runs `npm run build` (type check and bundle) and serves the result with
`vite preview` on port 5173, which reuses the same proxy settings. The target is
`http://localhost:3000` by default, and `API_PROXY_TARGET` (`http://backend:3000`) in Compose.

**Why:** The browser sees a single origin, so the backend needs no CORS configuration; the spec
allows the frontend to be "proxied through Vite". Docker serves the real build, so a type error or a
broken bundle fails the image build instead of reaching the browser. The base URL is one setting
(`VITE_API_BASE_URL`), which the tests use to point at the mock API.

**Alternatives considered:**

- Calling `http://localhost:3000` directly — needs CORS on the backend and a different URL per
  environment in the frontend.
- The dev server in Docker — serves unbundled source and never proves that the build works.
- nginx serving the static build with an `/api` reverse proxy — closest to production, but one more
  configuration file and process for a proof of concept.

**Risks / limitations:** `vite preview` is not meant to be a production server; production would
serve the static files from nginx or a CDN with the same `/api` reverse proxy. In Compose the
frontend waits for the backend's healthcheck; if the backend restarts later, the proxy returns
errors until it is back, and the UI shows its error state with Retry.

## 18. Frontend tests: real store, mocked network

**Decision:** Component and page tests render with the real Redux store (a fresh `makeStore()` per
test) and a memory router; only the network is mocked, with MSW. A request without a handler fails
the test that made it: the setup records it and throws in `afterEach`, because MSW's own `'error'`
mode only logs and turns it into a network error that a test may never look at.
Handlers return the happy path from seed-shaped fixtures, and each test overrides the routes it
needs (errors, 409s, state changes between calls). Tests assert what the user sees and what reached
the API, not which functions were called. Timers are faked only where a countdown is tested.

**Why:** Mocking at the HTTP boundary exercises the RTK Query cache, the tag invalidation and the
error handling exactly as they run in the app. A fresh store per test keeps cached data from leaking
between tests.

**Alternatives considered:** Mocking the generated hooks or thunks — the tests would pass while the
data layer is broken.

**Risks / limitations:** The MSW handlers follow the API contract by hand. If the backend changes a
response shape, the frontend tests keep passing; only an end-to-end test against the real backend
would catch it, and there isn't one.

## 19. Running with Docker Compose

**Decision:** `docker compose up` runs PostgreSQL, MongoDB, a one-shot `migrate` service (pending
migrations, then the idempotent seed), the API and the frontend. The API starts only after
`migrate` exits successfully and MongoDB is healthy; its own healthcheck calls `GET /health`. The
backend image is multi-stage and runs compiled JavaScript as a non-root user. Redis, present in an
early compose file, was removed.

**Why:** A clean machine gets a migrated, seeded system with one command, and the API never runs
against a missing schema (it would refuse to start anyway, see #7). Migrating in a separate one-shot
container means several API replicas never race to migrate. `/health` only reports that the process
answers: the server already refuses to start without its databases, and a MongoDB outage shouldn't
mark the API down when reserve, cancel and the listings only need PostgreSQL. Nothing needed Redis:
availability can't live in a cache without reopening the oversell problem (#3, #10).

**Alternatives considered:** Running migrations when the API boots — simpler, but every replica
would try at once. Seeding from an init script mounted into PostgreSQL — runs only on an empty
volume and bypasses the migrations.

**Risks / limitations:** Verified from scratch with fresh volumes: the stack comes up healthy and a
reserve → confirm → order round trip works inside it. Also tested against the running stack:
killing the API mid-confirm on either side of the PostgreSQL commit, and stopping MongoDB, ends with
one order per sale. If PostgreSQL goes down while the API runs, requests fail fast with a generic
500 rather than a 503, and `/health` still answers 200; a readiness check on PostgreSQL would let an
orchestrator stop routing traffic. When PostgreSQL is down at startup, the API exits and the restart
policy retries until it is back. Credentials are development defaults overridable through
environment variables; production would use a secrets store.

## 20. Project structure and layering

**Decision:** The backend is split by feature (`src/modules/{events,reservations,orders}`), each
with only the layers it uses: routers → controllers (parse the input, call one service, respond) →
services (rules and data access) → TypeORM entities or Mongoose models. Orders has no HTTP surface,
so it has no controller or router. Next to those layers, a module keeps its request and response
contracts in `dtos/`, and its internal types and constants in `types/` and `constants/`. Shared
code lives in `src/shared/{http,db,logging}`. There is no repository layer: services hold their
SQL. The frontend is split the same way: `src/api` (the one RTK Query API, the API types and
errors), `src/app` (store, routes, layout, shared pages and alerts),
`src/features/{events,reservations}` (each with `pages`, `components` and, where needed, `hooks`,
`validation` and `utils`) and `src/lib` (formatting).

**Why:** The guarantees live in a few SQL statements whose order matters: the tier lock, the sum
and the insert of a reserve in one transaction (#3); the tier lock and the guarded `UPDATE` of a
confirm; the guarded `UPDATE` of a cancel (#2, #4). A repository would split them into generic
methods that invite the read-then-check-then-write bug, and mocking it in service
tests would test nothing; the services are covered by integration tests against real databases
instead (#8). Folders by feature keep a change to one flow in one place.

**Alternatives considered:** A repository per entity — more files, and the rules that prevent
overselling would hide behind methods like `findTier` and `insertReservation`. Folders by layer
(`controllers/`, `services/`) — every feature change touches five folders. Modules that talk only
through facades — a boundary three modules don't need.

**Risks / limitations:** Rules and SQL share a file, so a rule can't be unit-tested without a
database. Modules import each other directly: reservations uses the events entities and the orders
service, and events uses the availability rule from reservations, so the two modules depend on each
other; a larger codebase would move the shared pieces into their own module. The only import cycle
that exists at runtime is `EventEntity` ↔ `TicketTierEntity` (the two sides of one relation): it
is safe under ESM because the decorators reference the other class through `() => …` and the
properties are typed `Relation<…>`, so neither class is read while the other module is still
loading. `reservation.dto.ts` and `reservations.types.ts` also import each other, but only with
`import type`, which TypeScript erases from the compiled code.

## 21. Structured logs without customer data

**Decision:** The API logs JSON lines with pino. `pino-http` writes one line per request when its
response finishes (method, path, status, duration) under a request id, which is returned in
`X-Request-Id` and bound to `req.log`, so the error handler's log of a 500 carries the same id. A
client's `X-Request-Id` is kept only if it matches `[\w.-]{1,128}`. 4xx log at `info`, 5xx at
`error`; `/health` is not logged. Errors are serialized from an allow-list: type, message, stack,
SQLSTATE `code`, `constraint`, `table`, `column` and the SQL `query`, which holds `$n` placeholders.

**Why:** The first version logged whole error objects with `console.error`, and a TypeORM
`QueryFailedError` carries the query `parameters` and the driver's `detail` ("Failing row contains
(…)"): a failed insert wrote the customer's name and email to the logs. An allow-list stays safe
when a library adds a field; a deny-list would leak it. `pino-http` replaces a custom `err`
serializer with its own unless it is passed again, which is why `createRequestLogger` passes it;
a test feeds a request whose error carries the customer's email and checks that no log line
contains it. A request id ties a 500 to the request that caused it, and a sold-out 409 is an
expected answer, not an error.

**Alternatives considered:** Keeping `console` and logging only `name` and `message` — fixes the
leak but leaves no per-request line and no correlation. pino's `redact` paths — a deny-list, so a
new field would leak. Winston — slower, and nothing here needs its transports.

**Risks / limitations:** Error messages are kept, and PostgreSQL puts the offending value in some of
them (an invalid uuid, for instance); the inputs that reach SQL are validated first, so those are
ids, not personal data. The request line logs the URL with its query string, so a future query
parameter with personal data would be logged. The id is not sent on to MongoDB or PostgreSQL, and
the reconciler's lines have none. Shipping, retention and alerting are left to the platform that
collects stdout.

## 22. Idempotent reserve with an optional Idempotency-Key

**Decision:** `POST /reservations` accepts an optional `Idempotency-Key` header (1–255 printable
ASCII characters, no spaces; anything else is a 400 on that header). The key and a SHA-256 of the
validated body are stored on the reservation, under a partial unique index. A retry with the same
key and body gets the reservation the key created: 201, the same `Location`, `Idempotent-Replayed:
true`, and the reservation as it is now (it may be CONFIRMED or EXPIRED by then). The same key with
a different body is a 409 `IDEMPOTENCY_KEY_REUSED` that reveals nothing about the first request; the
event and tier are checked first, so if the new body names an unknown event or tier the answer is
that 404. Without a key the endpoint behaves as before.

**Why:** A client that loses the response to a reserve and retries would create a second hold. It
can't oversell (it goes through the same lock and check, #3), but it blocks tickets other buyers
could take until it expires. The key is looked up inside the reserve transaction, after the tier
lock, so a retry of the same request waits for the first, sees its row and returns it, even if
the tier has sold out since. A reused key for another tier takes another lock; there the unique
index rejects the second insert, and that request reads the winner's row and answers the 409.
Tests cover the replay, a replay after the tier sold out, a replay after confirm, the 409, eight
racing retries (one row), the two-tier race and a malformed key. Removing the lookup after the
lock fails the sold-out replay; removing the unique-violation recovery fails the two-tier race.

**Alternatives considered:** A separate idempotency table storing each response (as Stripe does) —
reusable for every POST, but the stored response is written apart from the reservation and needs
its own concurrency handling; only one endpoint needs it here. Deduplicating on email, tier and
quantity — no client change, but it would block a customer's legitimate second purchase.

**Risks / limitations:** Keys never expire and are global, not per client, since there are no
accounts: a reused key always maps to its first reservation. A replay needs the same body, customer
data included, so it can't be used to read someone else's reservation. The replay returns the
current state, not a byte-for-byte copy of the first response. Only reserve takes a key: confirm
and cancel are already safe to retry (a repeated cancel answers 200, a repeated confirm a 409 with
the order; #2, #4).
