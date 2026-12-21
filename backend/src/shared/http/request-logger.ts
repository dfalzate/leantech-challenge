import { randomUUID } from 'node:crypto'
import type { Logger } from 'pino'
import { pinoHttp } from 'pino-http'
import { serializeError } from '../logging/logger.ts'

/** A client-supplied X-Request-Id is kept only if it looks like an id, so it can't inject text. */
const VALID_REQUEST_ID = /^[\w.-]{1,128}$/

/**
 * Logs one line per request when its response finishes (method, path, status, duration), with a
 * request id that is also returned in `X-Request-Id` and bound to `req.log`, so an error logged
 * while handling the request carries the same id. Headers and bodies are never logged.
 */
export function createRequestLogger(logger: Logger) {
  return pinoHttp({
    logger,
    quietReqLogger: true,
    customAttributeKeys: { reqId: 'reqId' },
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id']
      const id =
        typeof incoming === 'string' && VALID_REQUEST_ID.test(incoming)
          ? incoming
          : randomUUID()
      res.setHeader('X-Request-Id', id)
      return id
    },
    // 4xx are expected outcomes (sold out, expired); only server errors are errors
    customLogLevel: (_req, res, error) =>
      error || res.statusCode >= 500 ? 'error' : 'info',
    // The compose healthcheck polls /health every 5 s
    autoLogging: { ignore: (req) => req.url === '/health' },
    serializers: {
      // pino-http installs its own `err` serializer on req.log, which would log every field of
      // the error (query parameters included); keep the allow-list one
      err: serializeError,
      req: (req: { method: string; url: string }) => ({
        method: req.method,
        url: req.url,
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  })
}
