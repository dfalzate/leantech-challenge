import type { RequestHandler } from 'express'
import { parseEventId } from '../dtos/event-id.dto.ts'
import * as eventsService from '../services/events.service.ts'

/** GET /events. */
export const listEvents: RequestHandler = async (_req, res) => {
  res.json(await eventsService.listEvents())
}

/** GET /events/:id. */
export const getEvent: RequestHandler = async (req, res) => {
  const id = parseEventId(req.params.id)
  res.json(await eventsService.getEvent(id))
}
