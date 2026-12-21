import { http, HttpResponse } from 'msw'
import type {
  ApiError,
  ApiErrorCode,
  CancelReservationResponse,
  CreateReservationRequest,
  EventDto,
  OrderDto,
  ReservationDto,
} from '#src/api/types.ts'
import {
  API_URL,
  buildOrder,
  buildReservation,
  CANCELLED_MESSAGE,
  events,
} from './fixtures.ts'

export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
  extra: Omit<ApiError['error'], 'code' | 'message'> = {},
) {
  return HttpResponse.json<ApiError>(
    { error: { code, message, ...extra } },
    { status },
  )
}

// Happy-path API. Tests override single routes with `server.use(...)`;
// business rules stay in the backend and are not re-implemented here.
export const handlers = [
  http.get(`${API_URL}/events`, () => HttpResponse.json<EventDto[]>(events)),

  http.get<{ id: string }, never, EventDto | ApiError>(
    `${API_URL}/events/:id`,
    ({ params }) => {
      const event = events.find((e) => e.id === params.id)
      return event
        ? HttpResponse.json(event)
        : apiError(404, 'EVENT_NOT_FOUND', 'Event not found')
    },
  ),

  http.post<never, CreateReservationRequest, ReservationDto | ApiError>(
    `${API_URL}/reservations`,
    async ({ request }) => {
      const body = await request.json()
      const event = events.find((e) => e.id === body.eventId)
      if (!event) return apiError(404, 'EVENT_NOT_FOUND', 'Event not found')
      const tier = event.tiers.find((t) => t.id === body.tierId)
      if (!tier) {
        return apiError(
          404,
          'TIER_NOT_FOUND',
          'Ticket tier not found for this event',
        )
      }
      const reservation = buildReservation({
        event: { id: event.id, name: event.name },
        tier: { id: tier.id, name: tier.name },
        quantity: body.quantity,
        unitPriceCents: tier.priceCents,
        totalCents: tier.priceCents * body.quantity,
        customer: { name: body.customerName, email: body.customerEmail },
      })
      return HttpResponse.json(reservation, { status: 201 })
    },
  ),

  http.get(`${API_URL}/reservations/:id`, ({ params }) =>
    HttpResponse.json<ReservationDto>(
      buildReservation({ id: String(params.id) }),
    ),
  ),

  http.post(`${API_URL}/reservations/:id/confirm`, ({ params }) =>
    HttpResponse.json<OrderDto>(
      buildOrder(buildReservation({ id: String(params.id) })),
    ),
  ),

  http.delete(`${API_URL}/reservations/:id`, () =>
    HttpResponse.json<CancelReservationResponse>({
      message: CANCELLED_MESSAGE,
    }),
  ),
]
