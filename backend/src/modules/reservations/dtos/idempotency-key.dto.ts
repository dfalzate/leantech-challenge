import { z } from 'zod'

const HEADER = 'Idempotency-Key'

/** Keyed by the header name, so a 400 reports `fields: { "Idempotency-Key": … }`. */
const idempotencyKeySchema = z.object({
  [HEADER]: z
    .string()
    .regex(/^[\x21-\x7E]{1,255}$/, {
      error: `${HEADER} must be 1 to 255 printable ASCII characters without spaces`,
    })
    .optional(),
})

/** The optional Idempotency-Key header of POST /reservations; `undefined` when it isn't sent. */
export function parseIdempotencyKey(
  value: string | undefined,
): string | undefined {
  return idempotencyKeySchema.parse({ [HEADER]: value })[HEADER]
}
