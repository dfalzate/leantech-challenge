import { describe, expect, it, vi } from 'vitest'
import { OrderModel } from '#src/modules/orders/models/order.model.ts'
import { CANCELLED_MESSAGE } from '#src/modules/reservations/constants/reservations.constants.ts'
import {
  cancelReservation,
  confirmReservation,
  createReservation,
  getReservation,
  reconcilePendingOrders,
} from '#src/modules/reservations/services/reservations.service.ts'
import { dataSource } from '#src/shared/db/data-source.ts'
import {
  ConflictError,
  GoneError,
  NotFoundError,
} from '#src/shared/http/app-error.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'
import {
  blockOrderFor,
  cancel,
  confirm,
  confirmInPostgresOnly,
  createTier,
  customer,
  expire,
  FESTIVAL_ID,
  hold,
  MISSING_ID,
  stored,
  VIP_TIER_ID,
} from '../../../helpers/reservations.ts'

const input = {
  eventId: FESTIVAL_ID,
  tierId: VIP_TIER_ID,
  quantity: 2,
  customerName: customer.name,
  customerEmail: customer.email,
}

/** Awaits a promise expected to reject, and returns what it rejected with. */
function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('Expected the call to fail')
    },
    (error: unknown) => error,
  )
}

// The service's contract with the error handler: typed errors with the right status and code
describe('reservations service', () => {
  useTestDatabases()

  describe('createReservation', () => {
    it('returns a HELD reservation that expires in ten minutes', async () => {
      const before = Date.now()

      const reservation = await createReservation(input)

      expect(reservation).toMatchObject({ status: 'HELD', totalCents: 30000 })
      const holdMs = Date.parse(reservation.expiresAt) - before
      expect(holdMs).toBeGreaterThan(9 * 60_000)
      expect(holdMs).toBeLessThanOrEqual(10 * 60_000 + 5_000)
    })

    it('throws a ConflictError with availability details when tickets run out', async () => {
      const tierId = await createTier(1)

      const error = await rejection(
        createReservation({ ...input, tierId, quantity: 2 }),
      )

      expect(error).toBeInstanceOf(ConflictError)
      expect(error).toMatchObject({
        code: 'INSUFFICIENT_AVAILABILITY',
        details: { available: 1, requested: 2 },
      })
    })

    it('throws NotFoundError for an unknown event or tier', async () => {
      expect(
        await rejection(createReservation({ ...input, eventId: MISSING_ID })),
      ).toMatchObject({ status: 404, code: 'EVENT_NOT_FOUND' })
      expect(
        await rejection(createReservation({ ...input, tierId: MISSING_ID })),
      ).toMatchObject({ status: 404, code: 'TIER_NOT_FOUND' })
    })
  })

  describe('confirmReservation', () => {
    it('returns the order built from the PostgreSQL sale', async () => {
      const id = await hold()

      const order = await confirmReservation(id)

      const row = await stored(id)
      expect(order).toMatchObject({
        id: row.order_id,
        reservationId: id,
        confirmedAt: row.confirmed_at?.toISOString(),
      })
    })

    it('throws GoneError for an expired hold', async () => {
      const id = await hold()
      await expire(id)

      const error = await rejection(confirmReservation(id))

      expect(error).toBeInstanceOf(GoneError)
      expect(error).toMatchObject({ code: 'RESERVATION_EXPIRED' })
    })

    it('throws ConflictError carrying the existing order when already confirmed', async () => {
      const id = await hold()
      const order = await confirmReservation(id)

      const error = await rejection(confirmReservation(id))

      expect(error).toBeInstanceOf(ConflictError)
      expect(error).toMatchObject({
        code: 'RESERVATION_ALREADY_CONFIRMED',
        details: { order },
      })
    })

    it('throws NotFoundError for an unknown reservation', async () => {
      const error = await rejection(confirmReservation(MISSING_ID))

      expect(error).toBeInstanceOf(NotFoundError)
    })
  })

  describe('cancelReservation', () => {
    it('is idempotent for a cancelled reservation', async () => {
      const id = await hold()

      expect(await cancelReservation(id)).toEqual({
        message: CANCELLED_MESSAGE,
      })
      expect(await cancelReservation(id)).toEqual({
        message: CANCELLED_MESSAGE,
      })
    })

    it('throws ConflictError for an expired hold', async () => {
      const id = await hold()
      await expire(id)

      const error = await rejection(cancelReservation(id))

      expect(error).toBeInstanceOf(ConflictError)
      expect(error).toMatchObject({ code: 'RESERVATION_EXPIRED' })
    })
  })

  describe('getReservation', () => {
    it('derives EXPIRED from the database clock', async () => {
      const id = await hold()
      await expire(id)

      expect((await getReservation(id)).status).toBe('EXPIRED')
    })
  })

  describe('reconcilePendingOrders', () => {
    it('writes the missing order with the sale time and marks it synced', async () => {
      const id = await hold()
      await confirmInPostgresOnly(id, 60)
      const { order_id: orderId, confirmed_at: confirmedAt } = await stored(id)

      const result = await reconcilePendingOrders()

      expect(result).toEqual({ synced: 1, failed: 0 })
      const order = await OrderModel.findById(orderId).lean()
      expect(order).toMatchObject({
        reservationId: id,
        quantity: 2,
        totalCents: 30000,
        confirmedAt,
      })
      expect((await stored(id)).order_synced_at).not.toBeNull()
    })

    it('leaves alone sales a confirm may still be writing', async () => {
      const id = await hold()
      await confirmInPostgresOnly(id, 5)

      const result = await reconcilePendingOrders(30)

      expect(result).toEqual({ synced: 0, failed: 0 })
      expect((await stored(id)).order_synced_at).toBeNull()
    })

    it('ignores holds, cancellations and sales already synced', async () => {
      await hold()
      await cancel(await hold()).expect(200)
      await confirm(await hold()).expect(200)

      const result = await reconcilePendingOrders(0)

      expect(result).toEqual({ synced: 0, failed: 0 })
      expect(await OrderModel.countDocuments()).toBe(1)
    })

    it('does not write a second order when the order already exists', async () => {
      const id = await hold()
      await confirmInPostgresOnly(id, 60)
      await reconcilePendingOrders()
      await dataSource.query(
        'UPDATE reservations SET order_synced_at = NULL WHERE id = $1',
        [id],
      )

      const result = await reconcilePendingOrders()

      expect(result).toEqual({ synced: 1, failed: 0 })
      expect(await OrderModel.countDocuments({ reservationId: id })).toBe(1)
    })

    it('keeps going when one sale fails, and retries it on the next run', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const blocked = await hold()
      await confirmInPostgresOnly(blocked, 120)
      const healthy = await hold()
      await confirmInPostgresOnly(healthy, 60)
      const blocker = await blockOrderFor(blocked)

      const first = await reconcilePendingOrders()

      expect(first).toEqual({ synced: 1, failed: 1 })
      expect((await stored(blocked)).order_synced_at).toBeNull()
      expect((await stored(healthy)).order_synced_at).not.toBeNull()

      await blocker.deleteOne()
      const second = await reconcilePendingOrders()

      expect(second).toEqual({ synced: 1, failed: 0 })
      expect((await stored(blocked)).order_synced_at).not.toBeNull()
    })
  })
})
