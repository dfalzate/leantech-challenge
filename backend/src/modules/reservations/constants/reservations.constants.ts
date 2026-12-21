/**
 * Statuses that are stored. EXPIRED is never written: a HELD row whose `expires_at` has passed
 * is expired, and the API derives that at read time.
 */
export const RESERVATION_STATUSES = ['HELD', 'CONFIRMED', 'CANCELLED'] as const

/** How long a hold lasts before it stops counting against availability. */
export const HOLD_MINUTES = 10

export const IDEMPOTENCY_KEY_REUSED_MESSAGE =
  'This Idempotency-Key was already used with a different request'

export const CANCELLED_MESSAGE =
  'Reservation cancelled; the held tickets are available again'

/** How often the API writes MongoDB orders a confirm left unwritten. */
export const RECONCILE_INTERVAL_MS = 30_000

/**
 * The columns of a `SaleRow`: a reservation (alias `r`) joined with its tier (`t`) and event (`e`).
 * Every query that reads a sale selects exactly these, so the row shape can't drift.
 */
export const SALE_COLUMNS = `
  r.id, r.status, r.expires_at, r.expires_at > now() AS unexpired, r.order_id, r.confirmed_at,
  r.order_synced_at, r.quantity, r.unit_price_cents, r.customer_name, r.customer_email,
  t.id AS tier_id, t.name AS tier_name,
  e.id AS event_id, e.name AS event_name, e.starts_at AS event_starts_at,
  e.location AS event_location`
