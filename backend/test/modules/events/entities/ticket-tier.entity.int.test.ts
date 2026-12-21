import { describe, expect, it } from 'vitest'
import { dataSource } from '#src/shared/db/data-source.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'
import {
  FESTIVAL_ID,
  MISSING_ID,
  VIP_TIER_ID,
} from '../../../helpers/reservations.ts'

/** Inserts with raw SQL so the database, not the service code, is what's under test. */
function insertTier(
  overrides: {
    eventId?: string
    name?: string
    price?: number
    capacity?: number
  } = {},
): Promise<unknown> {
  const tier = {
    eventId: FESTIVAL_ID,
    name: 'Balcony',
    price: 1000,
    capacity: 10,
    ...overrides,
  }
  return dataSource.query(
    `INSERT INTO ticket_tiers (event_id, name, price_cents, capacity) VALUES ($1, $2, $3, $4)`,
    [tier.eventId, tier.name, tier.price, tier.capacity],
  )
}

function rejectedBy(code: string, constraint: string) {
  return { driverError: { code, constraint } }
}

describe('ticket_tiers table constraints', () => {
  useTestDatabases()

  it('accepts a valid tier and generates its id', async () => {
    await insertTier()

    const [row]: { id: string }[] = await dataSource.query(
      `SELECT id FROM ticket_tiers WHERE name = 'Balcony'`,
    )
    expect(row?.id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it.each([0, -1])('rejects capacity %i', async (capacity) => {
    await expect(insertTier({ capacity })).rejects.toMatchObject(
      rejectedBy('23514', 'ck_ticket_tiers_capacity_positive'),
    )
  })

  it('rejects a negative price', async () => {
    await expect(insertTier({ price: -1 })).rejects.toMatchObject(
      rejectedBy('23514', 'ck_ticket_tiers_price_non_negative'),
    )
  })

  it('rejects a second tier with the same name in one event', async () => {
    await expect(insertTier({ name: 'VIP' })).rejects.toMatchObject(
      rejectedBy('23505', 'uq_ticket_tiers_event_name'),
    )
  })

  it('rejects a tier for an event that does not exist', async () => {
    await expect(insertTier({ eventId: MISSING_ID })).rejects.toMatchObject({
      driverError: { code: '23503' },
    })
  })

  it('refuses to delete an event that still has tiers', async () => {
    await expect(
      dataSource.query('DELETE FROM events WHERE id = $1', [FESTIVAL_ID]),
    ).rejects.toMatchObject({ driverError: { code: '23001' } })
  })

  it('refuses to delete a tier that has reservations', async () => {
    await dataSource.query(
      `INSERT INTO reservations (tier_id, quantity, unit_price_cents, customer_name,
         customer_email, status, expires_at)
       VALUES ($1, 1, 15000, 'Ada', 'ada@example.com', 'HELD', now() + interval '10 minutes')`,
      [VIP_TIER_ID],
    )

    await expect(
      dataSource.query('DELETE FROM ticket_tiers WHERE id = $1', [VIP_TIER_ID]),
    ).rejects.toMatchObject({ driverError: { code: '23001' } })
  })
})
