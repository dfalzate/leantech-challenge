import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EventEntity } from '#src/modules/events/entities/event.entity.ts'
import { TicketTierEntity } from '#src/modules/events/entities/ticket-tier.entity.ts'
import { seedDatabase } from '#src/seed/seed.ts'
import { dataSource } from '#src/shared/db/data-source.ts'
import { truncateAll } from '../helpers/postgres.ts'

async function countRows() {
  return {
    events: await dataSource.getRepository(EventEntity).count(),
    tiers: await dataSource.getRepository(TicketTierEntity).count(),
  }
}

describe('seedDatabase', () => {
  beforeAll(async () => {
    await dataSource.initialize()
  })

  afterAll(async () => {
    await dataSource.destroy()
  })

  beforeEach(async () => {
    await truncateAll()
  })

  it('inserts the four events and nine tiers', async () => {
    const result = await seedDatabase()

    expect(result).toEqual({ eventsInserted: 4, tiersInserted: 9 })
    expect(await countRows()).toEqual({ events: 4, tiers: 9 })
  })

  it('stores the assessment values, with prices in cents and dates in UTC', async () => {
    await seedDatabase()

    const vip = await dataSource.getRepository(TicketTierEntity).findOneOrFail({
      where: { id: '00000000-0000-7000-8000-000000000101' },
      relations: { event: true },
    })
    expect(vip).toMatchObject({ name: 'VIP', priceCents: 15000, capacity: 50 })
    expect(vip.event?.name).toBe('Summer Music Festival')
    expect(vip.event?.startsAt.toISOString()).toBe('2026-10-10T18:00:00.000Z')
  })

  it('changes nothing when run again', async () => {
    await seedDatabase()

    const second = await seedDatabase()

    expect(second).toEqual({ eventsInserted: 0, tiersInserted: 0 })
    expect(await countRows()).toEqual({ events: 4, tiers: 9 })
  })

  it('stays consistent when two seeds run at the same time', async () => {
    const results = await Promise.all([seedDatabase(), seedDatabase()])

    const inserted = results.reduce(
      (sum, result) => ({
        events: sum.events + result.eventsInserted,
        tiers: sum.tiers + result.tiersInserted,
      }),
      { events: 0, tiers: 0 },
    )
    expect(inserted).toEqual({ events: 4, tiers: 9 })
    expect(await countRows()).toEqual({ events: 4, tiers: 9 })
  })
})
