import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { TierDto } from '#src/api/types.ts'
import { ReserveDialog } from '#src/features/reservations/components/ReserveDialog.tsx'
import { API_URL, buildReservation } from '../../../msw/fixtures.ts'
import { apiError } from '../../../msw/handlers.ts'
import { server } from '../../../msw/server.ts'
import { renderWithProviders } from '../../../utils/render.tsx'

const frontRow: TierDto = {
  id: 'tier-comedy-front',
  name: 'Front Row',
  priceCents: 6000,
  capacity: 20,
  available: 20,
}

function renderDialog(tier: TierDto = frontRow) {
  const onClose = vi.fn()
  const user = userEvent.setup()
  renderWithProviders(
    <ReserveDialog eventId="evt-comedy" tier={tier} onClose={onClose} />,
    { path: '/events/:id', route: '/events/evt-comedy' },
  )
  const dialog = screen.getByRole('dialog', { name: `Reserve ${tier.name}` })
  return { dialog, onClose, user }
}

async function fillForm(
  user: ReturnType<typeof userEvent.setup>,
  { quantity = '2', name = 'Ana Pérez', email = 'ana@example.com' } = {},
) {
  const quantityField = screen.getByRole('spinbutton', { name: 'Quantity' })
  await user.clear(quantityField)
  if (quantity) await user.type(quantityField, quantity)
  if (name) await user.type(screen.getByRole('textbox', { name: 'Name' }), name)
  if (email)
    await user.type(screen.getByRole('textbox', { name: 'Email' }), email)
}

const submit = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Reserve' }))

describe('ReserveDialog', () => {
  it('shows the tier price, availability and a live total', async () => {
    const { dialog, user } = renderDialog()

    expect(dialog).toHaveTextContent('$60.00 per ticket · 20 available')
    await fillForm(user, { quantity: '3', name: '', email: '' })
    expect(dialog).toHaveTextContent('Total: $180.00')
  })

  it('marks every field as required', () => {
    renderDialog()

    expect(screen.getByRole('spinbutton', { name: 'Quantity' })).toBeRequired()
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeRequired()
    expect(screen.getByRole('textbox', { name: 'Email' })).toBeRequired()
  })

  it('shows a sold-out tier and disables Reserve', () => {
    const { dialog } = renderDialog({ ...frontRow, available: 0 })

    expect(dialog).toHaveTextContent('$60.00 per ticket · Sold out')
    expect(dialog).toHaveTextContent('This tier just sold out.')
    expect(screen.getByRole('button', { name: 'Reserve' })).toBeDisabled()
  })

  it('validates required fields and the email format before sending', async () => {
    const { user } = renderDialog()

    await user.clear(screen.getByRole('spinbutton', { name: 'Quantity' }))
    await submit(user)

    expect(await screen.findByText('Enter a quantity')).toBeInTheDocument()
    expect(screen.getByText('Name is required')).toBeInTheDocument()
    expect(screen.getByText('Email is required')).toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'ana@')
    await submit(user)

    expect(await screen.findByText('Enter a valid email')).toBeInTheDocument()
    expect(screen.queryByTestId('current-location')).not.toBeInTheDocument()
  })

  it('rejects a quantity above the current availability', async () => {
    const { user } = renderDialog({ ...frontRow, available: 3 })

    await fillForm(user, { quantity: '4' })
    await submit(user)

    expect(
      await screen.findByText('Only 3 tickets available'),
    ).toBeInTheDocument()
  })

  it('sends the reservation and navigates to its page', async () => {
    let body: unknown
    server.use(
      http.post(`${API_URL}/reservations`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(buildReservation({ id: 'res-42' }), {
          status: 201,
        })
      }),
    )
    const { user } = renderDialog()

    await fillForm(user, { name: '  Ana Pérez ' })
    await submit(user)

    expect(await screen.findByTestId('current-location')).toHaveTextContent(
      '/reservations/res-42',
    )
    expect(body).toEqual({
      eventId: 'evt-comedy',
      tierId: 'tier-comedy-front',
      quantity: 2,
      customerName: 'Ana Pérez',
      customerEmail: 'ana@example.com',
    })
  })

  describe('Idempotency-Key', () => {
    const UUID_V4 =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

    // Answers each POST with the next response and records the keys sent.
    function serveInOrder(...responses: (() => Response)[]) {
      const keys: (string | null)[] = []
      server.use(
        http.post(`${API_URL}/reservations`, ({ request }) => {
          keys.push(request.headers.get('Idempotency-Key'))
          const respond = responses[keys.length - 1]
          if (!respond) throw new Error('Unexpected extra POST /reservations')
          return respond()
        }),
      )
      return keys
    }
    const created = () =>
      HttpResponse.json(buildReservation({ id: 'res-42' }), { status: 201 })

    it.each([
      ['a network error', () => HttpResponse.error()],
      ['a 500', () => apiError(500, 'INTERNAL_ERROR', 'Internal server error')],
    ])(
      're-sends the same key after %s, so a hold already made comes back',
      async (_label, firstResponse) => {
        const keys = serveInOrder(firstResponse, created)
        const { dialog, user } = renderDialog()

        await fillForm(user)
        await submit(user)
        await within(dialog).findByRole('alert')
        await submit(user)

        expect(await screen.findByTestId('current-location')).toHaveTextContent(
          '/reservations/res-42',
        )
        expect(keys).toHaveLength(2)
        expect(keys[0]).toMatch(UUID_V4)
        expect(keys[1]).toBe(keys[0])
      },
    )

    it('uses a new key once the details change', async () => {
      const keys = serveInOrder(() => HttpResponse.error(), created)
      const { dialog, user } = renderDialog()

      await fillForm(user)
      await submit(user)
      await within(dialog).findByRole('alert')
      await user.type(screen.getByRole('textbox', { name: 'Name' }), ' Gómez')
      await submit(user)

      await screen.findByTestId('current-location')
      expect(keys[1]).toMatch(UUID_V4)
      expect(keys[1]).not.toBe(keys[0])
    })

    it('uses a new key after a definitive answer such as a 409', async () => {
      const keys = serveInOrder(
        () =>
          apiError(409, 'INSUFFICIENT_AVAILABILITY', 'Not enough tickets', {
            details: { available: 1, requested: 2 },
          }),
        created,
      )
      const { dialog, user } = renderDialog()

      await fillForm(user)
      await submit(user)
      await within(dialog).findByRole('alert')
      await submit(user)

      await screen.findByTestId('current-location')
      expect(keys[1]).not.toBe(keys[0])
    })

    it('explains a reused key and sends a new one on the next try', async () => {
      const keys = serveInOrder(
        () =>
          apiError(
            409,
            'IDEMPOTENCY_KEY_REUSED',
            'This Idempotency-Key was already used with a different request',
          ),
        created,
      )
      const { dialog, user } = renderDialog()

      await fillForm(user)
      await submit(user)

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'This reservation was already sent with other details. Press Reserve to send it again.',
      )
      await submit(user)
      await screen.findByTestId('current-location')
      expect(keys[1]).not.toBe(keys[0])
    })

    it('shows a rejected header as a general error, not under a field', async () => {
      serveInOrder(() =>
        apiError(400, 'VALIDATION_ERROR', 'Request validation failed', {
          fields: {
            'Idempotency-Key': 'Idempotency-Key must be 1-255 characters',
          },
        }),
      )
      const { dialog, user } = renderDialog()

      await fillForm(user)
      await submit(user)

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Idempotency-Key must be 1-255 characters',
      )
      for (const name of ['Name', 'Email']) {
        expect(screen.getByRole('textbox', { name })).toHaveAttribute(
          'aria-invalid',
          'false',
        )
      }
    })
  })

  it('explains a 409 with the current availability and the requested quantity', async () => {
    server.use(
      http.post(`${API_URL}/reservations`, () =>
        apiError(409, 'INSUFFICIENT_AVAILABILITY', 'Not enough tickets', {
          details: { available: 1, requested: 2 },
        }),
      ),
    )
    const { dialog, user } = renderDialog()

    await fillForm(user)
    await submit(user)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Not enough tickets: only 1 left, you asked for 2.',
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows server validation messages next to their fields', async () => {
    server.use(
      http.post(`${API_URL}/reservations`, () =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid request body', {
          fields: { customerEmail: 'Email domain is not accepted' },
        }),
      ),
    )
    const { user } = renderDialog()

    await fillForm(user)
    await submit(user)

    expect(
      await screen.findByText('Email domain is not accepted'),
    ).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('shows other API errors as a message', async () => {
    server.use(
      http.post(`${API_URL}/reservations`, () =>
        apiError(404, 'TIER_NOT_FOUND', 'Ticket tier not found'),
      ),
    )
    const { dialog, user } = renderDialog()

    await fillForm(user)
    await submit(user)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Ticket tier not found',
    )
  })

  it('closes on Cancel', async () => {
    const { onClose, user } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalledOnce()
  })
})
