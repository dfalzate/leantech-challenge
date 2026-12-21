import { ZodError } from 'zod'
import { describe, expect, it } from 'vitest'
import { parseIdempotencyKey } from '#src/modules/reservations/dtos/idempotency-key.dto.ts'

describe('parseIdempotencyKey', () => {
  it('returns undefined when the header is not sent', () => {
    expect(parseIdempotencyKey(undefined)).toBeUndefined()
  })

  it('accepts a UUID and other printable keys up to 255 characters', () => {
    const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e'

    expect(parseIdempotencyKey(uuid)).toBe(uuid)
    expect(parseIdempotencyKey('k'.repeat(255))).toBe('k'.repeat(255))
  })

  it.each([
    ['empty', ''],
    ['with a space', 'abc 123'],
    ['too long', 'k'.repeat(256)],
    ['non-ASCII', 'clé'],
  ])('rejects a key that is %s', (_case, value) => {
    expect(() => parseIdempotencyKey(value)).toThrow(ZodError)
  })
})
