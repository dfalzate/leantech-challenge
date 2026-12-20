import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import type {
  CancelReservationResponse,
  CreateReservationRequest,
  EventDto,
  OrderDto,
  ReservationDto,
} from './types.ts'

// Tags drive refetching: whatever changes availability invalidates the
// affected events, so the UI never relies on a manual refetch call.
export const api = createApi({
  reducerPath: 'api',
  baseQuery: fetchBaseQuery({
    baseUrl: import.meta.env.VITE_API_BASE_URL ?? '/api',
  }),
  tagTypes: ['Event', 'Reservation'],
  endpoints: (build) => ({
    getEvents: build.query<EventDto[], void>({
      query: () => '/events',
      providesTags: (events = []) => [
        { type: 'Event', id: 'LIST' },
        ...events.map((event) => ({ type: 'Event' as const, id: event.id })),
      ],
    }),
    getEvent: build.query<EventDto, string>({
      query: (id) => `/events/${id}`,
      providesTags: (_event, _error, id) => [{ type: 'Event', id }],
    }),
    getReservation: build.query<ReservationDto, string>({
      query: (id) => `/reservations/${id}`,
      providesTags: (_reservation, _error, id) => [{ type: 'Reservation', id }],
    }),
    // Invalidates on error too: a 409 means our availability was stale.
    createReservation: build.mutation<ReservationDto, CreateReservationRequest>(
      {
        query: (body) => ({ url: '/reservations', method: 'POST', body }),
        invalidatesTags: (_reservation, _error, body) => [
          { type: 'Event', id: body.eventId },
          { type: 'Event', id: 'LIST' },
        ],
      },
    ),
    // Confirming does not change availability: the hold already counted.
    confirmReservation: build.mutation<OrderDto, string>({
      query: (id) => ({ url: `/reservations/${id}/confirm`, method: 'POST' }),
      invalidatesTags: (_order, _error, id) => [{ type: 'Reservation', id }],
    }),
    // Cancelling releases tickets. The event id is not part of the call,
    // so every event is refetched (cheap with a handful of events).
    cancelReservation: build.mutation<CancelReservationResponse, string>({
      query: (id) => ({ url: `/reservations/${id}`, method: 'DELETE' }),
      invalidatesTags: (_response, _error, id) => [
        { type: 'Reservation', id },
        'Event',
      ],
    }),
  }),
})

export const {
  useGetEventsQuery,
  useGetEventQuery,
  useGetReservationQuery,
  useCreateReservationMutation,
  useConfirmReservationMutation,
  useCancelReservationMutation,
} = api
