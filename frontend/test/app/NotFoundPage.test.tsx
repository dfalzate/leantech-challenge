import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { NotFoundPage } from '#src/app/NotFoundPage.tsx'
import { renderWithProviders } from '../utils/render.tsx'

describe('NotFoundPage', () => {
  it('explains the page does not exist and links back to the events', async () => {
    renderWithProviders(<NotFoundPage />, { path: '/missing' })

    expect(
      screen.getByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: 'Back to events' }))

    expect(screen.getByTestId('current-location')).toHaveTextContent(/^\/$/)
  })
})
