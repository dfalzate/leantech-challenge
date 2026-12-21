import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makeStore } from '#src/app/store.ts'
import { EventsListPage } from '#src/features/events/pages/EventsListPage.tsx'
import { API_URL, events } from '../../../msw/fixtures.ts'
import { apiError } from '../../../msw/handlers.ts'
import { server } from '../../../msw/server.ts'
import { renderWithProviders } from '../../../utils/render.tsx'

describe('EventsListPage', () => {
  it('renders one card per event from the store', async () => {
    renderWithProviders(<EventsListPage />)

    const cards = await screen.findAllByRole('heading', { level: 2 })

    expect(cards.map((card) => card.textContent)).toEqual([
      'Summer Music Festival',
      'Tech Conference 2026',
      'Comedy Night',
      'Art Exhibition Opening',
    ])
    expect(screen.getByText('170 tickets available')).toBeInTheDocument()
  })

  it('shows a loading indicator while the events are fetched', async () => {
    renderWithProviders(<EventsListPage />)

    expect(
      screen.getByRole('progressbar', { name: 'Loading events' }),
    ).toBeInTheDocument()
    await screen.findAllByRole('heading', { level: 2 })
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('shows the API error message and recovers on retry', async () => {
    server.use(
      http.get(
        `${API_URL}/events`,
        () => apiError(500, 'INTERNAL_ERROR', 'Unexpected error'),
        { once: true },
      ),
    )
    renderWithProviders(<EventsListPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unexpected error',
    )

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(
      await screen.findByRole('heading', { name: 'Comedy Night' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('explains a network failure', async () => {
    server.use(http.get(`${API_URL}/events`, () => HttpResponse.error()))
    renderWithProviders(<EventsListPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not reach the server/i,
    )
  })

  it('shows an empty state when there are no events', async () => {
    server.use(http.get(`${API_URL}/events`, () => HttpResponse.json([])))
    renderWithProviders(<EventsListPage />)

    expect(
      await screen.findByText('No events available right now.'),
    ).toBeInTheDocument()
  })

  it('navigates to the event detail page when a card is clicked', async () => {
    renderWithProviders(<EventsListPage />)

    await userEvent.click(
      await screen.findByRole('link', { name: /Comedy Night/ }),
    )

    expect(screen.getByTestId('current-location')).toHaveTextContent(
      '/events/evt-comedy',
    )
  })

  it('refetches the events every time the page is opened', async () => {
    let available = 20
    server.use(
      http.get(`${API_URL}/events`, () =>
        HttpResponse.json(
          events.map((event) =>
            event.id === 'evt-comedy'
              ? {
                  ...event,
                  tiers: [{ ...event.tiers[0]!, available }],
                }
              : event,
          ),
        ),
      ),
    )
    const store = makeStore()
    const first = renderWithProviders(<EventsListPage />, { store })
    expect(await screen.findByText('20 tickets available')).toBeInTheDocument()
    first.unmount()

    available = 5
    renderWithProviders(<EventsListPage />, { store })

    expect(await screen.findByText('5 tickets available')).toBeInTheDocument()
  })

  it('keeps the events on screen when refreshing them fails', async () => {
    const store = makeStore()
    const first = renderWithProviders(<EventsListPage />, { store })
    expect(await screen.findByText('Comedy Night')).toBeInTheDocument()
    first.unmount()

    server.use(http.get(`${API_URL}/events`, () => HttpResponse.error()))
    renderWithProviders(<EventsListPage />, { store })

    expect(
      await screen.findByText(/Couldn't refresh the events/),
    ).toBeInTheDocument()
    expect(screen.getByText('Comedy Night')).toBeInTheDocument()
  })
})
