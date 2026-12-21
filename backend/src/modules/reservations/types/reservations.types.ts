import type { RESERVATION_STATUSES } from '../constants/reservations.constants.ts'
import type { ReservationDto } from '../dtos/reservation.dto.ts'

/** A status stored in `reservations.status`. */
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number]

/** A reservation joined with its tier and event (`SALE_COLUMNS`): everything an order snapshot needs. */
export interface SaleRow {
  id: string
  status: ReservationStatus
  expires_at: Date
  unexpired: boolean
  order_id: string | null
  confirmed_at: Date | null
  order_synced_at: Date | null
  quantity: number
  unit_price_cents: number
  customer_name: string
  customer_email: string
  tier_id: string
  tier_name: string
  event_id: string
  event_name: string
  event_starts_at: Date
  event_location: string
}

/** What POST /reservations answers: the reservation, and whether an Idempotency-Key replayed it. */
export interface CreateReservationResult {
  reservation: ReservationDto
  replayed: boolean
}

export interface ReconcileResult {
  synced: number
  failed: number
}

export interface ReconcilerOptions {
  intervalMs?: number
  graceSeconds?: number
}
