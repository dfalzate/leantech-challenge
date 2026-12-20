import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { dataSource } from '#src/shared/db/data-source.ts'
import { seedDatabase } from '#src/seed/seed.ts'
import { truncateAll } from '../../../helpers/postgres.ts'

const VIP_TIER_ID = '00000000-0000-7000-8000-000000000101'
const ORDER_ID = '00000000-0000-7000-8000-0000000000aa'

interface RowOverrides {
  status?: string
  orderId?: string | null
  confirmedAt?: string | null
  orderSyncedAt?: string | null
}

/** Inserts with raw SQL so the database, not the service code, is what's under test. */
function insertReservation(overrides: RowOverrides = {}): Promise<unknown> {
  const row = {
    status: 'HELD',
    orderId: null,
    confirmedAt: null,
    orderSyncedAt: null,
    ...overrides,
  }
  return dataSource.query(
    `INSERT INTO reservations
       (tier_id, quantity, unit_price_cents, customer_name, customer_email,
        status, expires_at, order_id, confirmed_at, order_synced_at)
     VALUES ($1, 2, 15000, 'Ada Lovelace', 'ada@example.com',
             $2, now() + interval '10 minutes', $3, $4, $5)`,
    [VIP_TIER_ID, row.status, row.orderId, row.confirmedAt, row.orderSyncedAt],
  )
}

function rejectedBy(constraint: string) {
  return { driverError: { code: '23514', constraint } }
}

describe('reservations table constraints', () => {
  beforeAll(async () => {
    await dataSource.initialize()
  })

  afterAll(async () => {
    await truncateAll()
    await dataSource.destroy()
  })

  beforeEach(async () => {
    await truncateAll()
    await seedDatabase()
  })

  it('accepts a hold with no order', async () => {
    await expect(insertReservation()).resolves.toBeDefined()
  })

  it('accepts a confirmed sale with its order id and sale time', async () => {
    await expect(
      insertReservation({
        status: 'CONFIRMED',
        orderId: ORDER_ID,
        confirmedAt: '2026-12-19T12:00:00Z',
        orderSyncedAt: '2026-12-19T12:00:01Z',
      }),
    ).resolves.toBeDefined()
  })

  it('rejects EXPIRED, which is derived and never stored', async () => {
    await expect(
      insertReservation({ status: 'EXPIRED' }),
    ).rejects.toMatchObject(rejectedBy('ck_reservations_status'))
  })

  it('rejects a confirmed reservation without an order id', async () => {
    await expect(
      insertReservation({
        status: 'CONFIRMED',
        confirmedAt: '2026-12-19T12:00:00Z',
      }),
    ).rejects.toMatchObject(rejectedBy('ck_reservations_confirmed_has_order'))
  })

  it('rejects a confirmed reservation without its sale time', async () => {
    await expect(
      insertReservation({ status: 'CONFIRMED', orderId: ORDER_ID }),
    ).rejects.toMatchObject(rejectedBy('ck_reservations_confirmed_has_order'))
  })

  it('rejects an order id on a reservation that is not confirmed', async () => {
    await expect(
      insertReservation({
        status: 'CANCELLED',
        orderId: ORDER_ID,
        confirmedAt: '2026-12-19T12:00:00Z',
      }),
    ).rejects.toMatchObject(rejectedBy('ck_reservations_confirmed_has_order'))
  })

  it('rejects an order sync time on a reservation that is not confirmed', async () => {
    await expect(
      insertReservation({ orderSyncedAt: '2026-12-19T12:00:01Z' }),
    ).rejects.toMatchObject(
      rejectedBy('ck_reservations_synced_only_when_confirmed'),
    )
  })
})
