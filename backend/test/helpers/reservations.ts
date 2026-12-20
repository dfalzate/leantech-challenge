import request from 'supertest'
import { createApp } from '#src/app.ts'
import { TicketTierEntity } from '#src/modules/events/entities/ticket-tier.entity.ts'
import { OrderModel } from '#src/modules/orders/models/order.model.ts'
import { dataSource } from '#src/shared/db/data-source.ts'

// Seeded: Summer Music Festival (…100) with VIP (…101, 50 seats, 15000 cents)
export const FESTIVAL_ID = '00000000-0000-7000-8000-000000000100'
export const VIP_TIER_ID = '00000000-0000-7000-8000-000000000101'
// A tier of a different event (Tech Conference, …200)
export const OTHER_EVENT_TIER_ID = '00000000-0000-7000-8000-000000000201'
export const MISSING_ID = '00000000-0000-7000-8000-00000000ffff'

export const app = createApp()

export const customer = { name: 'Ada Lovelace', email: 'ada@example.com' }

/** POST /reservations for 2 VIP tickets; override any body field. */
export function reserve(overrides: Record<string, unknown> = {}) {
  return request(app)
    .post('/reservations')
    .send({
      eventId: FESTIVAL_ID,
      tierId: VIP_TIER_ID,
      quantity: 2,
      customerName: customer.name,
      customerEmail: customer.email,
      ...overrides,
    })
}

/** Creates a hold through the API and returns its id. */
export async function hold(
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const res = await reserve(overrides).expect(201)
  return res.body.id
}

export function confirm(id: string) {
  return request(app).post(`/reservations/${id}/confirm`)
}

export function cancel(id: string) {
  return request(app).delete(`/reservations/${id}`)
}

export function getReservation(id: string) {
  return request(app).get(`/reservations/${id}`)
}

/** Moves a hold's expiry one second into the past. */
export async function expire(id: string): Promise<void> {
  await dataSource.query(
    `UPDATE reservations SET expires_at = now() - interval '1 second' WHERE id = $1`,
    [id],
  )
}

export interface StoredReservation {
  status: string
  order_id: string | null
  confirmed_at: Date | null
  order_synced_at: Date | null
}

export async function stored(id: string): Promise<StoredReservation> {
  const [row]: StoredReservation[] = await dataSource.query(
    `SELECT status, order_id, confirmed_at, order_synced_at
     FROM reservations WHERE id = $1`,
    [id],
  )
  if (!row) throw new Error(`Reservation ${id} not found`)
  return row
}

/**
 * Leaves a sale exactly as a crash right after the PostgreSQL commit would: CONFIRMED, with no
 * MongoDB order, sold `ageSeconds` ago.
 */
export async function confirmInPostgresOnly(
  id: string,
  ageSeconds = 0,
): Promise<void> {
  await dataSource.query(
    `UPDATE reservations
     SET status = 'CONFIRMED', order_id = uuidv7(),
         confirmed_at = now() - make_interval(secs => $2)
     WHERE id = $1`,
    [id, ageSeconds],
  )
}

/** A tier of the festival with the given capacity and a 1000-cent price. */
export async function createTier(capacity: number): Promise<string> {
  const tiers = dataSource.getRepository(TicketTierEntity)
  const tier = await tiers.save(
    tiers.create({
      eventId: FESTIVAL_ID,
      name: `Test tier ${capacity}`,
      priceCents: 1000,
      capacity,
    }),
  )
  return tier.id
}

/** Inserts a reservation row directly, in a state the API takes time to reach. */
export async function insertRow(
  tierId: string,
  quantity: number,
  state: 'active-hold' | 'expired-hold' | 'cancelled' | 'confirmed',
): Promise<void> {
  const confirmed = state === 'confirmed'
  await dataSource.query(
    `INSERT INTO reservations
       (tier_id, quantity, unit_price_cents, customer_name, customer_email, status,
        expires_at, order_id, confirmed_at)
     VALUES ($1, $2, 1000, 'Setup', 'setup@example.com', $3,
             now() + make_interval(mins => $4), $5, $6)`,
    [
      tierId,
      quantity,
      state.endsWith('hold') ? 'HELD' : state.toUpperCase(),
      state === 'expired-hold' ? -1 : 10,
      confirmed ? crypto.randomUUID() : null,
      confirmed ? new Date() : null,
    ],
  )
}

export async function heldQuantity(tierId: string): Promise<number> {
  const [row]: { total: number }[] = await dataSource.query(
    `SELECT COALESCE(SUM(quantity), 0)::int AS total
     FROM reservations WHERE tier_id = $1 AND status = 'HELD'`,
    [tierId],
  )
  return row?.total ?? 0
}

/** Makes the order insert for `reservationId` fail: another document already claims it. */
export function blockOrderFor(reservationId: string) {
  return OrderModel.create({
    _id: MISSING_ID,
    reservationId,
    status: 'CONFIRMED',
    event: { id: FESTIVAL_ID, name: 'x', startsAt: new Date(), location: 'x' },
    tier: { id: VIP_TIER_ID, name: 'x' },
    quantity: 1,
    unitPriceCents: 0,
    totalCents: 0,
    customer: { name: 'x', email: 'x@example.com' },
    confirmedAt: new Date(),
  })
}
