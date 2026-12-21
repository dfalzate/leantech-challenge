import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RefreshErrorAlert } from '#src/app/RefreshErrorAlert.tsx'

describe('RefreshErrorAlert', () => {
  it('names what failed to refresh and the API message', () => {
    render(
      <RefreshErrorAlert
        subject="the event"
        error={{
          status: 500,
          data: { error: { code: 'INTERNAL_ERROR', message: 'Boom' } },
        }}
        onRetry={vi.fn()}
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't refresh the event: Boom",
    )
  })

  it('explains a network failure', () => {
    render(
      <RefreshErrorAlert
        subject="the events"
        error={{ status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' }}
        onRetry={vi.fn()}
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      /Couldn't refresh the events: Could not reach the server/,
    )
  })

  it('retries on request', async () => {
    const onRetry = vi.fn()
    render(
      <RefreshErrorAlert
        subject="the reservation"
        error={{ status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' }}
        onRetry={onRetry}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(onRetry).toHaveBeenCalledOnce()
  })
})
