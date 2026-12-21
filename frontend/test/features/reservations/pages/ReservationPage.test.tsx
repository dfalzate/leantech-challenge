import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReservationDto } from '#src/api/types.ts'
import { ReservationPage } from '#src/features/reservations/pages/ReservationPage.tsx'
import {
  API_URL,
  buildOrder,
  buildReservation,
  CANCELLED_MESSAGE,
} from '../../../msw/fixtures.ts'
import { apiError } from '../../../msw/handlers.ts'
import { server } from '../../../msw/server.ts'
import { renderWithProviders } from '../../../utils/render.tsx'

const RESERVATION_URL = `${API_URL}/reservations/res-1`
const confirmedReservation = buildReservation({
  status: 'CONFIRMED',
  order: { id: 'ord-1', status: 'CONFIRMED' },
})

function renderPage(id = 'res-1') {
  return renderWithProviders(<ReservationPage />, {
    path: '/reservations/:id',
    route: `/reservations/${id}`,
  })
}

/** Serves GET /reservations/res-1 from a mutable value, like the real API. */
function serveReservation(initial: ReservationDto) {
  const state = { reservation: initial, gets: 0 }
  server.use(
    http.get(RESERVATION_URL, () => {
      state.gets += 1
      return HttpResponse.json(state.reservation)
    }),
  )
  return state
}

describe('ReservationPage', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the hold details, the expiry time and a live countdown', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date('2026-12-19T18:00:00.000Z'))
    serveReservation(
      buildReservation({ expiresAt: '2026-12-19T18:10:00.000Z' }),
    )
    renderPage()

    expect(
      await screen.findByRole('link', { name: 'Comedy Night' }),
    ).toHaveAttribute('href', '/events/evt-comedy')
    expect(screen.getByText('Front Row')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('$60.00')).toBeInTheDocument()
    expect(screen.getByText('$120.00')).toBeInTheDocument()
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByText('ana@example.com')).toBeInTheDocument()
    expect(screen.getByText('Held')).toBeInTheDocument()
    expect(screen.getByText(/hold expires at 6:10:00\sPM/)).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('10:00')

    act(() => vi.advanceTimersByTime(1000))

    expect(screen.getByRole('timer')).toHaveTextContent('09:59')
  })

  // jsdom has no layout, so this pins the styles; the overflow itself was checked at 375px.
  it('lets a long email wrap instead of running past the card', async () => {
    const email = `${'a'.repeat(60)}@example.com`
    serveReservation(
      buildReservation({ customer: { name: 'Ana Pérez', email } }),
    )
    renderPage()

    expect(await screen.findByText(email)).toHaveStyle({
      minWidth: '0',
      overflowWrap: 'anywhere',
    })
  })

  it('confirms the order and shows its id and confirmed status', async () => {
    const state = serveReservation(buildReservation())
    let confirmCalls = 0
    server.use(
      http.post(`${RESERVATION_URL}/confirm`, () => {
        confirmCalls += 1
        state.reservation = confirmedReservation
        return HttpResponse.json(buildOrder(buildReservation()))
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Confirm Order' }),
    )

    expect(await screen.findByText(/Order confirmed/)).toHaveTextContent(
      'Order ID: ord-1 · Status: Confirmed',
    )
    expect(screen.getByText('Confirmed')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Confirm Order' }),
    ).not.toBeInTheDocument()
    expect(confirmCalls).toBe(1)
  })

  it('shows the order from the confirm response before the reservation refetch lands', async () => {
    serveReservation(buildReservation())
    server.use(
      http.post(`${RESERVATION_URL}/confirm`, () =>
        HttpResponse.json(buildOrder(buildReservation())),
      ),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Confirm Order' }),
    )

    expect(await screen.findByText(/Order confirmed/)).toHaveTextContent(
      'Order ID: ord-1',
    )
  })

  it('shows the order when the reservation was already confirmed', async () => {
    serveReservation(confirmedReservation)
    renderPage()

    expect(await screen.findByText(/Order confirmed/)).toHaveTextContent(
      'Order ID: ord-1',
    )
  })

  it('shows an expired hold with a link back to the event', async () => {
    serveReservation(
      buildReservation({
        status: 'EXPIRED',
        expiresAt: '2026-12-19T17:00:00.000Z',
      }),
    )
    renderPage()

    expect(
      await screen.findByText(
        'This hold has expired and the tickets were released.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to event' })).toHaveAttribute(
      'href',
      '/events/evt-comedy',
    )
    expect(
      screen.queryByRole('button', { name: 'Confirm Order' }),
    ).not.toBeInTheDocument()
  })

  it('switches to expired when the countdown ends and re-checks with the server', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date('2026-12-19T18:00:00.000Z'))
    const state = serveReservation(
      buildReservation({ expiresAt: '2026-12-19T18:00:02.000Z' }),
    )
    renderPage()
    await screen.findByRole('button', { name: 'Confirm Order' })

    state.reservation = buildReservation({
      status: 'EXPIRED',
      expiresAt: '2026-12-19T18:00:02.000Z',
    })
    act(() => vi.advanceTimersByTime(2000))

    expect(
      screen.getByText('This hold has expired and the tickets were released.'),
    ).toBeInTheDocument()
    // waitFor polls with setInterval, which is faked here.
    vi.useRealTimers()
    await waitFor(() => expect(state.gets).toBe(2))
    expect(screen.getByText('Expired')).toBeInTheDocument()
  })

  it('moves to the expired view when confirm returns 410', async () => {
    const state = serveReservation(buildReservation())
    server.use(
      http.post(`${RESERVATION_URL}/confirm`, () => {
        state.reservation = buildReservation({ status: 'EXPIRED' })
        return apiError(410, 'RESERVATION_EXPIRED', 'Reservation has expired')
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Confirm Order' }),
    )

    expect(
      await screen.findByText(
        'This hold has expired and the tickets were released.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Reservation has expired'),
    ).not.toBeInTheDocument()
  })

  it('treats a 409 "already confirmed" on confirm as success and shows the order', async () => {
    const state = serveReservation(buildReservation())
    server.use(
      http.post(`${RESERVATION_URL}/confirm`, () => {
        state.reservation = confirmedReservation
        return apiError(
          409,
          'RESERVATION_ALREADY_CONFIRMED',
          'Reservation already confirmed',
          { details: { order: buildOrder(confirmedReservation) } },
        )
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Confirm Order' }),
    )

    expect(await screen.findByText(/Order confirmed/)).toHaveTextContent(
      'Order ID: ord-1',
    )
    expect(
      screen.queryByText('Reservation already confirmed'),
    ).not.toBeInTheDocument()
  })

  it('cancels the hold after confirmation and shows it as cancelled', async () => {
    const state = serveReservation(buildReservation())
    let cancelCalls = 0
    server.use(
      http.delete(RESERVATION_URL, () => {
        cancelCalls += 1
        state.reservation = buildReservation({ status: 'CANCELLED' })
        return HttpResponse.json({ message: CANCELLED_MESSAGE })
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    const dialog = screen.getByRole('dialog', {
      name: 'Cancel this reservation?',
    })
    expect(cancelCalls).toBe(0)
    await user.click(
      within(dialog).getByRole('button', { name: 'Cancel reservation' }),
    )

    expect(
      await screen.findByText(
        'This reservation was cancelled and the tickets were released.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to event' })).toBeVisible()
    expect(cancelCalls).toBe(1)
  })

  it('keeps the hold when the cancellation is not confirmed', async () => {
    serveReservation(buildReservation())
    let cancelCalls = 0
    server.use(
      http.delete(RESERVATION_URL, () => {
        cancelCalls += 1
        return HttpResponse.json({ message: CANCELLED_MESSAGE })
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Keep reservation' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Held')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm Order' })).toBeEnabled()
    expect(cancelCalls).toBe(0)
  })

  it('shows only the order when confirm fails after the sale was saved', async () => {
    // DECISIONS #4: PostgreSQL saved the sale, then MongoDB failed and the
    // API answered 500. The refetch finds the reservation confirmed.
    const state = serveReservation(buildReservation())
    server.use(
      http.post(`${RESERVATION_URL}/confirm`, () => {
        state.reservation = confirmedReservation
        return apiError(500, 'INTERNAL_ERROR', 'Internal server error')
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Confirm Order' }),
    )

    expect(await screen.findByText(/Order confirmed/)).toHaveTextContent(
      'Order ID: ord-1',
    )
    expect(screen.queryByText('Internal server error')).not.toBeInTheDocument()
  })

  it("shows only the latest action's error", async () => {
    serveReservation(buildReservation())
    server.use(
      http.post(`${RESERVATION_URL}/confirm`, () =>
        apiError(500, 'INTERNAL_ERROR', 'Internal server error'),
      ),
      http.delete(RESERVATION_URL, () => HttpResponse.error()),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Confirm Order' }),
    )
    expect(await screen.findByText('Internal server error')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Cancel reservation' }))

    expect(
      await screen.findByText(/could not reach the server/i),
    ).toBeInTheDocument()
    expect(screen.queryByText('Internal server error')).not.toBeInTheDocument()
  })

  it('shows a network error on confirm and keeps the actions available', async () => {
    serveReservation(buildReservation())
    server.use(
      http.post(`${RESERVATION_URL}/confirm`, () => HttpResponse.error()),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Confirm Order' }),
    )

    expect(
      await screen.findByText(/could not reach the server/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm Order' })).toBeEnabled()
  })

  it('shows a not-found state for an unknown reservation', async () => {
    server.use(
      http.get(`${API_URL}/reservations/res-missing`, () =>
        apiError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found'),
      ),
    )
    renderPage('res-missing')

    expect(
      await screen.findByRole('heading', { name: 'Reservation not found' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Back to events' }),
    ).toHaveAttribute('href', '/')
  })

  it('shows other load errors with a retry that recovers', async () => {
    server.use(
      http.get(
        RESERVATION_URL,
        () => apiError(500, 'INTERNAL_ERROR', 'Unexpected error'),
        { once: true },
      ),
    )
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText('Unexpected error')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(
      await screen.findByRole('button', { name: 'Confirm Order' }),
    ).toBeInTheDocument()
  })

  it('shows a loading indicator while the reservation is fetched', async () => {
    renderPage()

    expect(
      screen.getByRole('progressbar', { name: 'Loading reservation' }),
    ).toBeInTheDocument()
    await screen.findByRole('button', { name: 'Confirm Order' })
  })

  it('keeps the hold and its actions when confirm and the refresh both fail', async () => {
    serveReservation(buildReservation())
    const user = userEvent.setup()
    renderPage()
    const confirmButton = await screen.findByRole('button', {
      name: 'Confirm Order',
    })

    server.use(
      http.post(`${RESERVATION_URL}/confirm`, () => HttpResponse.error()),
      http.get(RESERVATION_URL, () => HttpResponse.error()),
    )
    await user.click(confirmButton)

    expect(
      await screen.findByText(/Couldn't refresh the reservation/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm Order' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
  })
})
