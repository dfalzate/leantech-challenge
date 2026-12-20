import { EventEntity } from '../modules/events/entities/event.entity.ts'
import { TicketTierEntity } from '../modules/events/entities/ticket-tier.entity.ts'
import { dataSource } from '../shared/db/data-source.ts'
import { seedEvents } from './seed-data.ts'

export interface SeedResult {
  eventsInserted: number
  tiersInserted: number
}

/**
 * Inserts the assessment data in one transaction. Rows that already exist are skipped
 * (ON CONFLICT DO NOTHING), so running it again, or twice at once, changes nothing.
 */
export async function seedDatabase(): Promise<SeedResult> {
  return dataSource.transaction(async (manager) => {
    const events = await manager
      .createQueryBuilder()
      .insert()
      .into(EventEntity)
      .values(
        seedEvents.map((event) => ({
          id: event.id,
          name: event.name,
          startsAt: event.startsAt,
          location: event.location,
          description: event.description,
        })),
      )
      .orIgnore()
      .returning(['id'])
      .execute()

    const tiers = await manager
      .createQueryBuilder()
      .insert()
      .into(TicketTierEntity)
      .values(
        seedEvents.flatMap((event) =>
          event.tiers.map((tier) => ({ ...tier, eventId: event.id })),
        ),
      )
      .orIgnore()
      .returning(['id'])
      .execute()

    // With ON CONFLICT DO NOTHING, RETURNING yields only the rows actually inserted
    return {
      eventsInserted: rowCount(events.raw),
      tiersInserted: rowCount(tiers.raw),
    }
  })
}

function rowCount(raw: unknown): number {
  return Array.isArray(raw) ? raw.length : 0
}

// Runs only when executed directly (`npm run seed`), never when imported by tests
if (import.meta.main) {
  await dataSource.initialize()
  try {
    const result = await seedDatabase()
    console.log(
      `Seed complete: ${result.eventsInserted} events and ${result.tiersInserted} tiers inserted`,
    )
  } finally {
    await dataSource.destroy()
  }
}
