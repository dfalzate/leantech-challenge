# Ticket Reservation System

Customers browse events, hold tickets for 10 minutes, and confirm the hold into a permanent order
or release it. Holds that aren't confirmed in time expire on their own. The system never sells
more tickets than a tier has, even under concurrent requests.

- **Backend:** Node.js 26, Express 5, TypeScript, Zod, TypeORM (PostgreSQL 18), Mongoose
  (MongoDB 8). See [`backend/README.md`](backend/README.md).
- **Frontend:** React 19, TypeScript, Vite, Redux Toolkit (RTK Query), React Router, MUI. See
  [`frontend/README.md`](frontend/README.md).
- **Design decisions:** [`DECISIONS.md`](DECISIONS.md) — what was chosen, why, the alternatives
  and the known limitations.

## Run it

Requires Docker.

```bash
docker compose up --build
```

| Service    | What it is                                                 | URL                   |
| ---------- | ---------------------------------------------------------- | --------------------- |
| `frontend` | The web app; forwards `/api/*` to the backend              | http://localhost:5173 |
| `backend`  | REST API                                                   | http://localhost:3000 |
| `migrate`  | One-shot: applies database migrations and seeds the events | exits when done       |
| `postgres` | Events, ticket tiers and reservations (source of truth)    | localhost:5433        |
| `mongo`    | Orders (immutable purchase documents)                      | localhost:27017       |

The backend starts only after `migrate` succeeds, so the first `up` on a clean machine comes up
migrated and seeded. Running it again is safe: no migrations are pending and the seed skips existing
rows. `docker compose down -v` removes the data.

## Environment variables

Nothing has to be set: `docker compose up --build` works with the defaults. Docker Compose and the
packages use the same names. Compose reads them from the shell or a root `.env`; to run a package
with npm, copy its `.env.example` to `.env`. Only the `.env.example` files are committed.

### Backend

| Variable            | Default       | Inside Docker | What it sets                                             |
| ------------------- | ------------- | ------------- | -------------------------------------------------------- |
| `POSTGRES_HOST`     | `localhost`   | `postgres`    | PostgreSQL host                                          |
| `POSTGRES_PORT`     | `5433`        | `5432`        | PostgreSQL port (in Docker, the port on your machine)    |
| `POSTGRES_USER`     | `tickets`     | same          | PostgreSQL user, created by the container                |
| `POSTGRES_PASSWORD` | `tickets`     | same          | That user's password                                     |
| `POSTGRES_DB`       | `tickets`     | same          | PostgreSQL database, created by the container            |
| `MONGO_HOST`        | `localhost`   | `mongo`       | MongoDB host (no authentication)                         |
| `MONGO_PORT`        | `27017`       | `27017`       | MongoDB port (in Docker, the port on your machine)       |
| `MONGO_DB`          | `tickets`     | `tickets`     | MongoDB database                                         |
| `BACKEND_PORT`      | `3000`        | `3000`        | API port (in Docker, the port on your machine)           |
| `NODE_ENV`          | `development` | `production`  | `development`, `test` or `production`                    |
| `LOG_LEVEL`         | `info`        | `info`        | Log volume: `debug`, `info`, `warn`, `error` or `silent` |

Defaults are the `.env.example` values, which reach the databases compose publishes. With npm, all
but `BACKEND_PORT`, `NODE_ENV` and `LOG_LEVEL` are required: `src/config/env.ts` validates them when
any backend command starts and names each missing or invalid one. After changing the PostgreSQL
user, password or database, run `docker compose down -v` (it deletes the data): the container
applies them only when its volume is created. They are local development credentials (DECISIONS
#19). Tests don't read `.env`; they point at Testcontainers databases.

### Frontend

| Variable            | Default                 | Inside Docker         | What it sets                                               |
| ------------------- | ----------------------- | --------------------- | ---------------------------------------------------------- |
| `API_PROXY_TARGET`  | `http://localhost:3000` | `http://backend:3000` | Backend that Vite forwards `/api/*` to                     |
| `VITE_API_BASE_URL` | `/api`                  | `/api`                | Base URL of every API call, fixed into the bundle at build |

A value in the shell takes precedence over `frontend/.env`. The frontend is published on port 5173.

## API

| Method and path                  | Success                                                                          | Errors                                                                                                                                                                                                              |
| -------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /events`                    | 200, events with tiers and live availability                                     | —                                                                                                                                                                                                                   |
| `GET /events/:id`                | 200, one event                                                                   | 404                                                                                                                                                                                                                 |
| `POST /reservations`             | 201, a 10-minute hold; a retry with the same `Idempotency-Key` gets the same one | 400 per field (including a malformed `Idempotency-Key`) or malformed JSON, 413 body too large, 404 event or tier, 409 not enough tickets (with `available` and `requested`) or the key reused with a different body |
| `POST /reservations/:id/confirm` | 200, the order                                                                   | 404, 409 already confirmed (with the order) or cancelled, 410 expired                                                                                                                                               |
| `DELETE /reservations/:id`       | 200, releases the hold                                                           | 404, 409 confirmed or expired                                                                                                                                                                                       |
| `GET /reservations/:id`          | 200, the reservation and its current status                                      | 404                                                                                                                                                                                                                 |

`GET /reservations/:id` isn't in the assignment; the reservation page needs it to survive a reload
(DECISIONS #11). `POST /reservations` takes an optional `Idempotency-Key` header (DECISIONS #22).
Every error has the shape `{ "error": { "code", "message", "fields?", "details?" } }`. Money is in
integer cents and times are ISO 8601 in UTC.

```bash
curl -s localhost:3000/events
curl -s -X POST localhost:3000/reservations -H 'Content-Type: application/json' \
  -d '{"eventId":"00000000-0000-7000-8000-000000000100","tierId":"00000000-0000-7000-8000-000000000101","quantity":2,"customerName":"Ada","customerEmail":"ada@example.com"}'
```

## How the backend works

- **Availability is computed, never stored:** capacity − confirmed sales − holds that haven't
  expired, read from PostgreSQL in one query. A confirmed reservation is the sale.
- **No overselling:** a reservation locks its tier row, sums what is taken and inserts the hold in
  one transaction, so concurrent requests for one tier take turns (DECISIONS #3).
- **Expiry needs no job:** a hold counts only while `expires_at` is later than the database clock
  (read when each check actually runs, so a request that waited for a lock judges expiry after the
  wait). An expired hold stops counting, can't be confirmed (410) and reads as `EXPIRED`, with
  nothing written to the row (DECISIONS #2).
- **Confirm spans two databases:** PostgreSQL first (one guarded update is the sale and fixes the
  order id), then the MongoDB order. A crash or MongoDB failure in between leaves a sale without its
  document, which a retried confirm or a reconciler running every 30 seconds writes, exactly once
  (DECISIONS #4).
- **The database enforces the rules too:** CHECK constraints reject a sale without an order id or a
  cancelled reservation that has one (DECISIONS #5).

## How the frontend works

Three pages: the events list, an event with its tiers and a reserve form, and the reservation with
a countdown and Confirm Order / Cancel.

- **Components never call `fetch`:** every request goes through RTK Query, which caches responses
  and refetches what a mutation changes. A reservation, a 409 or a cancellation refreshes the event
  availability; a confirm refreshes the reservation (DECISIONS #12).
- **The server decides:** the form checks required fields, the email format, the backend's length
  limits and the quantity against the availability on screen, only to give quick feedback. The UI
  acts on the API's status and error `code`, never on its own guess: a 409 shows the current
  availability and refreshes it, and a 410 or an "already confirmed" 409 on confirm shows the
  reservation's real state instead of an error (DECISIONS #13, #14).
- **A live countdown:** when it reaches zero the page shows the hold as expired, hides Confirm and
  fetches the reservation again. A confirm sent just before still gets the server's answer: 410
  moves the page to the same expired view (DECISIONS #15).
- **One origin:** the app calls `/api/*` on its own host and Vite forwards it to the backend, so the
  API needs no CORS. In Docker the frontend serves the production build with `vite preview`, so a
  type error fails the image build (DECISIONS #17).

## Tests

```bash
npm install   # installs the root, backend and frontend
npm test      # backend (needs Docker) then frontend
```

Backend integration tests run against real PostgreSQL and MongoDB started by Testcontainers; they
include concurrent-request tests that fail if the oversell guard is removed. The assignment's ten
backend scenarios are mapped to their tests in
[`backend/README.md`](backend/README.md#required-scenarios).

Frontend tests render pages with the real Redux store and router, and mock only the network, with
MSW; a request without a handler fails the test. The six frontend scenarios are mapped in
[`frontend/README.md`](frontend/README.md#required-scenarios).

## Known limitations

- No authentication: anyone with a reservation id can read, confirm or cancel it (DECISIONS #11).
- Reservations are allowed for events whose date has passed; the seed dates are in the past
  (DECISIONS #2).
- Every API instance runs the order reconciler; correct, but duplicate work with several instances
  (DECISIONS #4).
- Expired holds stay in the table; at scale an archival job would trim them (DECISIONS #2).
- Availability is recomputed on every listing; at high traffic it would need caching
  (DECISIONS #10).
- The frontend doesn't poll: availability on screen is as fresh as the last page load or mutation,
  and the backend rejects anything stale (DECISIONS #12).
- The countdown uses the browser's clock. One that runs ahead shows the hold as expired early, even
  while the server still says `HELD`; one that runs behind lets a confirm through to a 410
  (DECISIONS #15).
- `vite preview` is not a production server; production would serve the build from nginx or a CDN
  with the same `/api` proxy (DECISIONS #17).
