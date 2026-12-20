import type { ReservationStatus } from '../entities/reservation.entity.ts'

/** Stored statuses plus EXPIRED, which is derived from `expires_at` and never stored. */
export type ReservationApiStatus = ReservationStatus | 'EXPIRED'

/** POST /reservations (201) and GET /reservations/:id (200). Mirrors `ReservationDto` in frontend/src/api/types.ts. */
export interface ReservationDto {
  id: string
  status: ReservationApiStatus
  event: { id: string; name: string }
  tier: { id: string; name: string }
  quantity: number
  unitPriceCents: number
  totalCents: number
  customer: { name: string; email: string }
  expiresAt: string
  order: { id: string; status: 'CONFIRMED' } | null
}
