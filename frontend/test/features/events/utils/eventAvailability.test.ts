import { describe, expect, it } from 'vitest'
import { totalAvailable } from '#src/features/events/utils/eventAvailability.ts'
import { events } from '../../../msw/fixtures.ts'

describe('totalAvailable', () => {
  it('adds the availability of every tier', () => {
    const summer = events[0]!

    expect(totalAvailable(summer)).toBe(50 + 500 + 100)
  })

  it('is zero when every tier is sold out', () => {
    const summer = events[0]!
    const soldOut = {
      ...summer,
      tiers: summer.tiers.map((tier) => ({ ...tier, available: 0 })),
    }

    expect(totalAvailable(soldOut)).toBe(0)
  })
})
