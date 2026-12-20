/** Response of POST /reservations/:id/confirm (200). Mirrors `OrderDto` in frontend/src/api/types.ts. */
export interface OrderDto {
  id: string
  reservationId: string
  status: 'CONFIRMED'
  event: { id: string; name: string }
  tier: { id: string; name: string }
  quantity: number
  unitPriceCents: number
  totalCents: number
  customer: { name: string; email: string }
  confirmedAt: string
}
