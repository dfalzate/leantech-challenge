import * as z from 'zod'

/**
 * Client-side checks for the reserve form. They give fast feedback only:
 * the backend re-validates everything and has the final say (400 / 409).
 * Built per tier so the quantity cap follows the latest known availability.
 */
export function makeReservationSchema(available: number) {
  return z.object({
    quantity: z
      .number({ error: 'Enter a quantity' })
      .int('Quantity must be a whole number')
      .positive('Quantity must be at least 1')
      .max(
        available,
        available === 1
          ? 'Only 1 ticket available'
          : `Only ${available} tickets available`,
      ),
    customerName: z.string().trim().min(1, 'Name is required'),
    customerEmail: z
      .string()
      .trim()
      .min(1, 'Email is required')
      .pipe(z.email('Enter a valid email')),
  })
}

export type ReservationFormValues = z.infer<
  ReturnType<typeof makeReservationSchema>
>
