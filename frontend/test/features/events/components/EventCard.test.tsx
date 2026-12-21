import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EventCard } from '#src/features/events/components/EventCard.tsx'
import { events } from '../../../msw/fixtures.ts'
import { renderWithProviders } from '../../../utils/render.tsx'

const summer = events[0]!

describe('EventCard', () => {
  it('shows the name, UTC date, location and total availability', () => {
    renderWithProviders(<EventCard event={summer} />)

    expect(
      screen.getByRole('heading', { name: 'Summer Music Festival' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Sat, Oct 10, 2026, 6:00 PM UTC', {
        normalizer: (text) => text.replace(/\s+/g, ' ').trim(),
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('Central Park Amphitheater')).toBeInTheDocument()
    expect(screen.getByText('650 tickets available')).toBeInTheDocument()
  })

  it('links to the event detail page', () => {
    renderWithProviders(<EventCard event={summer} />)

    expect(
      screen.getByRole('link', { name: /Summer Music Festival/ }),
    ).toHaveAttribute('href', '/events/evt-summer')
  })

  it('shows "Sold out" when no tier has tickets left', () => {
    const soldOut = {
      ...summer,
      tiers: summer.tiers.map((tier) => ({ ...tier, available: 0 })),
    }

    renderWithProviders(<EventCard event={soldOut} />)

    expect(screen.getByText('Sold out')).toBeInTheDocument()
    expect(screen.queryByText(/tickets available/)).not.toBeInTheDocument()
  })
})
