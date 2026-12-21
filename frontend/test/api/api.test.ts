import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { api } from '#src/api/api.ts'
import type {
  CreateReservationRequest,
  EventDto,
  OrderDto,
} from '#src/api/types.ts'
import { type AppStore, makeStore } from '#src/app/store.ts'
import {
  API_URL,
  buildOrder,
  buildReservation,
  CANCELLED_MESSAGE,
  events,
} from '../msw/fixtures.ts'
import { apiError } from '../msw/handlers.ts'
import { server } from '../msw/server.ts'

const EVENT_ID = 'evt-comedy'
const TIER_ID = 'tier-comedy-front'

const request: CreateReservationRequest = {
  eventId: EVENT_ID,
  tierId: TIER_ID,
  quantity: 2,
  customerName: 'Ana Pérez',
  customerEmail: 'ana@example.com',
}

function comedyWithAvailability(available: number): EventDto {
  const comedy = events.find((event) => event.id === EVENT_ID)
  if (!comedy) throw new Error('Comedy Night fixture missing')
  return {
    ...comedy,
    tiers: comedy.tiers.map((tier) =>
      tier.id === TIER_ID ? { ...tier, available } : tier,
    ),
  }
}

/** Serves the event from a mutable counter, like the real availability. */
function serveEventWithAvailability(initial: number) {
  const state = { available: initial }
  server.use(
    http.get(`${API_URL}/events/${EVENT_ID}`, () =>
      HttpResponse.json(comedyWithAvailability(state.available)),
    ),
  )
  return state
}

function cachedAvailability(store: AppStore): number | undefined {
  const { data } = api.endpoints.getEvent.select(EVENT_ID)(store.getState())
  return data?.tiers.find((tier) => tier.id === TIER_ID)?.available
}

describe('api', () => {
  it('loads every event with its tiers', async () => {
    const store = makeStore()

    const { data } = await store.dispatch(api.endpoints.getEvents.initiate())

    expect(data?.map((event) => event.name)).toEqual([
      'Summer Music Festival',
      'Tech Conference 2026',
      'Comedy Night',
      'Art Exhibition Opening',
    ])
    expect(data?.[0]?.tiers).toHaveLength(3)
  })

  it('refetches the event after a reservation is created', async () => {
    const state = serveEventWithAvailability(20)
    server.use(
      http.post(`${API_URL}/reservations`, () => {
        state.available -= 2
        return HttpResponse.json(buildReservation(), { status: 201 })
      }),
    )
    const store = makeStore()
    const subscription = store.dispatch(
      api.endpoints.getEvent.initiate(EVENT_ID),
    )
    await subscription

    await store.dispatch(api.endpoints.createReservation.initiate(request))

    await vi.waitFor(() => expect(cachedAvailability(store)).toBe(18))
    subscription.unsubscribe()
  })

  it('sends the idempotency key as a header and keeps it out of the body', async () => {
    const received: { key: string | null; body: unknown }[] = []
    server.use(
      http.post(`${API_URL}/reservations`, async ({ request: req }) => {
        received.push({
          key: req.headers.get('Idempotency-Key'),
          body: await req.json(),
        })
        return HttpResponse.json(buildReservation(), { status: 201 })
      }),
    )
    const store = makeStore()

    await store.dispatch(
      api.endpoints.createReservation.initiate({
        ...request,
        idempotencyKey: 'key-1',
      }),
    )
    await store.dispatch(api.endpoints.createReservation.initiate(request))

    expect(received).toEqual([
      { key: 'key-1', body: request },
      { key: null, body: request },
    ])
  })

  it('refetches the event after a 409 so the shown availability is fresh', async () => {
    const state = serveEventWithAvailability(20)
    server.use(
      http.post(`${API_URL}/reservations`, () => {
        state.available = 1
        return apiError(
          409,
          'INSUFFICIENT_AVAILABILITY',
          'Not enough tickets',
          {
            details: { available: 1, requested: 2 },
          },
        )
      }),
    )
    const store = makeStore()
    const subscription = store.dispatch(
      api.endpoints.getEvent.initiate(EVENT_ID),
    )
    await subscription

    const result = await store.dispatch(
      api.endpoints.createReservation.initiate(request),
    )

    expect(result.error).toMatchObject({ status: 409 })
    await vi.waitFor(() => expect(cachedAvailability(store)).toBe(1))
    subscription.unsubscribe()
  })

  it('refetches the reservation after it is confirmed', async () => {
    let confirmed = false
    server.use(
      http.get(`${API_URL}/reservations/res-1`, () =>
        HttpResponse.json(
          confirmed
            ? buildReservation({
                status: 'CONFIRMED',
                order: { id: 'ord-1', status: 'CONFIRMED' },
              })
            : buildReservation(),
        ),
      ),
      http.post(`${API_URL}/reservations/res-1/confirm`, () => {
        confirmed = true
        return HttpResponse.json<OrderDto>(buildOrder(buildReservation()))
      }),
    )
    const store = makeStore()
    const subscription = store.dispatch(
      api.endpoints.getReservation.initiate('res-1'),
    )
    await subscription

    await store.dispatch(api.endpoints.confirmReservation.initiate('res-1'))

    await vi.waitFor(() =>
      expect(
        api.endpoints.getReservation.select('res-1')(store.getState()).data,
      ).toMatchObject({ status: 'CONFIRMED', order: { id: 'ord-1' } }),
    )
    subscription.unsubscribe()
  })

  it('refetches events after a cancellation releases tickets', async () => {
    const state = serveEventWithAvailability(18)
    server.use(
      http.delete(`${API_URL}/reservations/res-1`, () => {
        state.available += 2
        return HttpResponse.json({ message: CANCELLED_MESSAGE })
      }),
    )
    const store = makeStore()
    const subscription = store.dispatch(
      api.endpoints.getEvent.initiate(EVENT_ID),
    )
    await subscription

    await store.dispatch(api.endpoints.cancelReservation.initiate('res-1'))

    await vi.waitFor(() => expect(cachedAvailability(store)).toBe(20))
    subscription.unsubscribe()
  })
})
