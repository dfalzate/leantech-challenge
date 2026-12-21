import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CancelReservationDialog } from '#src/features/reservations/components/CancelReservationDialog.tsx'
import { buildReservation } from '../../../msw/fixtures.ts'

function renderDialog(reservation = buildReservation()) {
  const onKeep = vi.fn()
  const onCancel = vi.fn()
  render(
    <CancelReservationDialog
      open
      reservation={reservation}
      onKeep={onKeep}
      onCancel={onCancel}
    />,
  )
  return { onKeep, onCancel }
}

describe('CancelReservationDialog', () => {
  it('says which tickets will be released', () => {
    renderDialog()

    expect(
      screen.getByRole('dialog', { name: 'Cancel this reservation?' }),
    ).toHaveAccessibleDescription(
      "Your 2 Front Row tickets for Comedy Night will be released. This can't be undone.",
    )
  })

  it('uses the singular for one ticket', () => {
    renderDialog(buildReservation({ quantity: 1 }))

    expect(screen.getByText(/Your 1 Front Row ticket for/)).toBeInTheDocument()
  })

  it('focuses "Keep reservation" so Enter does not cancel by accident', () => {
    renderDialog()

    expect(
      screen.getByRole('button', { name: 'Keep reservation' }),
    ).toHaveFocus()
  })

  it('reports the choice', async () => {
    const { onKeep, onCancel } = renderDialog()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Keep reservation' }))
    await user.click(screen.getByRole('button', { name: 'Cancel reservation' }))

    expect(onKeep).toHaveBeenCalledOnce()
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('keeps the reservation on Escape', async () => {
    const { onKeep, onCancel } = renderDialog()
    const user = userEvent.setup()

    await user.keyboard('{Escape}')

    expect(onKeep).toHaveBeenCalledOnce()
    expect(onCancel).not.toHaveBeenCalled()
  })
})
