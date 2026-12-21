import type { Order } from '#src/modules/orders/types/orders.types.ts'

/** A valid order document for the seeded festival VIP tier. */
export function buildOrder(
  overrides: Partial<Order> = {},
): Omit<Order, 'createdAt'> {
  return {
    _id: '00000000-0000-7000-8000-00000000a001',
    reservationId: '00000000-0000-7000-8000-00000000b001',
    status: 'CONFIRMED',
    event: {
      id: '00000000-0000-7000-8000-000000000100',
      name: 'Summer Music Festival',
      startsAt: new Date('2026-10-10T18:00:00Z'),
      location: 'Central Park Amphitheater',
    },
    tier: { id: '00000000-0000-7000-8000-000000000101', name: 'VIP' },
    quantity: 2,
    unitPriceCents: 15000,
    totalCents: 30000,
    customer: { name: 'Ada Lovelace', email: 'ada@example.com' },
    confirmedAt: new Date('2026-12-19T12:00:00Z'),
    ...overrides,
  }
}
