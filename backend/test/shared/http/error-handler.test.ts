import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import {
  ConflictError,
  GoneError,
  NotFoundError,
} from '#src/shared/http/app-error.ts'
import {
  errorHandler,
  notFoundHandler,
} from '#src/shared/http/error-handler.ts'

function buildApp(route: express.RequestHandler) {
  const app = express()
  app.use(express.json())
  app.post('/test', route)
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

describe('errorHandler', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('maps unexpected errors to a generic 500 without leaking the message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = buildApp(() => {
      throw new Error('connection string with secrets')
    })

    const res = await request(app).post('/test')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' },
    })
    expect(JSON.stringify(res.body)).not.toContain('secrets')
  })

  it('catches errors thrown from async handlers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = buildApp(async () => {
      throw new Error('async failure')
    })

    const res = await request(app).post('/test')

    expect(res.status).toBe(500)
  })

  it('maps malformed JSON bodies to 400', async () => {
    const app = buildApp((_req, res) => {
      res.sendStatus(204)
    })

    const res = await request(app)
      .post('/test')
      .set('Content-Type', 'application/json')
      .send('{not json')

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_JSON')
  })

  it('maps an oversized body to 413 instead of 500', async () => {
    const app = buildApp((_req, res) => {
      res.sendStatus(204)
    })

    const res = await request(app)
      .post('/test')
      .send({ padding: 'x'.repeat(200_000) })

    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE')
  })

  it('keeps the 4xx status of other unreadable bodies', async () => {
    const app = buildApp((_req, res) => {
      res.sendStatus(204)
    })

    const res = await request(app)
      .post('/test')
      .set('Content-Type', 'application/json; charset=latin1')
      .send('{}')

    expect(res.status).toBe(415)
    expect(res.body.error.code).toBe('INVALID_REQUEST_BODY')
  })

  it.each([
    [new NotFoundError('RESERVATION_NOT_FOUND', 'Reservation not found'), 404],
    [new GoneError('RESERVATION_EXPIRED', 'Reservation has expired'), 410],
    [
      new ConflictError(
        'RESERVATION_ALREADY_CONFIRMED',
        'Reservation is already confirmed',
      ),
      409,
    ],
  ])('maps %s to its status, code and message', async (error, status) => {
    const app = buildApp(() => {
      throw error
    })

    const res = await request(app).post('/test')

    expect(res.status).toBe(status)
    expect(res.body).toEqual({
      error: { code: error.code, message: error.message },
    })
  })

  it('includes the details of a conflict, such as current availability', async () => {
    const app = buildApp(async () => {
      throw new ConflictError(
        'INSUFFICIENT_AVAILABILITY',
        'Only 2 tickets left',
        { available: 2, requested: 5 },
      )
    })

    const res = await request(app).post('/test')

    expect(res.status).toBe(409)
    expect(res.body.error.details).toEqual({ available: 2, requested: 5 })
  })

  it('maps Zod errors to 400 with one message per field', async () => {
    const schema = z.object({
      quantity: z.number().int().positive(),
      customer: z.object({ email: z.email() }),
    })
    const app = buildApp((req, res) => {
      schema.parse(req.body)
      res.sendStatus(204)
    })

    const res = await request(app)
      .post('/test')
      .send({ quantity: -1.5, customer: { email: 'not-an-email' } })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(Object.keys(res.body.error.fields).sort()).toEqual([
      'customer.email',
      'quantity',
    ])
    expect(res.body.error.fields.quantity).toEqual(expect.any(String))
  })

  it('reports a body that is not an object under the `body` field', async () => {
    const app = buildApp((req, res) => {
      z.object({ quantity: z.number() }).parse(req.body)
      res.sendStatus(204)
    })

    const res = await request(app).post('/test').send([1, 2])

    expect(res.status).toBe(400)
    expect(res.body.error.fields).toEqual({ body: expect.any(String) })
  })
})

describe('errorHandler with path parameters', () => {
  it('maps a parameter that cannot be percent-decoded to 404, not 500', async () => {
    const app = express()
    app.get('/items/:id', (_req, res) => {
      res.json({ ok: true })
    })
    app.use(errorHandler)

    const res = await request(app).get('/items/%E0%A4%A')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'No resource matches this URL' },
    })
  })
})

describe('notFoundHandler', () => {
  it('returns 404 with the method and path', async () => {
    const app = buildApp((_req, res) => {
      res.sendStatus(204)
    })

    const res = await request(app).delete('/missing')

    expect(res.status).toBe(404)
    expect(res.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'Route DELETE /missing not found',
    })
  })
})
