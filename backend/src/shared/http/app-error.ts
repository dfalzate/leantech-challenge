/** Every `error.code` the API returns. Mirrored by `ApiErrorCode` in frontend/src/api/types.ts. */
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_REQUEST_BODY'
  | 'NOT_FOUND'
  | 'EVENT_NOT_FOUND'
  | 'TIER_NOT_FOUND'
  | 'RESERVATION_NOT_FOUND'
  | 'INSUFFICIENT_AVAILABILITY'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'RESERVATION_ALREADY_CONFIRMED'
  | 'RESERVATION_CANCELLED'
  | 'RESERVATION_EXPIRED'
  | 'INTERNAL_ERROR'

/**
 * An expected failure with its HTTP status. Services throw it; the error handler turns it into
 * `{ error: { code, message, details? } }`. Anything else that reaches the handler is a 500.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: object,
  ) {
    super(message)
    this.name = new.target.name
  }
}

/** 404: the resource does not exist. */
export class NotFoundError extends AppError {
  constructor(code: ErrorCode, message: string) {
    super(404, code, message)
  }
}

/** 409: the request is valid but conflicts with the resource's current state. */
export class ConflictError extends AppError {
  constructor(code: ErrorCode, message: string, details?: object) {
    super(409, code, message, details)
  }
}

/** 410: the resource existed but is no longer usable (an expired hold). */
export class GoneError extends AppError {
  constructor(code: ErrorCode, message: string) {
    super(410, code, message)
  }
}
