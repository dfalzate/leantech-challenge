# Ticket Reservation — Backend

Node.js + Express + TypeScript. Requires Node 26.15.1 (`nvm use`).

TypeORM entities use decorators, which Node's built-in type stripping can't run, so the code is
always compiled with `tsc` (rewriting `.ts` imports to `.js`). Vitest compiles decorators itself
(oxc, configured in `vitest.config.ts`).

## With Docker

From the repository root, `docker compose up --build` starts PostgreSQL, MongoDB, a one-shot
`migrate` service (migrations + seed, then exits), the API on http://localhost:3000 and the
frontend. The API waits for `migrate` to succeed and for MongoDB to be healthy. Running it again is
safe: no migrations are pending and the seed inserts nothing. `BACKEND_PORT` changes the host port.

The image is multi-stage: `tsc` compiles in a build stage, and the runtime stage holds only
production dependencies and `dist/`, running as the `node` user with `node` as PID 1 so `docker
stop` triggers the graceful shutdown.

## Local setup

1. Start only the databases from the repository root: `docker compose up -d postgres mongo`
   (PostgreSQL on 5433, MongoDB on 27017 by default).
2. Copy `.env.example` to `.env`. The `POSTGRES_*` and `MONGO_*` variables are required; the
   names match `docker-compose.yml` (see the root README's "Environment variables").
3. `npm run db:setup` builds, applies migrations and seeds the events. Safe to run again.
4. `npm run dev`. The API refuses to start while migrations are pending.

| Command                                               | What it does                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`                                         | `tsc --watch` + API on http://localhost:3000, restarted on rebuilds             |
| `npm run build` / `npm start`                         | Compile to `dist/` and run it                                                   |
| `npm run db:setup`                                    | Build + `db:deploy`                                                             |
| `npm run db:deploy`                                   | `migration:run` + `seed` on an existing build (the Docker `migrate`)            |
| `npm run reconcile`                                   | Write MongoDB orders a confirm left unwritten (the API also runs it every 30 s) |
| `npm run migration:run` / `migration:revert`          | Apply / undo migrations (needs a build)                                         |
| `npm run migration:generate -- src/migrations/<Name>` | Diff entities against the database into a new migration                         |
| `npm run seed`                                        | Insert the assessment events; existing rows are skipped                         |
| `npm test`                                            | Unit + integration tests (needs Docker running)                                 |
| `npx vitest run --project unit`                       | Unit tests only, no Docker                                                      |
| `npm run typecheck`                                   | TypeScript only                                                                 |
| `npm run lint`                                        | oxlint                                                                          |
| `npm run format`                                      | Prettier                                                                        |

The schema is owned by migrations in `src/migrations` (`synchronize` is off). After changing an
entity, generate a migration, review its SQL, and add the class to `src/migrations/index.ts`.

## Logs

The API writes one JSON object per line to stdout (pino): startup and shutdown, database connection
changes, reconciler runs that did something, and one line per request (method, path, status,
duration; `/health` is skipped). Each request gets an id, returned in `X-Request-Id` and carried
by every line logged while handling it; a well-formed `X-Request-Id` from the client is kept. 4xx
responses log at `info` and 5xx at `error`. Bodies, headers and error values are never logged: an
error keeps its type, message, stack, SQLSTATE code, constraint, table and the SQL with its `$n`
placeholders, not the parameters or PostgreSQL's "Failing row contains" detail. `LOG_LEVEL`
(default `info`) sets the volume; tests run with `silent`. For readable local output, pipe through
`npx pino-pretty`.

## Tests

- **Unit** (`test/**/*.test.ts`): no external services.
- **Integration** (`test/**/*.int.test.ts`): `test/global-setup.ts` starts disposable PostgreSQL 18
  and MongoDB 8 containers with Testcontainers once per run and applies the migrations. Files run
  one at a time against them; `useTestDatabases()` (`test/helpers/databases.ts`) reseeds
  PostgreSQL and empties `orders` before every test. They don't touch the docker-compose databases.

`test/` mirrors `src/`: every controller, router, service, model, entity, DTO with logic and utility
has a test file at the same path. Controllers are tested over HTTP through the real app and databases (they only parse,
call the service and respond, so a mocked service would test nothing); services are called
directly and checked for the typed errors the error handler relies on.

| Source (`src/`)                                                                    | Test (`test/`)                                                     |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `modules/events/controllers/events.controller.ts`                                  | `…/events/controllers/events.controller.int.test.ts`               |
| `modules/events/services/events.service.ts`                                        | `…/events/services/events.service.int.test.ts`                     |
| `modules/events/routers/events.router.ts`                                          | `…/events/routers/events.router.test.ts` (wiring only)             |
| `modules/events/dtos/event-id.dto.ts`                                              | `…/events/dtos/event-id.dto.test.ts`                               |
| `modules/events/entities/event.entity.ts`                                          | `…/events/entities/event.entity.int.test.ts`                       |
| `modules/events/entities/ticket-tier.entity.ts`                                    | `…/events/entities/ticket-tier.entity.int.test.ts`                 |
| `modules/reservations/controllers/reservations.controller.ts`                      | `…/reservations/controllers/reservations.controller.int.test.ts`   |
| `modules/reservations/routers/reservations.router.ts`                              | `…/reservations/routers/reservations.router.test.ts` (wiring only) |
| `modules/reservations/services/reservations.service.ts`                            | `…/reservations/services/reservations.service.int.test.ts`         |
| `modules/reservations/services/availability.ts`                                    | `…/reservations/services/availability.int.test.ts`                 |
| `modules/reservations/services/order-reconciler.ts`                                | `…/reservations/services/order-reconciler.int.test.ts`             |
| `modules/reservations/dtos/create-reservation.dto.ts`                              | `…/reservations/dtos/create-reservation.dto.test.ts`               |
| `modules/reservations/dtos/reservation-id.dto.ts`                                  | `…/reservations/dtos/reservation-id.dto.test.ts`                   |
| `modules/reservations/dtos/idempotency-key.dto.ts`                                 | `…/reservations/dtos/idempotency-key.dto.test.ts`                  |
| `modules/reservations/entities/reservation.entity.ts`                              | `…/reservations/entities/reservation.entity.int.test.ts`           |
| `modules/orders/services/orders.service.ts`                                        | `…/orders/services/orders.service.int.test.ts`                     |
| `modules/orders/models/order.model.ts`                                             | `…/orders/models/order.model.int.test.ts`                          |
| `shared/http/error-handler.ts`, `app-error.ts`, `parse-id.ts`, `request-logger.ts` | `shared/http/*.test.ts`                                            |
| `shared/logging/logger.ts`                                                         | `shared/logging/logger.test.ts`                                    |
| `shared/db/data-source.ts`, `mongo.ts`, `migrations/*`                             | `shared/db/*.int.test.ts` (migrations: revert, re-apply, no drift) |
| `config/env.ts`, `seed/*`, `app.ts`                                                | `config/env.test.ts`, `seed/*.test.ts`, `app.test.ts`              |

`…` is `modules`. Router tests check only which controller each method and path reaches; what the
route does is covered by the controller's HTTP tests. Each module keeps its named values in
`constants/<module>.constants.ts` and its internal types (stored statuses, query row shapes,
options) in `types/<module>.types.ts`; `dtos/` holds the API contract: the request schemas and
types, the response types the frontend mirrors, and the id parsers. Without a test file of
their own: the `types/` files and the DTO files that only declare types (`event.dto.ts`,
`reservation.dto.ts`, `order.dto.ts`), which hold no runtime code and are checked by the compiler; the
`constants/` files, whose values are exercised by the tests of the code that uses them; and
`server.ts`, the process entry point (connect, listen, start the reconciler, shut down on SIGTERM).
Its pieces are tested separately; the process as a whole was checked in Docker: startup with a
database down, `docker stop`, and a `kill -9` mid-confirm.

### Required scenarios

Each scenario from the assessment and the test that proves it (`R` =
`modules/reservations/controllers/reservations.controller.int.test.ts`, `E` =
`modules/events/controllers/events.controller.int.test.ts`):

| #   | Scenario                                                    | Test                                                                                                                                 |
| --- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Creating a reservation decreases tier availability          | `E` › decreases when a reservation is created                                                                                        |
| 2   | Cannot reserve more tickets than currently available        | `R` › returns 409 with current availability and the requested quantity; never oversells when many requests race for the last tickets |
| 3   | Confirming a reservation creates a permanent order          | `R` › confirms a hold, returns the order and writes it to MongoDB                                                                    |
| 4   | Confirming an expired reservation returns 410               | `R` › returns 410 for an expired hold and leaves it unconfirmed                                                                      |
| 5   | Confirming an already-confirmed reservation returns 409     | `R` › returns 409 with the existing order when confirmed again                                                                       |
| 6   | Cancelling a reservation releases tickets                   | `R` › cancels a hold, keeps the row and releases its tickets; `E` › comes back when the hold is cancelled                            |
| 7   | Cancelling an already-confirmed reservation returns 409     | `R` › returns 409 for a confirmed reservation and keeps the sale                                                                     |
| 8   | Availability accounts for confirmed orders and active holds | `E` › subtracts confirmed sales and active holds, and nothing else                                                                   |
| 9   | Validation errors return 400 with field-level messages      | `R` › returns 400 with a message for every invalid field                                                                             |
| 10  | Non-existent event or tier returns an appropriate error     | `R` › returns 404 EVENT_NOT_FOUND / TIER_NOT_FOUND (unknown tier, tier of another event); `E` › returns 404 for event id             |

Beyond the list: concurrent confirms, confirm racing cancel, a crash or MongoDB failure between the
two writes, the order reconciler, the expiry boundary, and the database constraints. Each race test
was checked to fail with its guard removed.
