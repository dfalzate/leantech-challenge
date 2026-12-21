# Ticket Reservation — Frontend

React 19 + TypeScript (Vite), Redux Toolkit (RTK Query), React Router, MUI, React Hook Form + Zod.
Requires Node 26.15.1 (`nvm use`).

## With Docker

From the repository root, `docker compose up --build` builds this app (`npm run build`: type check
and bundle) and serves the result with `vite preview` on http://localhost:5173. The service starts
once the backend is healthy, and forwards `/api/*` to `API_PROXY_TARGET` (`http://backend:3000`).

## Local setup

1. Start the backend (see [`../backend/README.md`](../backend/README.md)) on http://localhost:3000.
2. `npm install`, then `npm run dev`. The app runs on http://localhost:5173 and the dev server
   forwards `/api/*` to `API_PROXY_TARGET` (from the shell or `.env`; copy `.env.example`), or
   `http://localhost:3000` when unset, removing the `/api` prefix.

| Command                | What it does                                   |
| ---------------------- | ---------------------------------------------- |
| `npm run dev`          | Dev server on http://localhost:5173            |
| `npm run build`        | Type check and production build                |
| `npm run preview`      | Serves the production build (what Docker runs) |
| `npm test`             | Unit and component tests (Vitest, jsdom, MSW)  |
| `npm run test:watch`   | Tests in watch mode; add a path to filter      |
| `npm run typecheck`    | TypeScript only                                |
| `npm run lint`         | oxlint                                         |
| `npm run format:check` | Prettier check (`npm run format` rewrites)     |

## Layout

| Path                         | What it holds                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `src/api/`                   | API types (the backend contract), RTK Query endpoints, errors, idempotency keys |
| `src/app/`                   | Store, routes, layout, not-found and error pages, theme                         |
| `src/features/events/`       | Events list and detail pages, event card, availability total                    |
| `src/features/reservations/` | Reservation page, reserve and cancel dialogs, countdown, schema                 |
| `src/lib/`                   | Date and price formatting                                                       |
| `test/`                      | Tests mirroring `src/`, MSW handlers and fixtures, render helper                |

Each feature splits its files by kind, creating only the folders it uses: `pages/` (routed screens),
`components/`, `hooks/`, `validation/` (zod schemas) and `utils/` (pure functions).

Every file in `src/` has a test at the same path under `test/`, except three with no behavior of
their own: `api/types.ts` (types only), `main.tsx` (mounts `<App>`, which is tested) and
`vite-env.d.ts` (type declarations).

Dates of events are shown in UTC, because the API has no venue time zone; the hold's expiry is shown
in the browser's local time (DECISIONS #16). Tests run with `TZ=UTC`.

## Required scenarios

Tests render the page with the real store and a memory router; only the network is mocked, with MSW.
Each scenario from the assessment and the test that proves it (all under `test/features/`):

| #   | Scenario                                              | Test                                                                                                                                                                      |
| --- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Events list renders event cards from store data       | `EventsListPage` › renders one card per event from the store                                                                                                              |
| 2   | Event detail shows tier information with availability | `EventDetailPage` › lists every tier with its price and availability                                                                                                      |
| 3   | Reservation form validates required fields and email  | `ReserveDialog` › validates required fields and the email format before sending                                                                                           |
| 4   | Reservation page displays hold information and expiry | `ReservationPage` › shows the hold details, the expiry time and a live countdown                                                                                          |
| 5   | Confirm sends the mutation and shows the order        | `ReservationPage` › confirms the order and shows its id and confirmed status                                                                                              |
| 6   | Error states render appropriate messages              | `EventsListPage` › shows the API error message and recovers on retry; `ReserveDialog` › explains a 409 with the current availability and the requested quantity; and more |

Beyond the list: a 409 on reserve refreshes availability and caps the quantity at the new value, a
410 or an "already confirmed" 409 on confirm shows the reservation's real state, the countdown
reaching zero re-checks with the server, loading and error-with-retry states on every page, an
empty events list, not-found pages for an unknown event or reservation, and a reserve retried after
a lost response re-sending the same `Idempotency-Key`, so it gets the same hold back (DECISIONS
#14).
