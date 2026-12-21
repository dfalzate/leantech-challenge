import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { EventDto } from '#src/api/types.ts'
import { makeStore } from '#src/app/store.ts'
import { EventDetailPage } from '#src/features/events/pages/EventDetailPage.tsx'
import { API_URL, events } from '../../../msw/fixtures.ts'
import { apiError } from '../../../msw/handlers.ts'
import { server } from '../../../msw/server.ts'
import { renderWithProviders } from '../../../utils/render.tsx'

const comedy = events.find((event) => event.id === 'evt-comedy')!

function comedyWithFrontRow(available: number): EventDto {
  return {
    ...comedy,
    tiers: comedy.tiers.map((tier) =>
      tier.id === 'tier-comedy-front' ? { ...tier, available } : tier,
    ),
  }
}

function renderPage(eventId = 'evt-comedy', store = makeStore()) {
  return renderWithProviders(<EventDetailPage />, {
    path: '/events/:id',
    route: `/events/${eventId}`,
    store,
  })
}

describe('EventDetailPage', () => {
  it('shows the event header', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Comedy Night' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Downtown Theater/)).toBeInTheDocument()
    expect(screen.getByText(/Sat, Oct 3, 2026/)).toBeInTheDocument()
    expect(
      screen.getByText(
        'An evening of stand-up comedy with three headlining comedians.',
      ),
    ).toBeInTheDocument()
  })

  it('lists every tier with its price and availability', async () => {
    renderPage()

    const tiers = await screen.findAllByRole('heading', { level: 2 })
    expect(tiers.map((tier) => tier.textContent)).toEqual([
      'Front Row',
      'Regular',
    ])
    expect(screen.getByText('$60.00')).toBeInTheDocument()
    expect(screen.getByText('20 available')).toBeInTheDocument()
    expect(screen.getByText('$25.00')).toBeInTheDocument()
    expect(screen.getByText('150 available')).toBeInTheDocument()
  })

  it('shows a loading indicator while the event is fetched', async () => {
    renderPage()

    expect(
      screen.getByRole('progressbar', { name: 'Loading event' }),
    ).toBeInTheDocument()
    await screen.findByRole('heading', { level: 1 })
  })

  it('shows a not-found state for an unknown event', async () => {
    renderPage('evt-missing')

    expect(
      await screen.findByRole('heading', { name: 'Event not found' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Back to events' }),
    ).toHaveAttribute('href', '/')
  })

  it('shows other errors with a retry that recovers', async () => {
    server.use(
      http.get(
        `${API_URL}/events/evt-comedy`,
        () => apiError(500, 'INTERNAL_ERROR', 'Unexpected error'),
        { once: true },
      ),
    )
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unexpected error',
    )
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Comedy Night' }),
    ).toBeInTheDocument()
  })

  it('disables reserving a sold-out tier', async () => {
    server.use(
      http.get(`${API_URL}/events/evt-comedy`, () =>
        HttpResponse.json(comedyWithFrontRow(0)),
      ),
    )
    renderPage()

    expect(
      await screen.findByRole('button', { name: 'Reserve Front Row' }),
    ).toBeDisabled()
    expect(screen.getByText('Sold out')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Reserve Regular' }),
    ).toBeEnabled()
  })

  it('opens the reserve dialog for the chosen tier', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Reserve Regular' }),
    )

    expect(
      screen.getByRole('dialog', { name: 'Reserve Regular' }),
    ).toBeInTheDocument()
  })

  it('refreshes availability after a 409 and caps the quantity at the new value', async () => {
    const state = { available: 20 }
    server.use(
      http.get(`${API_URL}/events/evt-comedy`, () =>
        HttpResponse.json(comedyWithFrontRow(state.available)),
      ),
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
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Reserve Front Row' }),
    )
    const dialog = screen.getByRole('dialog')
    await user.clear(
      within(dialog).getByRole('spinbutton', { name: 'Quantity' }),
    )
    await user.type(
      within(dialog).getByRole('spinbutton', { name: 'Quantity' }),
      '2',
    )
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Name' }),
      'Ana Pérez',
    )
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Email' }),
      'ana@example.com',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Reserve' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'only 1 left, you asked for 2',
    )
    expect(await within(dialog).findByText(/· 1 available/)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Reserve' }))

    expect(
      await within(dialog).findByText('Only 1 ticket available'),
    ).toBeInTheDocument()
  })

  it('refetches the event every time the page is opened', async () => {
    const state = { available: 20 }
    server.use(
      http.get(`${API_URL}/events/evt-comedy`, () =>
        HttpResponse.json(comedyWithFrontRow(state.available)),
      ),
    )
    const store = makeStore()
    const first = renderPage('evt-comedy', store)
    expect(await screen.findByText('20 available')).toBeInTheDocument()
    first.unmount()

    state.available = 5
    renderPage('evt-comedy', store)

    expect(await screen.findByText('5 available')).toBeInTheDocument()
  })

  it('keeps the reserve dialog and its values when reserving and refreshing both fail', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Reserve Front Row' }),
    )
    const dialog = screen.getByRole('dialog')
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Name' }),
      'Ana Pérez',
    )
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Email' }),
      'ana@example.com',
    )

    // The backend goes down: the POST fails, and so does the refetch it triggers.
    server.use(
      http.post(`${API_URL}/reservations`, () => HttpResponse.error()),
      http.get(`${API_URL}/events/evt-comedy`, () => HttpResponse.error()),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Reserve' }))

    expect(
      await screen.findByText(/Couldn't refresh the event/),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('dialog')).getByText(
        /could not reach the server/i,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(
      'Ana Pérez',
    )
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue(
      'ana@example.com',
    )
  })
})
