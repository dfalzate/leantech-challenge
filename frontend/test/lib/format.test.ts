import { describe, expect, it } from 'vitest'
import {
  formatCountdown,
  formatEventDate,
  formatPrice,
  formatTime,
} from '#src/lib/format.ts'

// Some ICU versions put a narrow no-break space before AM/PM.
const normalize = (text: string) => text.replace(/\s/g, ' ')

describe('formatEventDate', () => {
  it('formats an ISO date in UTC with the zone shown', () => {
    expect(normalize(formatEventDate('2026-10-10T18:00:00.000Z'))).toBe(
      'Sat, Oct 10, 2026, 6:00 PM UTC',
    )
  })

  it('keeps the UTC calendar day for times near midnight', () => {
    expect(normalize(formatEventDate('2026-10-03T23:30:00.000Z'))).toBe(
      'Sat, Oct 3, 2026, 11:30 PM UTC',
    )
  })
})

describe('formatPrice', () => {
  it.each([
    [4500, '$45.00'],
    [1599, '$15.99'],
    [0, '$0.00'],
    [1500000, '$15,000.00'],
  ])('formats %i cents as %s', (cents, expected) => {
    expect(formatPrice(cents)).toBe(expected)
  })
})

describe('formatTime', () => {
  // Vitest runs with TZ=UTC (vite.config.ts), so local time is UTC here.
  it('formats an instant as local wall-clock time', () => {
    expect(normalize(formatTime('2026-12-19T18:02:15.000Z'))).toBe('6:02:15 PM')
  })
})

describe('formatCountdown', () => {
  it.each([
    [600_000, '10:00'],
    [599_000, '09:59'],
    [59_001, '01:00'],
    [500, '00:01'],
    [0, '00:00'],
    [-1000, '00:00'],
  ])('formats %i ms as %s', (ms, expected) => {
    expect(formatCountdown(ms)).toBe(expected)
  })
})
