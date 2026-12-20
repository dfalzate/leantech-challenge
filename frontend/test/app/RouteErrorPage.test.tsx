import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteErrorPage } from '#src/app/RouteErrorPage.tsx'
import { renderRoutes } from '../utils/render.tsx'

function CrashingPage(): never {
  throw new Error('Render failed')
}

describe('RouteErrorPage', () => {
  // React and React Router log the thrown error; keep the test output clean.
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('replaces a crashed route with a friendly message and a way back', () => {
    renderRoutes([
      {
        path: '/',
        element: <CrashingPage />,
        errorElement: <RouteErrorPage />,
      },
    ])

    expect(
      screen.getByRole('heading', { name: 'Something went wrong' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Back to events' }),
    ).toHaveAttribute('href', '/')
  })
})
