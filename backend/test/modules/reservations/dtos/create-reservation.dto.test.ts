import { describe, expect, it } from 'vitest'
import { createReservationSchema } from '#src/modules/reservations/dtos/create-reservation.dto.ts'

const valid = {
  eventId: '00000000-0000-7000-8000-000000000100',
  tierId: '00000000-0000-7000-8000-000000000101',
  quantity: 2,
  customerName: 'Ada Lovelace',
  customerEmail: 'ada@example.com',
}

/** The first message per field, as the error handler reports them. */
function fieldErrors(body: unknown): Record<string, string> {
  const result = createReservationSchema.safeParse(body)
  if (result.success) return {}
  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) {
    fields[issue.path.join('.')] ??= issue.message
  }
  return fields
}

describe('createReservationSchema', () => {
  it('accepts a valid body', () => {
    expect(createReservationSchema.parse(valid)).toEqual(valid)
  })

  it('trims the customer name and email', () => {
    const parsed = createReservationSchema.parse({
      ...valid,
      customerName: '  Ada Lovelace ',
      customerEmail: ' ada@example.com ',
    })

    expect(parsed).toMatchObject({
      customerName: 'Ada Lovelace',
      customerEmail: 'ada@example.com',
    })
  })

  it('drops unknown fields', () => {
    expect(createReservationSchema.parse({ ...valid, admin: true })).toEqual(
      valid,
    )
  })

  it('reports every missing field', () => {
    expect(fieldErrors({})).toEqual({
      eventId: 'Event id must be a valid UUID',
      tierId: 'Tier id must be a valid UUID',
      quantity: 'Quantity must be a positive integer',
      customerName: 'Name is required',
      customerEmail: 'Email is required',
    })
  })

  it.each([0, -1, 1.5, '2', null])('rejects quantity %j', (quantity) => {
    expect(fieldErrors({ ...valid, quantity })).toEqual({
      quantity: 'Quantity must be a positive integer',
    })
  })

  it('rejects a blank name and an invalid email', () => {
    expect(
      fieldErrors({ ...valid, customerName: '   ', customerEmail: 'x' }),
    ).toEqual({
      customerName: 'Name is required',
      customerEmail: 'Email must be a valid email address',
    })
  })

  it('limits name and email length', () => {
    expect(
      fieldErrors({
        ...valid,
        customerName: 'a'.repeat(201),
        customerEmail: `${'a'.repeat(250)}@example.com`,
      }),
    ).toEqual({
      customerName: 'Name must be at most 200 characters',
      customerEmail: 'Email must be at most 254 characters',
    })
  })

  it.each(['Ada\u0000', 'Ada\nLovelace', 'Ada\u007f', 'Ada\u0085'])(
    'rejects a name with control characters: %j',
    (customerName) => {
      expect(fieldErrors({ ...valid, customerName })).toEqual({
        customerName: 'Name must not contain control characters',
      })
    },
  )

  it('keeps non-Latin names, emoji and inner spaces', () => {
    const customerName = 'Zoë 李小龍 Ñandú ☃'

    expect(
      createReservationSchema.parse({ ...valid, customerName }),
    ).toMatchObject({ customerName })
  })

  it('rejects an email with a NUL byte', () => {
    expect(
      fieldErrors({ ...valid, customerEmail: 'ada\u0000@example.com' }),
    ).toEqual({
      customerEmail: 'Email must be a valid email address',
    })
  })

  it('rejects malformed ids', () => {
    expect(fieldErrors({ ...valid, eventId: 'not-a-uuid', tierId: 7 })).toEqual(
      {
        eventId: 'Event id must be a valid UUID',
        tierId: 'Tier id must be a valid UUID',
      },
    )
  })
})
