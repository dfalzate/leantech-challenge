import { describe, expect, it } from 'vitest'
import { parseEventId } from '#src/modules/events/dtos/event-id.dto.ts'

describe('parseEventId', () => {
  it('returns a valid id', () => {
    const id = '00000000-0000-7000-8000-000000000100'

    expect(parseEventId(id)).toBe(id)
  })

  it('throws EVENT_NOT_FOUND for a malformed id', () => {
    expect(() => parseEventId('nope')).toThrow(
      expect.objectContaining({ status: 404, code: 'EVENT_NOT_FOUND' }),
    )
  })
})
