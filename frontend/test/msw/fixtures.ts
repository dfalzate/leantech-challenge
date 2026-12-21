import type {
  EventDto,
  OrderDto,
  ReservationDto,
  TierDto,
} from '#src/api/types.ts'

export const API_URL = 'http://localhost/api'

/** DELETE /reservations/:id message, as the backend sends it (CANCELLED_MESSAGE). */
export const CANCELLED_MESSAGE =
  'Reservation cancelled; the held tickets are available again'

function tier(
  id: string,
  name: string,
  priceCents: number,
  capacity: number,
): TierDto {
  return { id, name, priceCents, capacity, available: capacity }
}

// Mirrors the backend seed, with readable ids.
export const events: EventDto[] = [
  {
    id: 'evt-summer',
    name: 'Summer Music Festival',
    startsAt: '2026-10-10T18:00:00.000Z',
    location: 'Central Park Amphitheater',
    description:
      'Annual outdoor music festival featuring top artists across multiple stages.',
    tiers: [
      tier('tier-summer-vip', 'VIP', 15000, 50),
      tier('tier-summer-ga', 'General Admission', 4500, 500),
      tier('tier-summer-early', 'Early Bird', 3000, 100),
    ],
  },
  {
    id: 'evt-tech',
    name: 'Tech Conference 2026',
    startsAt: '2026-11-05T09:00:00.000Z',
    location: 'Convention Center Hall A',
    description:
      'Two-day conference covering the latest in software engineering and cloud infrastructure.',
    tiers: [
      tier('tier-tech-premium', 'Premium', 20000, 30),
      tier('tier-tech-standard', 'Standard', 8000, 200),
    ],
  },
  {
    id: 'evt-comedy',
    name: 'Comedy Night',
    startsAt: '2026-10-03T20:00:00.000Z',
    location: 'Downtown Theater',
    description:
      'An evening of stand-up comedy with three headlining comedians.',
    tiers: [
      tier('tier-comedy-front', 'Front Row', 6000, 20),
      tier('tier-comedy-regular', 'Regular', 2500, 150),
    ],
  },
  {
    id: 'evt-art',
    name: 'Art Exhibition Opening',
    startsAt: '2026-10-25T17:00:00.000Z',
    location: 'City Gallery',
    description:
      'Opening night of the contemporary art exhibition with artist meet-and-greet.',
    tiers: [
      tier('tier-art-vip', 'VIP Opening', 10000, 40),
      tier('tier-art-general', 'General Entry', 1500, 300),
    ],
  },
]

const HOLD_MS = 10 * 60 * 1000

export function buildReservation(
  overrides: Partial<ReservationDto> = {},
): ReservationDto {
  return {
    id: 'res-1',
    status: 'HELD',
    event: { id: 'evt-comedy', name: 'Comedy Night' },
    tier: { id: 'tier-comedy-front', name: 'Front Row' },
    quantity: 2,
    unitPriceCents: 6000,
    totalCents: 12000,
    customer: { name: 'Ana Pérez', email: 'ana@example.com' },
    expiresAt: new Date(Date.now() + HOLD_MS).toISOString(),
    order: null,
    ...overrides,
  }
}

export function buildOrder(reservation: ReservationDto): OrderDto {
  return {
    id: 'ord-1',
    reservationId: reservation.id,
    status: 'CONFIRMED',
    event: reservation.event,
    tier: reservation.tier,
    quantity: reservation.quantity,
    unitPriceCents: reservation.unitPriceCents,
    totalCents: reservation.totalCents,
    customer: reservation.customer,
    confirmedAt: new Date().toISOString(),
  }
}
