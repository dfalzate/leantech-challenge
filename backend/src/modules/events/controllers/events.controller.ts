import type { RequestHandler } from 'express'
import { parseIdOr404 } from '../../../shared/http/parse-id.ts'
import * as eventsService from '../services/events.service.ts'

/** GET /events. */
export const listEvents: RequestHandler = async (_req, res) => {
  res.json(await eventsService.listEvents())
}

/** GET /events/:id. */
export const getEvent: RequestHandler = async (req, res) => {
  const id = parseIdOr404(req.params.id, 'EVENT_NOT_FOUND', 'Event not found')
  res.json(await eventsService.getEvent(id))
}
