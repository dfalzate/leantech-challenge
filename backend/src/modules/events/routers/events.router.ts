import { Router } from 'express'
import * as eventsController from '../controllers/events.controller.ts'

export const eventsRouter = Router()

eventsRouter.get('/', eventsController.listEvents)
eventsRouter.get('/:id', eventsController.getEvent)
