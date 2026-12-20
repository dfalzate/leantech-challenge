import { dataSource } from '../../../shared/db/data-source.ts'
import { NotFoundError } from '../../../shared/http/app-error.ts'
import { countsAgainstCapacity } from '../../reservations/services/availability.ts'
import type { EventDto } from '../dtos/event.dto.ts'

interface EventColumns {
  event_id: string
  event_name: string
  starts_at: Date
  location: string
  description: string
}

/** One row per tier; an event without tiers comes back as one row with every tier column NULL. */
type EventTierRow = EventColumns &
  (
    | {
        tier_id: string
        tier_name: string
        price_cents: number
        capacity: number
        available: number
      }
    | {
        tier_id: null
        tier_name: null
        price_cents: null
        capacity: null
        available: null
      }
  )

/**
 * Events with their tiers and availability in one query: tickets taken are summed per tier in a
 * single grouped subquery, so the cost doesn't grow with the number of events or tiers (no N+1).
 * Availability = capacity − confirmed − active holds, with the same rule the reserve check uses.
 */
function eventsQuery(whereEvent: string): string {
  return `
    SELECT e.id AS event_id, e.name AS event_name, e.starts_at, e.location, e.description,
           t.id AS tier_id, t.name AS tier_name, t.price_cents, t.capacity,
           GREATEST(t.capacity - COALESCE(taken.quantity, 0), 0)::int AS available
    FROM events e
    LEFT JOIN ticket_tiers t ON t.event_id = e.id
    LEFT JOIN (
      SELECT r.tier_id, SUM(r.quantity) AS quantity
      FROM reservations r
      WHERE ${countsAgainstCapacity('r')}
      GROUP BY r.tier_id
    ) taken ON taken.tier_id = t.id
    ${whereEvent}
    ORDER BY e.starts_at, e.id, t.price_cents DESC, t.name`
}

export async function listEvents(): Promise<EventDto[]> {
  const rows: EventTierRow[] = await dataSource.query(eventsQuery(''))
  return toEventDtos(rows)
}

export async function getEvent(id: string): Promise<EventDto> {
  const rows: EventTierRow[] = await dataSource.query(
    eventsQuery('WHERE e.id = $1'),
    [id],
  )
  const [event] = toEventDtos(rows)
  if (!event) throw new NotFoundError('EVENT_NOT_FOUND', 'Event not found')
  return event
}

/** Folds the joined rows (one per tier, ordered by event) into events with nested tiers. */
function toEventDtos(rows: EventTierRow[]): EventDto[] {
  const events = new Map<string, EventDto>()
  for (const row of rows) {
    let event = events.get(row.event_id)
    if (!event) {
      event = {
        id: row.event_id,
        name: row.event_name,
        startsAt: row.starts_at.toISOString(),
        location: row.location,
        description: row.description,
        tiers: [],
      }
      events.set(row.event_id, event)
    }
    if (row.tier_id !== null) {
      event.tiers.push({
        id: row.tier_id,
        name: row.tier_name,
        priceCents: row.price_cents,
        capacity: row.capacity,
        available: row.available,
      })
    }
  }
  return [...events.values()]
}
