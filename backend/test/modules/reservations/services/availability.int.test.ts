import { describe, expect, it } from 'vitest'
import { countsAgainstCapacity } from '#src/modules/reservations/services/availability.ts'
import { dataSource } from '#src/shared/db/data-source.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'
import { createTier, insertRow } from '../../../helpers/reservations.ts'

async function counted(tierId: string): Promise<number> {
  const [row]: { taken: number }[] = await dataSource.query(
    `SELECT COALESCE(SUM(r.quantity), 0)::int AS taken
     FROM reservations r WHERE r.tier_id = $1 AND ${countsAgainstCapacity('r')}`,
    [tierId],
  )
  return row?.taken ?? 0
}

describe('countsAgainstCapacity', () => {
  useTestDatabases()

  it.each([
    ['confirmed', 3],
    ['active-hold', 3],
    ['expired-hold', 0],
    ['cancelled', 0],
  ] as const)('counts a %s row as %i taken', async (state, expected) => {
    const tierId = await createTier(10)
    await insertRow(tierId, 3, state)

    expect(await counted(tierId)).toBe(expected)
  })

  it('treats a hold expiring exactly now as expired', async () => {
    const tierId = await createTier(10)
    await insertRow(tierId, 3, 'active-hold')

    // Within one statement now() is fixed, so expires_at = now() is not "> now()"
    const [row]: { taken: number }[] = await dataSource.query(
      `WITH boundary AS (
         UPDATE reservations SET expires_at = now() WHERE tier_id = $1 RETURNING *
       )
       SELECT COALESCE(SUM(r.quantity), 0)::int AS taken
       FROM boundary r WHERE ${countsAgainstCapacity('r')}`,
      [tierId],
    )

    expect(row?.taken).toBe(0)
  })
})
