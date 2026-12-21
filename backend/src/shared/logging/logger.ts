import { pino, stdTimeFunctions, type LoggerOptions } from 'pino'

/** Error fields that are safe to log: what failed and where, never the values involved. */
const SAFE_ERROR_FIELDS = ['code', 'constraint', 'table', 'column', 'query']

/**
 * Serializes an error from an allow-list of fields. A TypeORM QueryFailedError carries the query's
 * `parameters` and copies the driver's `detail` ("Failing row contains (…)"), and a MongoDB
 * duplicate-key error carries `keyValue`: all of them can hold a customer's name and email, so
 * they are never written. `query` is the SQL with $1 placeholders, without the values.
 *
 * Accepts an Error or an error pino's standard serializer already turned into a plain object:
 * pino-http runs that one first and hands its output to a custom `err` serializer.
 */
export function serializeError(error: unknown): Record<string, unknown> {
  if (typeof error !== 'object' || error === null) {
    return { message: String(error) }
  }
  const source = error as Record<string, unknown>

  const serialized: Record<string, unknown> = {
    type: error instanceof Error ? error.name : source.type,
    message: source.message,
    stack: source.stack,
  }
  for (const field of SAFE_ERROR_FIELDS) {
    if (source[field] !== undefined) serialized[field] = source[field]
  }
  // AggregateError.errors, or `aggregateErrors` once pino's serializer has run
  const nested = source.errors ?? source.aggregateErrors
  if (Array.isArray(nested)) serialized.errors = nested.map(serializeError)
  if (source.cause !== undefined)
    serialized.cause = serializeError(source.cause)
  return serialized
}

export const loggerOptions: LoggerOptions = {
  // `silent` in tests (vitest.config.ts); `debug` or `warn` to change the volume
  level: process.env.LOG_LEVEL ?? 'info',
  timestamp: stdTimeFunctions.isoTime,
  serializers: { err: serializeError },
}

/** The API's logger: one JSON object per line on stdout. */
export const logger = pino(loggerOptions)
