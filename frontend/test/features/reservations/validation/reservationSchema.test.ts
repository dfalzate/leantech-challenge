import { describe, expect, it } from 'vitest'
import {
  EMAIL_MAX_LENGTH,
  makeReservationSchema,
  NAME_MAX_LENGTH,
} from '#src/features/reservations/validation/reservationSchema.ts'

const valid = {
  quantity: 2,
  customerName: 'Ana Pérez',
  customerEmail: 'ana@example.com',
}

function messages(input: unknown, available = 20) {
  const result = makeReservationSchema(available).safeParse(input)
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map((issue) => [
          issue.path.join('.'),
          issue.message,
        ]),
      )
}

describe('makeReservationSchema', () => {
  it('accepts a valid reservation and trims the text fields', () => {
    const result = makeReservationSchema(20).safeParse({
      ...valid,
      customerName: '  Ana Pérez ',
      customerEmail: ' ana@example.com ',
    })

    expect(result.success && result.data).toEqual(valid)
  })

  it('requires every field', () => {
    expect(
      messages({ quantity: Number.NaN, customerName: ' ', customerEmail: '' }),
    ).toEqual({
      quantity: 'Enter a quantity',
      customerName: 'Name is required',
      customerEmail: 'Email is required',
    })
  })

  it('rejects an invalid email format', () => {
    expect(messages({ ...valid, customerEmail: 'ana@' })).toEqual({
      customerEmail: 'Enter a valid email',
    })
  })

  it('caps the name and email at the backend limits, after trimming', () => {
    const emailOfLength = (length: number) =>
      `${'a'.repeat(length - '@example.com'.length)}@example.com`

    expect(
      messages({
        ...valid,
        customerName: ` ${'a'.repeat(NAME_MAX_LENGTH)} `,
        customerEmail: emailOfLength(EMAIL_MAX_LENGTH),
      }),
    ).toEqual({})
    expect(
      messages({
        ...valid,
        customerName: 'a'.repeat(NAME_MAX_LENGTH + 1),
        customerEmail: emailOfLength(EMAIL_MAX_LENGTH + 1),
      }),
    ).toEqual({
      customerName: 'Name must be at most 200 characters',
      customerEmail: 'Email must be at most 254 characters',
    })
  })

  it.each([['Ana\u0000Pérez'], ['Ana\nPérez'], ['Ana\tPérez']])(
    'rejects control characters in the name (%j)',
    (customerName) => {
      expect(messages({ ...valid, customerName })).toEqual({
        customerName: 'Name must not contain control characters',
      })
    },
  )

  it.each([
    [0, 'Quantity must be at least 1'],
    [-1, 'Quantity must be at least 1'],
    [1.5, 'Quantity must be a whole number'],
  ])('rejects quantity %s', (quantity, message) => {
    expect(messages({ ...valid, quantity })).toEqual({ quantity: message })
  })

  it('caps the quantity at the current availability', () => {
    expect(messages({ ...valid, quantity: 21 }, 20)).toEqual({
      quantity: 'Only 20 tickets available',
    })
    expect(messages({ ...valid, quantity: 2 }, 1)).toEqual({
      quantity: 'Only 1 ticket available',
    })
    expect(messages({ ...valid, quantity: 20 }, 20)).toEqual({})
    expect(messages({ ...valid, quantity: 1 }, 0)).toEqual({
      quantity: 'Sold out',
    })
  })
})
