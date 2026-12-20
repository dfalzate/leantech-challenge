export interface SeedTier {
  id: string
  name: string
  priceCents: number
  capacity: number
}

export interface SeedEvent {
  id: string
  name: string
  startsAt: Date
  location: string
  description: string
  tiers: readonly SeedTier[]
}

/**
 * Data required by the assessment. Ids are fixed (valid UUIDv7 layout) so the seed is idempotent
 * through ON CONFLICT DO NOTHING, and so tests and local tools can reference known rows.
 */
export const seedEvents: readonly SeedEvent[] = [
  {
    id: '00000000-0000-7000-8000-000000000100',
    name: 'Summer Music Festival',
    startsAt: new Date('2026-10-10T18:00:00Z'),
    location: 'Central Park Amphitheater',
    description:
      'Annual outdoor music festival featuring top artists across multiple stages.',
    tiers: [
      {
        id: '00000000-0000-7000-8000-000000000101',
        name: 'VIP',
        priceCents: 15000,
        capacity: 50,
      },
      {
        id: '00000000-0000-7000-8000-000000000102',
        name: 'General Admission',
        priceCents: 4500,
        capacity: 500,
      },
      {
        id: '00000000-0000-7000-8000-000000000103',
        name: 'Early Bird',
        priceCents: 3000,
        capacity: 100,
      },
    ],
  },
  {
    id: '00000000-0000-7000-8000-000000000200',
    name: 'Tech Conference 2026',
    startsAt: new Date('2026-11-05T09:00:00Z'),
    location: 'Convention Center Hall A',
    description:
      'Two-day conference covering the latest in software engineering and cloud infrastructure.',
    tiers: [
      {
        id: '00000000-0000-7000-8000-000000000201',
        name: 'Premium',
        priceCents: 20000,
        capacity: 30,
      },
      {
        id: '00000000-0000-7000-8000-000000000202',
        name: 'Standard',
        priceCents: 8000,
        capacity: 200,
      },
    ],
  },
  {
    id: '00000000-0000-7000-8000-000000000300',
    name: 'Comedy Night',
    startsAt: new Date('2026-10-03T20:00:00Z'),
    location: 'Downtown Theater',
    description:
      'An evening of stand-up comedy with three headlining comedians.',
    tiers: [
      {
        id: '00000000-0000-7000-8000-000000000301',
        name: 'Front Row',
        priceCents: 6000,
        capacity: 20,
      },
      {
        id: '00000000-0000-7000-8000-000000000302',
        name: 'Regular',
        priceCents: 2500,
        capacity: 150,
      },
    ],
  },
  {
    id: '00000000-0000-7000-8000-000000000400',
    name: 'Art Exhibition Opening',
    startsAt: new Date('2026-10-25T17:00:00Z'),
    location: 'City Gallery',
    description:
      'Opening night of the contemporary art exhibition with artist meet-and-greet.',
    tiers: [
      {
        id: '00000000-0000-7000-8000-000000000401',
        name: 'VIP Opening',
        priceCents: 10000,
        capacity: 40,
      },
      {
        id: '00000000-0000-7000-8000-000000000402',
        name: 'General Entry',
        priceCents: 1500,
        capacity: 300,
      },
    ],
  },
]
