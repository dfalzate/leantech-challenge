import express, { type Express } from 'express'
import { eventsRouter } from './modules/events/routers/events.router.ts'
import { reservationsRouter } from './modules/reservations/routers/reservations.router.ts'
import { errorHandler, notFoundHandler } from './shared/http/error-handler.ts'
import { createRequestLogger } from './shared/http/request-logger.ts'
import { logger } from './shared/logging/logger.ts'

export function createApp(): Express {
  const app = express()

  app.disable('x-powered-by')
  app.use(createRequestLogger(logger))
  app.use(express.json())

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  app.use('/events', eventsRouter)
  app.use('/reservations', reservationsRouter)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
