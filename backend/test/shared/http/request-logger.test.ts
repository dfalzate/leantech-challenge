import express from 'express'
import { pino } from 'pino'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { errorHandler } from '#src/shared/http/error-handler.ts'
import { createRequestLogger } from '#src/shared/http/request-logger.ts'
import { loggerOptions } from '#src/shared/logging/logger.ts'

type LogLine = Record<string, unknown> & { level: number; msg: string }

/** An app with the request logger writing to memory, as app.ts wires it. */
function buildApp() {
  const lines: LogLine[] = []
  const logger = pino(
    { ...loggerOptions, level: 'info' },
    { write: (line: string) => lines.push(JSON.parse(line) as LogLine) },
  )
  const app = express()
  app.use(createRequestLogger(logger))
  app.use(express.json())
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })
  app.post('/reservations', () => {
    throw Object.assign(new Error('insert failed'), {
      parameters: ['Ana Pérez', 'ana@example.com'],
    })
  })
  app.get('/events', (_req, res) => {
    res.json([])
  })
  app.use(errorHandler)
  return { app, lines }
}

/** The request is logged when its response finishes, which can land just after supertest resolves. */
async function logged(lines: LogLine[], count: number): Promise<LogLine[]> {
  await vi.waitFor(() => {
    expect(lines.length).toBeGreaterThanOrEqual(count)
  })
  return lines
}

describe('createRequestLogger', () => {
  it('logs one line per request with a request id it also returns', async () => {
    const { app, lines } = buildApp()

    const res = await request(app).get('/events?limit=1')

    const requestId = res.headers['x-request-id']
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/)
    const [line] = await logged(lines, 1)
    expect(line).toMatchObject({
      level: 30,
      reqId: requestId,
      req: { method: 'GET', url: '/events?limit=1' },
      res: { statusCode: 200 },
      responseTime: expect.any(Number),
    })
  })

  it('keeps a well-formed X-Request-Id from the client and replaces any other', async () => {
    const { app } = buildApp()

    const kept = await request(app)
      .get('/events')
      .set('X-Request-Id', 'abc-123')
    const replaced = await request(app)
      .get('/events')
      .set('X-Request-Id', 'abc 123 {"injected":true}')

    expect(kept.headers['x-request-id']).toBe('abc-123')
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('ties an unexpected error to its request and never logs the request body or the error values', async () => {
    const { app, lines } = buildApp()

    const res = await request(app)
      .post('/reservations')
      .send({ customerName: 'Ana Pérez', customerEmail: 'ana@example.com' })

    expect(res.status).toBe(500)
    const requestId = res.headers['x-request-id']
    const [error, completed] = await logged(lines, 2)
    expect(error).toMatchObject({
      level: 50,
      reqId: requestId,
      msg: 'Unhandled error',
      err: { type: 'Error', message: 'insert failed' },
    })
    expect(completed).toMatchObject({
      level: 50,
      reqId: requestId,
      res: { statusCode: 500 },
    })
    expect(JSON.stringify(lines)).not.toContain('ana@example.com')
  })

  it('logs 4xx at info, since they are expected outcomes', async () => {
    const { app, lines } = buildApp()

    await request(app).get('/missing')

    const [line] = await logged(lines, 1)
    expect(line).toMatchObject({ level: 30, res: { statusCode: 404 } })
  })

  it('does not log health checks', async () => {
    const { app, lines } = buildApp()

    await request(app).get('/health')
    await request(app).get('/events')

    const all = await logged(lines, 1)
    expect(all.map((line) => (line.req as { url: string }).url)).toEqual([
      '/events',
    ])
  })
})
