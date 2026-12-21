import type { ErrorRequestHandler, RequestHandler, Response } from 'express'
import type { Logger } from 'pino'
import { ZodError } from 'zod'
import { logger } from '../logging/logger.ts'
import { AppError, type ErrorCode } from './app-error.ts'

/** The single error shape of the API. Mirrored by `ApiError` in frontend/src/api/types.ts. */
export interface ErrorBody {
  error: {
    code: ErrorCode
    message: string
    /** VALIDATION_ERROR only: the first message for each invalid field. */
    fields?: Record<string, string>
    details?: object
  }
}

export const notFoundHandler: RequestHandler = (req, res) => {
  send(res, 404, {
    code: 'NOT_FOUND',
    message: `Route ${req.method} ${req.path} not found`,
  })
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    send(res, err.status, {
      code: err.code,
      message: err.message,
      ...(err.details && { details: err.details }),
    })
    return
  }

  if (err instanceof ZodError) {
    send(res, 400, {
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      fields: fieldMessages(err),
    })
    return
  }

  // The router couldn't percent-decode a path parameter (`/reservations/%E0`). No resource can
  // have that id, so it is a 404 like any other id that matches nothing, not a server error.
  if (err instanceof URIError) {
    send(res, 404, {
      code: 'NOT_FOUND',
      message: 'No resource matches this URL',
    })
    return
  }

  const bodyError = bodyParserError(err)
  if (bodyError) {
    send(res, bodyError.status, bodyError.body)
    return
  }

  // req.log carries the request id (request-logger.ts); apps without that middleware use the root logger
  const log: Logger = (req as { log?: Logger }).log ?? logger
  log.error({ err }, 'Unhandled error')
  send(res, 500, { code: 'INTERNAL_ERROR', message: 'Unexpected error' })
}

function send(res: Response, status: number, error: ErrorBody['error']): void {
  res.status(status).json({ error } satisfies ErrorBody)
}

/** One message per field, keyed by its dotted path; issues on the body itself use `body`. */
function fieldMessages(err: ZodError): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of err.issues) {
    const key = issue.path.join('.') || 'body'
    fields[key] ??= issue.message
  }
  return fields
}

/**
 * express.json() rejects a body with a client error tagged by `type`. Those are the client's
 * fault, so they keep their 4xx status instead of falling through to 500.
 */
function bodyParserError(
  err: unknown,
): { status: number; body: ErrorBody['error'] } | null {
  if (
    !(err instanceof Error) ||
    !('type' in err) ||
    typeof err.type !== 'string' ||
    !('status' in err) ||
    typeof err.status !== 'number' ||
    err.status < 400 ||
    err.status >= 500
  ) {
    return null
  }

  switch (err.type) {
    case 'entity.parse.failed':
      return {
        status: 400,
        body: {
          code: 'INVALID_JSON',
          message: 'Request body is not valid JSON',
        },
      }
    case 'entity.too.large':
      return {
        status: 413,
        body: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body is too large',
        },
      }
    default:
      return {
        status: err.status,
        body: {
          code: 'INVALID_REQUEST_BODY',
          message: 'Request body could not be read',
        },
      }
  }
}
