import { Router } from 'express'
import * as reservationsController from '../controllers/reservations.controller.ts'

export const reservationsRouter = Router()

reservationsRouter.post('/', reservationsController.createReservation)
reservationsRouter.get('/:id', reservationsController.getReservation)
reservationsRouter.post(
  '/:id/confirm',
  reservationsController.confirmReservation,
)
reservationsRouter.delete('/:id', reservationsController.cancelReservation)
