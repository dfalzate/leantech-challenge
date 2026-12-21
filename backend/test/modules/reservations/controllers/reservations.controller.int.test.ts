import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { OrderModel } from '#src/modules/orders/models/order.model.ts'
import { CANCELLED_MESSAGE } from '#src/modules/reservations/constants/reservations.constants.ts'
import { logger } from '#src/shared/logging/logger.ts'
import { countsAgainstCapacity } from '#src/modules/reservations/services/availability.ts'
import { dataSource } from '#src/shared/db/data-source.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'
import {
  app,
  blockOrderFor,
  cancel,
  confirm,
  confirmInPostgresOnly,
  createTier,
  customer,
  expire,
  FESTIVAL_ID,
  getReservation,
  heldQuantity,
  hold,
  insertRow,
  MISSING_ID,
  OTHER_EVENT_TIER_ID,
  reserve,
  stored,
  VIP_TIER_ID,
} from '../../../helpers/reservations.ts'

// HTTP tests of the reservations controller, through the real app and databases
describe('reservations controller', () => {
  useTestDatabases()

  describe('POST /reservations', () => {
    it('creates a 10-minute hold at the tier price and returns 201', async () => {
      const res = await reserve()

      expect(res.status).toBe(201)
      expect(res.headers.location).toBe(`/reservations/${res.body.id}`)
      expect(res.body).toEqual({
        id: expect.any(String),
        status: 'HELD',
        event: { id: FESTIVAL_ID, name: 'Summer Music Festival' },
        tier: { id: VIP_TIER_ID, name: 'VIP' },
        quantity: 2,
        unitPriceCents: 15000,
        totalCents: 30000,
        customer,
        expiresAt: expect.any(String),
        order: null,
      })

      const [row]: { status: string; hold_seconds: number }[] =
        await dataSource.query(
          `SELECT status, EXTRACT(EPOCH FROM expires_at - created_at)::int AS hold_seconds
           FROM reservations WHERE id = $1`,
          [res.body.id],
        )
      expect(row).toEqual({ status: 'HELD', hold_seconds: 600 })
    })

    describe('availability', () => {
      it('returns 409 with current availability and the requested quantity', async () => {
        const tierId = await createTier(5)
        await reserve({ tierId, quantity: 3 }).expect(201)

        const res = await reserve({ tierId, quantity: 3 })

        expect(res.status).toBe(409)
        expect(res.body.error).toEqual({
          code: 'INSUFFICIENT_AVAILABILITY',
          message: 'Only 2 tickets available for Test tier 5',
          details: { available: 2, requested: 3 },
        })
        expect(await heldQuantity(tierId)).toBe(3)
      })

      it('allows taking exactly the remaining tickets', async () => {
        const tierId = await createTier(5)
        await reserve({ tierId, quantity: 3 }).expect(201)

        await reserve({ tierId, quantity: 2 }).expect(201)
      })

      it('counts confirmed sales against capacity', async () => {
        const tierId = await createTier(5)
        await insertRow(tierId, 4, 'confirmed')

        const res = await reserve({ tierId, quantity: 2 })

        expect(res.status).toBe(409)
        expect(res.body.error.details).toEqual({ available: 1, requested: 2 })
        expect(res.body.error.message).toBe(
          'Only 1 ticket available for Test tier 5',
        )
      })

      it('says so when nothing is left', async () => {
        const tierId = await createTier(5)
        await insertRow(tierId, 5, 'active-hold')

        const res = await reserve({ tierId, quantity: 1 })

        expect(res.status).toBe(409)
        expect(res.body.error.message).toBe(
          'No tickets available for Test tier 5',
        )
        expect(res.body.error.details).toEqual({ available: 0, requested: 1 })
      })

      it('does not count expired holds or cancelled reservations', async () => {
        const tierId = await createTier(5)
        await insertRow(tierId, 5, 'expired-hold')
        await insertRow(tierId, 5, 'cancelled')

        await reserve({ tierId, quantity: 5 }).expect(201)
      })
    })

    describe('concurrency', () => {
      it('never oversells when many requests race for the last tickets', async () => {
        const capacity = 5
        const tierId = await createTier(capacity)

        const responses = await Promise.all(
          Array.from({ length: 25 }, (_, i) =>
            reserve({
              tierId,
              quantity: 1,
              customerEmail: `buyer${i}@example.com`,
            }),
          ),
        )

        const statuses = responses.map((res) => res.status)
        expect(statuses.filter((status) => status === 201)).toHaveLength(
          capacity,
        )
        expect(statuses.filter((status) => status === 409)).toHaveLength(
          25 - capacity,
        )
        expect(await heldQuantity(tierId)).toBe(capacity)
      })

      it('never oversells with mixed quantities', async () => {
        const capacity = 7
        const tierId = await createTier(capacity)

        const responses = await Promise.all(
          [3, 2, 4, 1, 3, 2, 4, 1, 3, 2].map((quantity) =>
            reserve({ tierId, quantity }),
          ),
        )

        const sold = responses
          .filter((res) => res.status === 201)
          .reduce((sum, res) => sum + (res.body.quantity as number), 0)
        expect(sold).toBeLessThanOrEqual(capacity)
        expect(await heldQuantity(tierId)).toBe(sold)
        for (const res of responses) expect([201, 409]).toContain(res.status)
      })
    })

    describe('not found', () => {
      it('returns 404 EVENT_NOT_FOUND for an unknown event', async () => {
        const res = await reserve({ eventId: MISSING_ID })

        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('EVENT_NOT_FOUND')
      })

      it('returns 404 TIER_NOT_FOUND for an unknown tier', async () => {
        const res = await reserve({ tierId: MISSING_ID })

        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('TIER_NOT_FOUND')
      })

      it('returns 404 TIER_NOT_FOUND for a tier of another event', async () => {
        const res = await reserve({ tierId: OTHER_EVENT_TIER_ID })

        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('TIER_NOT_FOUND')
        expect(await heldQuantity(OTHER_EVENT_TIER_ID)).toBe(0)
      })
    })

    describe('validation', () => {
      it('returns 400 with a message for every invalid field', async () => {
        const res = await request(app).post('/reservations').send({})

        expect(res.status).toBe(400)
        expect(res.body.error.code).toBe('VALIDATION_ERROR')
        expect(res.body.error.fields).toEqual({
          eventId: 'Event id must be a valid UUID',
          tierId: 'Tier id must be a valid UUID',
          quantity: 'Quantity must be a positive integer',
          customerName: 'Name is required',
          customerEmail: 'Email is required',
        })
      })

      it('rejects a malformed event id with 400, not 404', async () => {
        const res = await reserve({ eventId: 'not-a-uuid' })

        expect(res.status).toBe(400)
        expect(res.body.error.fields).toEqual({
          eventId: 'Event id must be a valid UUID',
        })
      })

      it('rejects a NUL byte in the name with 400 instead of failing in PostgreSQL', async () => {
        const res = await reserve({ customerName: 'Ada\u0000' })

        expect(res.status).toBe(400)
        expect(res.body.error.fields).toEqual({
          customerName: 'Name must not contain control characters',
        })
        expect(await heldQuantity(VIP_TIER_ID)).toBe(0)
      })
    })
  })

  describe('POST /reservations with an Idempotency-Key', () => {
    /** How many reservations a key created. */
    async function rowsFor(key: string): Promise<number> {
      const [row] = (await dataSource.query(
        'SELECT count(*)::int AS n FROM reservations WHERE idempotency_key = $1',
        [key],
      )) as { n: number }[]
      return row?.n ?? 0
    }

    it('answers a retry with the same reservation instead of a second hold', async () => {
      const key = crypto.randomUUID()

      const first = await reserve().set('Idempotency-Key', key)
      const retry = await reserve().set('Idempotency-Key', key)

      expect(first.status).toBe(201)
      expect(first.headers['idempotent-replayed']).toBeUndefined()
      expect(retry.status).toBe(201)
      expect(retry.headers['idempotent-replayed']).toBe('true')
      expect(retry.headers.location).toBe(first.headers.location)
      expect(retry.body).toEqual(first.body)
      expect(await rowsFor(key)).toBe(1)
      expect(await heldQuantity(VIP_TIER_ID)).toBe(2)
    })

    it('replays even when the tier has sold out since', async () => {
      const tierId = await createTier(2)
      const key = crypto.randomUUID()
      const first = await reserve({ tierId, quantity: 2 }).set(
        'Idempotency-Key',
        key,
      )

      const retry = await reserve({ tierId, quantity: 2 }).set(
        'Idempotency-Key',
        key,
      )

      expect(retry.status).toBe(201)
      expect(retry.body.id).toBe(first.body.id)
    })

    it('replays the reservation as it is now', async () => {
      const key = crypto.randomUUID()
      const first = await reserve().set('Idempotency-Key', key)
      await confirm(first.body.id).expect(200)

      const retry = await reserve().set('Idempotency-Key', key)

      expect(retry.status).toBe(201)
      expect(retry.body).toMatchObject({
        id: first.body.id,
        status: 'CONFIRMED',
        order: { status: 'CONFIRMED' },
      })
    })

    it('rejects the same key with a different body, revealing nothing about the first', async () => {
      const key = crypto.randomUUID()
      await reserve().set('Idempotency-Key', key).expect(201)

      const res = await reserve({ quantity: 3 }).set('Idempotency-Key', key)

      expect(res.status).toBe(409)
      expect(res.body).toEqual({
        error: {
          code: 'IDEMPOTENCY_KEY_REUSED',
          message:
            'This Idempotency-Key was already used with a different request',
        },
      })
      expect(await rowsFor(key)).toBe(1)
    })

    it('creates one reservation when retries with the same key race', async () => {
      const key = crypto.randomUUID()

      const responses = await Promise.all(
        Array.from({ length: 8 }, () => reserve().set('Idempotency-Key', key)),
      )

      expect(responses.map((res) => res.status)).toEqual(Array(8).fill(201))
      expect(new Set(responses.map((res) => res.body.id)).size).toBe(1)
      expect(
        responses.filter(
          (res) => res.headers['idempotent-replayed'] !== 'true',
        ),
      ).toHaveLength(1)
      expect(await rowsFor(key)).toBe(1)
      expect(await heldQuantity(VIP_TIER_ID)).toBe(2)
    })

    it('lets one of two racing requests with the same key for different tiers win', async () => {
      // Different tiers take different locks, so only the unique index decides
      const [tierA, tierB] = await Promise.all([createTier(3), createTier(4)])
      const key = crypto.randomUUID()

      const responses = await Promise.all([
        reserve({ tierId: tierA, quantity: 1 }).set('Idempotency-Key', key),
        reserve({ tierId: tierB, quantity: 1 }).set('Idempotency-Key', key),
      ])

      expect(responses.map((res) => res.status).sort()).toEqual([201, 409])
      expect(await rowsFor(key)).toBe(1)
      expect((await heldQuantity(tierA)) + (await heldQuantity(tierB))).toBe(1)
    })

    it('rejects a malformed key with a field-level 400', async () => {
      const res = await reserve().set('Idempotency-Key', 'not a valid key')

      expect(res.status).toBe(400)
      expect(res.body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        fields: {
          'Idempotency-Key':
            'Idempotency-Key must be 1 to 255 printable ASCII characters without spaces',
        },
      })
      expect(await heldQuantity(VIP_TIER_ID)).toBe(0)
    })

    it('without a key, two identical requests still create two holds', async () => {
      const first = await reserve().expect(201)
      const second = await reserve().expect(201)

      expect(second.body.id).not.toBe(first.body.id)
      expect(await heldQuantity(VIP_TIER_ID)).toBe(4)
    })
  })

  describe('POST /reservations/:id/confirm', () => {
    it('confirms a hold, returns the order and writes it to MongoDB', async () => {
      const id = await hold()

      const res = await confirm(id)

      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        id: expect.any(String),
        reservationId: id,
        status: 'CONFIRMED',
        event: { id: FESTIVAL_ID, name: 'Summer Music Festival' },
        tier: { id: VIP_TIER_ID, name: 'VIP' },
        quantity: 2,
        unitPriceCents: 15000,
        totalCents: 30000,
        customer,
        confirmedAt: expect.any(String),
      })

      const row = await stored(id)
      expect(row.status).toBe('CONFIRMED')
      expect(row.order_id).toBe(res.body.id)
      expect(row.confirmed_at?.toISOString()).toBe(res.body.confirmedAt)
      expect(row.order_synced_at).not.toBeNull()

      const order = await OrderModel.findById(res.body.id).lean()
      expect(order).toMatchObject({
        reservationId: id,
        status: 'CONFIRMED',
        event: {
          id: FESTIVAL_ID,
          name: 'Summer Music Festival',
          location: 'Central Park Amphitheater',
        },
        tier: { id: VIP_TIER_ID, name: 'VIP' },
        quantity: 2,
        unitPriceCents: 15000,
        totalCents: 30000,
        customer,
        confirmedAt: row.confirmed_at,
      })
    })

    it('returns 410 for an expired hold and leaves it unconfirmed', async () => {
      const id = await hold()
      await expire(id)

      const res = await confirm(id)

      expect(res.status).toBe(410)
      expect(res.body.error.code).toBe('RESERVATION_EXPIRED')
      expect((await stored(id)).status).toBe('HELD')
      expect(await OrderModel.countDocuments()).toBe(0)
    })

    it('returns 409 with the existing order when confirmed again', async () => {
      const id = await hold()
      const first = await confirm(id).expect(200)

      const res = await confirm(id)

      expect(res.status).toBe(409)
      expect(res.body.error).toEqual({
        code: 'RESERVATION_ALREADY_CONFIRMED',
        message: 'Reservation is already confirmed',
        details: { order: first.body },
      })
      expect(await OrderModel.countDocuments()).toBe(1)
    })

    it('returns 409 RESERVATION_CANCELLED for a cancelled reservation', async () => {
      const id = await hold()
      await cancel(id).expect(200)

      const res = await confirm(id)

      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('RESERVATION_CANCELLED')
      expect(await OrderModel.countDocuments()).toBe(0)
    })

    it.each([MISSING_ID, 'not-a-uuid'])(
      'returns 404 for reservation id %s',
      async (id) => {
        const res = await confirm(id)

        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('RESERVATION_NOT_FOUND')
      },
    )

    it('creates exactly one order when confirms race', async () => {
      const id = await hold()

      const responses = await Promise.all(
        Array.from({ length: 10 }, () => confirm(id)),
      )

      const statuses = responses.map((res) => res.status)
      expect(statuses.filter((status) => status === 200)).toHaveLength(1)
      expect(statuses.filter((status) => status === 409)).toHaveLength(9)
      const orderIds = new Set(
        responses.map((res) =>
          res.status === 200 ? res.body.id : res.body.error.details.order.id,
        ),
      )
      expect(orderIds.size).toBe(1)
      expect(await OrderModel.countDocuments()).toBe(1)
    })

    describe('at the expiry boundary', () => {
      const sleep = (ms: number) =>
        new Promise((resolve) => setTimeout(resolve, ms))

      async function shortHold(tierId: string): Promise<string> {
        const id = await hold({ tierId, quantity: 1 })
        await dataSource.query(
          `UPDATE reservations SET expires_at = now() + interval '600 milliseconds' WHERE id = $1`,
          [id],
        )
        return id
      }

      async function taken(tierId: string): Promise<number> {
        const [row]: { taken: number }[] = await dataSource.query(
          `SELECT COALESCE(SUM(r.quantity), 0)::int AS taken FROM reservations r
           WHERE r.tier_id = $1 AND ${countsAgainstCapacity('r')}`,
          [tierId],
        )
        return row?.taken ?? 0
      }

      /** Opens a transaction that holds `sql`'s lock until the returned function is called. */
      async function holdLock(sql: string, id: string) {
        const runner = dataSource.createQueryRunner()
        await runner.connect()
        await runner.startTransaction()
        await runner.query(sql, [id])
        return async () => {
          await runner.commitTransaction()
          await runner.release()
        }
      }

      it('never oversells when a confirm still in flight at expiry races a new reserve', async () => {
        const tierId = await createTier(1)
        const id = await shortHold(tierId)
        // The confirm checks the hold before it expires, then waits on the row lock past expiry
        const release = await holdLock(
          'SELECT 1 FROM reservations WHERE id = $1 FOR UPDATE',
          id,
        )

        const confirming = confirm(id).then((res) => res)
        await sleep(900)
        const reserving = reserve({ tierId, quantity: 1 }).then((res) => res)
        await sleep(200)
        await release()
        const [confirmed, reserved] = await Promise.all([confirming, reserving])

        // Exactly one of them gets the only ticket
        expect([confirmed.status, reserved.status].sort()).toEqual([200, 409])
        expect(await taken(tierId)).toBe(1)
      })

      it('judges expiry when the confirm gets the tier, not when the request arrived', async () => {
        const tierId = await createTier(1)
        const id = await shortHold(tierId)
        // A reserve-like transaction holds the tier while the hold expires
        const release = await holdLock(
          'SELECT 1 FROM ticket_tiers WHERE id = $1 FOR UPDATE',
          tierId,
        )

        const confirming = confirm(id).then((res) => res)
        await sleep(900)
        await release()
        const confirmed = await confirming

        expect(confirmed.status).toBe(410)
        await reserve({ tierId, quantity: 1 }).expect(201)
        expect(await taken(tierId)).toBe(1)
      })
    })

    describe('recovery when PostgreSQL and MongoDB diverge', () => {
      it('writes the missing order on retry after a crash between the two writes', async () => {
        const id = await hold()
        await confirmInPostgresOnly(id)
        const { order_id: orderId, confirmed_at: confirmedAt } =
          await stored(id)

        const res = await confirm(id)

        expect(res.status).toBe(409)
        expect(res.body.error.details.order.id).toBe(orderId)
        const order = await OrderModel.findById(orderId).lean()
        expect(order?.reservationId).toBe(id)
        // The sale time, not the time the order was finally written
        expect(order?.confirmedAt).toEqual(confirmedAt)
        expect((await stored(id)).order_synced_at).not.toBeNull()
      })

      it('keeps the sale when the MongoDB write fails, and a retry completes it', async () => {
        const id = await hold()
        const blocker = await blockOrderFor(id)

        const failed = await confirm(id)

        expect(failed.status).toBe(500)
        const row = await stored(id)
        expect(row.status).toBe('CONFIRMED')
        expect(row.order_synced_at).toBeNull()

        await blocker.deleteOne()
        const retry = await confirm(id)

        expect(retry.status).toBe(409)
        expect(retry.body.error.details.order.id).toBe(row.order_id)
        expect(await OrderModel.findById(row.order_id)).not.toBeNull()
        expect((await stored(id)).order_synced_at).not.toBeNull()
      })

      it('still answers 409 with the order while MongoDB keeps failing', async () => {
        const logged = vi.spyOn(logger, 'error')
        const id = await hold()
        await confirmInPostgresOnly(id)
        const { order_id: orderId } = await stored(id)
        await blockOrderFor(id)

        const res = await confirm(id)

        expect(res.status).toBe(409)
        expect(res.body.error.code).toBe('RESERVATION_ALREADY_CONFIRMED')
        expect(res.body.error.details.order).toMatchObject({
          id: orderId,
          reservationId: id,
          status: 'CONFIRMED',
        })
        expect((await stored(id)).order_synced_at).toBeNull()
        expect(logged).toHaveBeenCalledWith(
          expect.objectContaining({ reservationId: id }),
          expect.stringContaining('the reconciler will retry'),
        )
      })
    })
  })

  describe('DELETE /reservations/:id', () => {
    it('cancels a hold, keeps the row and releases its tickets', async () => {
      const tierId = await createTier(3)
      const id = await hold({ tierId, quantity: 3 })
      await reserve({ tierId, quantity: 1 }).expect(409)

      const res = await cancel(id)

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ message: CANCELLED_MESSAGE })
      expect((await stored(id)).status).toBe('CANCELLED')
      await reserve({ tierId, quantity: 3 }).expect(201)
    })

    it('answers 200 again when the reservation is already cancelled', async () => {
      const id = await hold()
      await cancel(id).expect(200)

      const res = await cancel(id)

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ message: CANCELLED_MESSAGE })
    })

    it('returns 409 for a confirmed reservation and keeps the sale', async () => {
      const id = await hold()
      await confirm(id).expect(200)

      const res = await cancel(id)

      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('RESERVATION_ALREADY_CONFIRMED')
      expect((await stored(id)).status).toBe('CONFIRMED')
      expect(await OrderModel.countDocuments({ reservationId: id })).toBe(1)
    })

    it('returns 409 for an expired hold', async () => {
      const id = await hold()
      await expire(id)

      const res = await cancel(id)

      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('RESERVATION_EXPIRED')
      expect((await stored(id)).status).toBe('HELD')
    })

    it.each([MISSING_ID, 'not-a-uuid'])(
      'returns 404 for reservation id %s',
      async (id) => {
        const res = await cancel(id)

        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('RESERVATION_NOT_FOUND')
      },
    )

    it('lets exactly one of a racing confirm and cancel win, leaving a consistent state', async () => {
      for (let round = 0; round < 15; round++) {
        const id = await hold()

        const [confirmed, cancelled] = await Promise.all([
          confirm(id),
          cancel(id),
        ])
        const orders = await OrderModel.countDocuments({ reservationId: id })
        const { status } = await stored(id)

        if (confirmed.status === 200) {
          expect(cancelled.status).toBe(409)
          expect(cancelled.body.error.code).toBe(
            'RESERVATION_ALREADY_CONFIRMED',
          )
          expect(status).toBe('CONFIRMED')
          expect(orders).toBe(1)
        } else {
          expect(cancelled.status).toBe(200)
          expect(confirmed.status).toBe(409)
          expect(confirmed.body.error.code).toBe('RESERVATION_CANCELLED')
          expect(status).toBe('CANCELLED')
          expect(orders).toBe(0)
        }
      }
    })
  })

  describe('GET /reservations/:id', () => {
    it('returns an active hold exactly as POST /reservations did', async () => {
      const created = await reserve().expect(201)

      const res = await getReservation(created.body.id)

      expect(res.status).toBe(200)
      expect(res.body).toEqual(created.body)
    })

    it('reports EXPIRED for a hold past its expiry, while the row stays HELD', async () => {
      const id = await hold()
      await expire(id)

      const res = await getReservation(id)

      expect(res.status).toBe(200)
      expect(res.body.status).toBe('EXPIRED')
      expect(res.body.order).toBeNull()
      expect((await stored(id)).status).toBe('HELD')
    })

    it('reports CONFIRMED with a reference to its order', async () => {
      const id = await hold()
      const confirmed = await confirm(id).expect(200)

      const res = await getReservation(id)

      expect(res.body.status).toBe('CONFIRMED')
      expect(res.body.order).toEqual({
        id: confirmed.body.id,
        status: 'CONFIRMED',
      })
    })

    it('keeps reporting CONFIRMED after the hold time has passed', async () => {
      const id = await hold()
      await confirm(id).expect(200)
      await expire(id)

      const res = await getReservation(id)

      expect(res.body.status).toBe('CONFIRMED')
    })

    it('reports CANCELLED', async () => {
      const id = await hold()
      await cancel(id).expect(200)

      const res = await getReservation(id)

      expect(res.body.status).toBe('CANCELLED')
      expect(res.body.order).toBeNull()
    })

    it.each([MISSING_ID, 'not-a-uuid'])(
      'returns 404 for reservation id %s',
      async (id) => {
        const res = await getReservation(id)

        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('RESERVATION_NOT_FOUND')
      },
    )

    it('returns 404 for an id that is not valid percent-encoding', async () => {
      const res = await getReservation('%E0%A4%A')

      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('NOT_FOUND')
    })
  })
})
