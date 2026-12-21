import { describe, expect, it } from 'vitest'
import * as eventsController from '#src/modules/events/controllers/events.controller.ts'
import { eventsRouter } from '#src/modules/events/routers/events.router.ts'
import { routesOf } from '../../../helpers/routes.ts'

// Wiring only: what each route does is covered over HTTP in events.controller.int.test.ts
describe('eventsRouter', () => {
  it('maps each route to its controller', () => {
    expect(routesOf(eventsRouter)).toEqual([
      ['GET', '/', eventsController.listEvents],
      ['GET', '/:id', eventsController.getEvent],
    ])
  })
})
