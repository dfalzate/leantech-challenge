type RandomSource = Pick<Crypto, 'getRandomValues'> &
  Partial<Pick<Crypto, 'randomUUID'>>

/**
 * A random UUID v4 for the `Idempotency-Key` header. `crypto.randomUUID`
 * exists only in secure contexts (HTTPS or localhost), so opening the app at a
 * LAN address over HTTP falls back to `getRandomValues`, which works anywhere.
 */
export function newIdempotencyKey(
  random: RandomSource = globalThis.crypto,
): string {
  if (random.randomUUID) return random.randomUUID()

  const bytes = random.getRandomValues(new Uint8Array(16))
  const hex = Array.from(bytes, (byte, index) => {
    // Byte 6 carries the version (4), byte 8 the RFC 4122 variant.
    const value =
      index === 6
        ? (byte & 0x0f) | 0x40
        : index === 8
          ? (byte & 0x3f) | 0x80
          : byte
    return value.toString(16).padStart(2, '0')
  })
  return [
    hex.slice(0, 4),
    hex.slice(4, 6),
    hex.slice(6, 8),
    hex.slice(8, 10),
    hex.slice(10),
  ]
    .map((group) => group.join(''))
    .join('-')
}
