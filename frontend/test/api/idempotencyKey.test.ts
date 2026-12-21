import { describe, expect, it } from 'vitest'
import { newIdempotencyKey } from '#src/api/idempotencyKey.ts'

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('newIdempotencyKey', () => {
  it('returns a new UUID v4 on every call', () => {
    const first = newIdempotencyKey()

    expect(first).toMatch(UUID_V4)
    expect(newIdempotencyKey()).not.toBe(first)
  })

  it('builds a UUID v4 from random bytes outside a secure context', () => {
    // No randomUUID, as on http://192.168.x.x; every random byte is 0xff.
    const key = newIdempotencyKey({
      getRandomValues: <T extends ArrayBufferView | null>(array: T) => {
        if (array instanceof Uint8Array) array.fill(0xff)
        return array
      },
    })

    expect(key).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
    expect(key).toMatch(UUID_V4)
  })
})
