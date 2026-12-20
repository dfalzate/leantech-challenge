import { z } from 'zod'

/** POST /reservations body. Field names match the frontend form, so 400 `fields` map 1:1. */
export const createReservationSchema = z.object({
  eventId: z.uuid({ error: 'Event id must be a valid UUID' }),
  tierId: z.uuid({ error: 'Tier id must be a valid UUID' }),
  quantity: z
    .number({ error: 'Quantity must be a positive integer' })
    .int({ error: 'Quantity must be a positive integer' })
    .positive({ error: 'Quantity must be a positive integer' }),
  customerName: z
    .string({ error: 'Name is required' })
    .trim()
    .min(1, { error: 'Name is required' })
    .max(200, { error: 'Name must be at most 200 characters' })
    // Control characters (NUL above all: PostgreSQL text rejects 0x00) would otherwise reach the
    // database and come back as a 500.
    .regex(/^\P{Cc}*$/u, { error: 'Name must not contain control characters' }),
  customerEmail: z
    .string({ error: 'Email is required' })
    .trim()
    .min(1, { error: 'Email is required' })
    .max(254, { error: 'Email must be at most 254 characters' })
    .pipe(z.email({ error: 'Email must be a valid email address' })),
})

export type CreateReservationInput = z.infer<typeof createReservationSchema>
