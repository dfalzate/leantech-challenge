/** Immutable purchase record. PostgreSQL stays the source of truth for availability. */
export interface Order {
  /** Same value as reservations.order_id, generated in PostgreSQL. */
  _id: string
  reservationId: string
  status: 'CONFIRMED'
  event: { id: string; name: string; startsAt: Date; location: string }
  tier: { id: string; name: string }
  quantity: number
  unitPriceCents: number
  totalCents: number
  customer: { name: string; email: string }
  confirmedAt: Date
  createdAt: Date
}
