import { z } from 'zod'
import { type ErrorCode, NotFoundError } from './app-error.ts'

const uuidSchema = z.uuid()

/** For ids in the URL: a malformed id can't match any resource, so it is a 404, not a 400. */
export function parseIdOr404(
  value: unknown,
  code: ErrorCode,
  message: string,
): string {
  const parsed = uuidSchema.safeParse(value)
  if (!parsed.success) throw new NotFoundError(code, message)
  return parsed.data
}
