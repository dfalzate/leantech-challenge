import { http, HttpResponse } from 'msw'
import type {
  ApiError,
  ApiErrorCode,
  CreateReservationRequest,
} from '#src/api/types.ts'
import { API_URL, buildOrder, buildReservation, events } from './fixtures.ts'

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
  http.get(`${API_URL}/events`, () => HttpResponse.json(events)),

  http.get(`${API_URL}/events/:id`, ({ params }) => {
    const event = events.find((e) => e.id === params.id)
    return event
      ? HttpResponse.json(event)
      : apiError(404, 'EVENT_NOT_FOUND', 'Event not found')
  }),

  http.post(`${API_URL}/reservations`, async ({ request }) => {
    const body = (await request.json()) as CreateReservationRequest
    const event = events.find((e) => e.id === body.eventId)
    const tier = event?.tiers.find((t) => t.id === body.tierId)
    if (!event || !tier) {
      return apiError(404, 'EVENT_NOT_FOUND', 'Event or tier not found')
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
  }),

  http.get(`${API_URL}/reservations/:id`, ({ params }) =>
    HttpResponse.json(buildReservation({ id: String(params.id) })),
  ),

  http.post(`${API_URL}/reservations/:id/confirm`, ({ params }) =>
    HttpResponse.json(buildOrder(buildReservation({ id: String(params.id) }))),
  ),

  http.delete(`${API_URL}/reservations/:id`, () =>
    HttpResponse.json({ message: 'Reservation cancelled' }),
  ),
]
