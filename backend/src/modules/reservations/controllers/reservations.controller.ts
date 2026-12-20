import type { RequestHandler } from 'express'
import { createReservationSchema } from '../dtos/create-reservation.dto.ts'
import { parseReservationId } from '../dtos/reservation-id.dto.ts'
import * as reservationsService from '../services/reservations.service.ts'

/** POST /reservations. A ZodError from `parse` becomes a 400 in the central error handler. */
export const createReservation: RequestHandler = async (req, res) => {
  const input = createReservationSchema.parse(req.body)
  const reservation = await reservationsService.createReservation(input)
  res.status(201).location(`/reservations/${reservation.id}`).json(reservation)
}

/** POST /reservations/:id/confirm. */
export const confirmReservation: RequestHandler = async (req, res) => {
  const id = parseReservationId(req.params.id)
  res.json(await reservationsService.confirmReservation(id))
}

/** DELETE /reservations/:id: releases a hold (soft cancel, the row is kept). */
export const cancelReservation: RequestHandler = async (req, res) => {
  const id = parseReservationId(req.params.id)
  res.json(await reservationsService.cancelReservation(id))
}

/** GET /reservations/:id. */
export const getReservation: RequestHandler = async (req, res) => {
  const id = parseReservationId(req.params.id)
  res.json(await reservationsService.getReservation(id))
}
