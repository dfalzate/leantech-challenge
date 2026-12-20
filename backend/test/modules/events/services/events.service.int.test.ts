import { describe, expect, it, vi } from 'vitest'
import { EventEntity } from '#src/modules/events/entities/event.entity.ts'
import {
  getEvent,
  listEvents,
} from '#src/modules/events/services/events.service.ts'
import { dataSource } from '#src/shared/db/data-source.ts'
import { NotFoundError } from '#src/shared/http/app-error.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'
import {
  createTier,
  FESTIVAL_ID,
  insertRow,
  MISSING_ID,
} from '../../../helpers/reservations.ts'

describe('events service', () => {
  useTestDatabases()

  describe('listEvents', () => {
    it('computes every tier in a single query, however many events there are', async () => {
      const query = vi.spyOn(dataSource, 'query')

      const events = await listEvents()

      expect(events.flatMap((event) => event.tiers)).toHaveLength(9)
      expect(query).toHaveBeenCalledTimes(1)
    })

    it('returns an event without tiers with an empty list', async () => {
      const repository = dataSource.getRepository(EventEntity)
      const { id } = await repository.save(
        repository.create({
          name: 'No tiers yet',
          startsAt: new Date('2027-01-01T20:00:00Z'),
          location: 'TBD',
          description: 'Tiers not announced',
        }),
      )

      const events = await listEvents()

      expect(events.find((event) => event.id === id)?.tiers).toEqual([])
    })

    it('orders tiers from the most expensive', async () => {
      const [first] = await listEvents()

      const prices = first?.tiers.map((tier) => tier.priceCents) ?? []
      expect(prices).toEqual([...prices].sort((a, b) => b - a))
    })
  })

  describe('getEvent', () => {
    it('counts confirmed and active rows only', async () => {
      const tierId = await createTier(20)
      await insertRow(tierId, 3, 'confirmed')
      await insertRow(tierId, 4, 'active-hold')
      await insertRow(tierId, 5, 'expired-hold')
      await insertRow(tierId, 6, 'cancelled')

      const event = await getEvent(FESTIVAL_ID)

      const tier = event.tiers.find((item) => item.id === tierId)
      expect(tier).toMatchObject({ capacity: 20, available: 13 })
    })

    it('throws EVENT_NOT_FOUND for an unknown id', async () => {
      const error = await getEvent(MISSING_ID).catch(
        (caught: unknown) => caught,
      )

      expect(error).toBeInstanceOf(NotFoundError)
      expect(error).toMatchObject({ status: 404, code: 'EVENT_NOT_FOUND' })
    })
  })
})
