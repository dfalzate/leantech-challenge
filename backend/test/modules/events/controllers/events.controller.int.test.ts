import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { useTestDatabases } from '../../../helpers/databases.ts'
import {
  app,
  cancel,
  confirm,
  expire,
  FESTIVAL_ID,
  hold,
  MISSING_ID,
  VIP_TIER_ID,
} from '../../../helpers/reservations.ts'

interface TierBody {
  id: string
  available: number
}

async function vipAvailable(): Promise<number> {
  const res = await request(app).get(`/events/${FESTIVAL_ID}`).expect(200)
  const vip = (res.body.tiers as TierBody[]).find(
    (tier) => tier.id === VIP_TIER_ID,
  )
  if (!vip) throw new Error('VIP tier missing')
  return vip.available
}

// HTTP tests of the events controller, through the real app and databases
describe('events controller', () => {
  useTestDatabases()

  describe('GET /events', () => {
    it('lists every event by date with its tiers at full availability', async () => {
      const res = await request(app).get('/events')

      expect(res.status).toBe(200)
      expect(res.body).toHaveLength(4)
      const dates = res.body.map(
        (event: { startsAt: string }) => event.startsAt,
      )
      expect(dates).toEqual([...dates].sort())
      const tiers = res.body.flatMap(
        (event: { tiers: unknown[] }) => event.tiers,
      )
      expect(tiers).toHaveLength(9)
      for (const tier of tiers) {
        expect(tier.available).toBe(tier.capacity)
      }
    })
  })

  describe('GET /events/:id', () => {
    it('returns the event in the same shape as the list', async () => {
      const list = await request(app).get('/events')
      const fromList = list.body.find(
        (event: { id: string }) => event.id === FESTIVAL_ID,
      )

      const res = await request(app).get(`/events/${FESTIVAL_ID}`)

      expect(res.status).toBe(200)
      expect(res.body).toEqual(fromList)
      expect(res.body).toMatchObject({
        name: 'Summer Music Festival',
        startsAt: '2026-10-10T18:00:00.000Z',
        location: 'Central Park Amphitheater',
      })
      expect(res.body.tiers[0]).toEqual({
        id: VIP_TIER_ID,
        name: 'VIP',
        priceCents: 15000,
        capacity: 50,
        available: 50,
      })
    })

    it.each([MISSING_ID, 'not-a-uuid'])(
      'returns 404 for event id %s',
      async (id) => {
        const res = await request(app).get(`/events/${id}`)

        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('EVENT_NOT_FOUND')
      },
    )

    it('returns 404 for an id that is not valid percent-encoding', async () => {
      const res = await request(app).get('/events/%E0')

      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('NOT_FOUND')
    })
  })

  describe('availability through the API', () => {
    it('decreases when a reservation is created', async () => {
      await hold()

      expect(await vipAvailable()).toBe(48)
    })

    it('subtracts confirmed sales and active holds, and nothing else', async () => {
      const sold = await hold({ quantity: 3 })
      await confirm(sold).expect(200)
      await hold({ quantity: 2 })
      const expired = await hold({ quantity: 4 })
      await expire(expired)
      const cancelled = await hold({ quantity: 1 })
      await cancel(cancelled).expect(200)

      // 50 − 3 confirmed − 2 active; the expired 4 and cancelled 1 don't count
      expect(await vipAvailable()).toBe(45)
    })

    it('stays taken when the hold is confirmed', async () => {
      const id = await hold()
      await confirm(id).expect(200)

      expect(await vipAvailable()).toBe(48)
    })

    it('comes back when the hold is cancelled', async () => {
      const id = await hold()
      await cancel(id).expect(200)

      expect(await vipAvailable()).toBe(50)
    })

    it('comes back when the hold expires, with nothing writing to the row', async () => {
      const id = await hold()
      await expire(id)

      expect(await vipAvailable()).toBe(50)
    })
  })
})
