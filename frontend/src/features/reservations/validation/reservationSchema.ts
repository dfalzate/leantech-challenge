import * as z from 'zod'

export const NAME_MAX_LENGTH = 200
export const EMAIL_MAX_LENGTH = 254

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
        available === 0
          ? 'Sold out'
          : available === 1
            ? 'Only 1 ticket available'
            : `Only ${available} tickets available`,
      ),
    // Lengths and the control-character rule mirror the backend DTO
    // (backend/src/modules/reservations/dtos/create-reservation.dto.ts).
    customerName: z
      .string()
      .trim()
      .min(1, 'Name is required')
      .max(
        NAME_MAX_LENGTH,
        `Name must be at most ${NAME_MAX_LENGTH} characters`,
      )
      .regex(/^\P{Cc}*$/u, 'Name must not contain control characters'),
    customerEmail: z
      .string()
      .trim()
      .min(1, 'Email is required')
      .max(
        EMAIL_MAX_LENGTH,
        `Email must be at most ${EMAIL_MAX_LENGTH} characters`,
      )
      .pipe(z.email('Enter a valid email')),
  })
}

export type ReservationFormValues = z.infer<
  ReturnType<typeof makeReservationSchema>
>
