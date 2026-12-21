import { describe, expect, it } from 'vitest'
import * as reservationsController from '#src/modules/reservations/controllers/reservations.controller.ts'
import { reservationsRouter } from '#src/modules/reservations/routers/reservations.router.ts'
import { routesOf } from '../../../helpers/routes.ts'

// Wiring only: what each route does is covered over HTTP in reservations.controller.int.test.ts
describe('reservationsRouter', () => {
  it('maps each route to its controller', () => {
    expect(routesOf(reservationsRouter)).toEqual([
      ['POST', '/', reservationsController.createReservation],
      ['GET', '/:id', reservationsController.getReservation],
      ['POST', '/:id/confirm', reservationsController.confirmReservation],
      ['DELETE', '/:id', reservationsController.cancelReservation],
    ])
  })
})
