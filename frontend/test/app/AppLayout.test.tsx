import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppLayout } from '#src/app/AppLayout.tsx'
import { renderRoutes } from '../utils/render.tsx'

describe('AppLayout', () => {
  it('renders the child route inside the main area', () => {
    renderRoutes([
      {
        element: <AppLayout />,
        children: [{ path: '/', element: <p>Child page</p> }],
      },
    ])

    expect(screen.getByRole('main')).toHaveTextContent('Child page')
  })

  it('navigates home from the app title', async () => {
    renderRoutes(
      [
        {
          element: <AppLayout />,
          children: [
            { path: '/', element: <p>Home page</p> },
            { path: '/other', element: <p>Other page</p> },
          ],
        },
      ],
      { route: '/other' },
    )

    await userEvent.click(
      screen.getByRole('link', { name: 'Ticket Reservation' }),
    )

    expect(screen.getByText('Home page')).toBeInTheDocument()
  })
})
