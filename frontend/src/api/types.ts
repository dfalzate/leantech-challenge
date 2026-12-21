// API contract shared by the RTK Query endpoints, MSW handlers and tests.
// Money is in integer cents; dates are ISO 8601 strings in UTC.

export type ReservationStatus = 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED'

export interface EntityRef {
  id: string
  name: string
}

export interface Customer {
  name: string
  email: string
}

export interface TierDto {
  id: string
  name: string
  priceCents: number
  capacity: number
  available: number
}

export interface EventDto {
  id: string
  name: string
  startsAt: string
  location: string
  description: string
  tiers: TierDto[]
}

export interface OrderSummary {
  id: string
  status: 'CONFIRMED'
}

/** POST /reservations (201) and GET /reservations/:id (200). */
export interface ReservationDto {
  id: string
  status: ReservationStatus
  event: EntityRef
  tier: EntityRef
  quantity: number
  unitPriceCents: number
  totalCents: number
  customer: Customer
  expiresAt: string
  order: OrderSummary | null
}

/** POST /reservations/:id/confirm (200). */
export interface OrderDto {
  id: string
  reservationId: string
  status: 'CONFIRMED'
  event: EntityRef
  tier: EntityRef
  quantity: number
  unitPriceCents: number
  totalCents: number
  customer: Customer
  confirmedAt: string
}

/** POST /reservations body. Flat so it maps 1:1 to form fields and to `fields` in a 400. */
export interface CreateReservationRequest {
  eventId: string
  tierId: string
  quantity: number
  customerName: string
  customerEmail: string
}

/** DELETE /reservations/:id (200). */
export interface CancelReservationResponse {
  message: string
}

/** Mirrors `ErrorCode` in backend/src/shared/http/app-error.ts. */
export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_REQUEST_BODY'
  | 'NOT_FOUND'
  | 'EVENT_NOT_FOUND'
  | 'TIER_NOT_FOUND'
  | 'RESERVATION_NOT_FOUND'
  | 'INSUFFICIENT_AVAILABILITY'
  | 'RESERVATION_ALREADY_CONFIRMED'
  | 'RESERVATION_CANCELLED'
  | 'RESERVATION_EXPIRED'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'INTERNAL_ERROR'

/** `details` of a 409 INSUFFICIENT_AVAILABILITY. */
export interface AvailabilityDetails {
  available: number
  requested: number
}

/** `details` of a 409 RESERVATION_ALREADY_CONFIRMED: the existing order, for a retried confirm. */
export interface AlreadyConfirmedDetails {
  order: OrderDto
}

export type ApiErrorDetails = AvailabilityDetails | AlreadyConfirmedDetails

export interface ApiError {
  error: {
    code: ApiErrorCode
    message: string
    /** Present on VALIDATION_ERROR: one message per invalid field. */
    fields?: Record<string, string>
    /**
     * Present on INSUFFICIENT_AVAILABILITY, and on RESERVATION_ALREADY_CONFIRMED
     * from confirm (the existing order). A cancel's 409 carries none.
     */
    details?: ApiErrorDetails
  }
}
