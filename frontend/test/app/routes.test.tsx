import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { routes } from '#src/app/routes.tsx'
import { renderRoutes } from '../utils/render.tsx'

describe('routes', () => {
  it.each([
    ['/', 'Events'],
    ['/events/evt-comedy', 'Comedy Night'],
    ['/reservations/res-1', 'Reservation'],
    ['/does-not-exist', 'Page not found'],
  ])('renders %s as "%s" inside the layout', async (url, heading) => {
    renderRoutes(routes, { route: url })

    expect(
      await screen.findByRole('heading', { level: 1, name: heading }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Ticket Reservation' }),
    ).toBeInTheDocument()
  })
})
