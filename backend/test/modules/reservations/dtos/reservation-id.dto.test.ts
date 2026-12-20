import { describe, expect, it } from 'vitest'
import { parseReservationId } from '#src/modules/reservations/dtos/reservation-id.dto.ts'

describe('parseReservationId', () => {
  it('returns a valid id', () => {
    const id = '00000000-0000-7000-8000-00000000b001'

    expect(parseReservationId(id)).toBe(id)
  })

  it('throws RESERVATION_NOT_FOUND for a malformed id', () => {
    expect(() => parseReservationId('nope')).toThrow(
      expect.objectContaining({ status: 404, code: 'RESERVATION_NOT_FOUND' }),
    )
  })
})
