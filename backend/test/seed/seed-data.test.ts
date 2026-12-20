import { describe, expect, it } from 'vitest'
import { seedEvents } from '#src/seed/seed-data.ts'

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('seedEvents', () => {
  const tiers = seedEvents.flatMap((event) => event.tiers)

  it('contains the four required events and nine tiers', () => {
    expect(seedEvents.map((event) => event.name)).toEqual([
      'Summer Music Festival',
      'Tech Conference 2026',
      'Comedy Night',
      'Art Exhibition Opening',
    ])
    expect(tiers).toHaveLength(9)
  })

  it('uses unique, valid UUIDv7 ids so ON CONFLICT keeps the seed idempotent', () => {
    const ids = [
      ...seedEvents.map((event) => event.id),
      ...tiers.map((t) => t.id),
    ]

    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(UUID)
  })

  it('stores prices as integer cents and capacities as positive integers', () => {
    for (const tier of tiers) {
      expect(Number.isInteger(tier.priceCents)).toBe(true)
      expect(tier.priceCents).toBeGreaterThanOrEqual(0)
      expect(Number.isInteger(tier.capacity)).toBe(true)
      expect(tier.capacity).toBeGreaterThan(0)
    }
  })

  it('keeps tier names unique per event, matching the database constraint', () => {
    for (const event of seedEvents) {
      const names = event.tiers.map((tier) => tier.name)
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it('dates events in UTC as the assessment specifies', () => {
    expect(seedEvents[0]?.startsAt.toISOString()).toBe(
      '2026-10-10T18:00:00.000Z',
    )
  })
})
