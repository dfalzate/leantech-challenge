import { EventEntity } from '../../events/entities/event.entity.ts'
import { TicketTierEntity } from '../../events/entities/ticket-tier.entity.ts'
import type { OrderDto } from '../../orders/dtos/order.dto.ts'
import { saveOrder } from '../../orders/services/orders.service.ts'
import { dataSource } from '../../../shared/db/data-source.ts'
import {
  ConflictError,
  GoneError,
  NotFoundError,
} from '../../../shared/http/app-error.ts'
import type { CreateReservationInput } from '../dtos/create-reservation.dto.ts'
import type { ReservationDto } from '../dtos/reservation.dto.ts'
import { ReservationEntity } from '../entities/reservation.entity.ts'
import { countsAgainstCapacity } from './availability.ts'

export const HOLD_MINUTES = 10

/**
 * Creates a 10-minute hold. The availability check and the insert run in one transaction that
 * holds a row lock on the tier, so concurrent reservations for the same tier run one at a time
 * and none of them can sell tickets another has just taken.
 *
 * This relies on READ COMMITTED (PostgreSQL's default): each statement takes a fresh snapshot, so
 * the sum, read after the lock is granted, sees the holds committed by whoever held the lock
 * before. Under REPEATABLE READ the snapshot would predate the wait and the check could oversell.
 *
 * Times use `statement_timestamp()`, not `now()`: `now()` is fixed when the transaction starts,
 * before any wait for the lock, so it would count holds that expired during the wait and start the
 * new hold's 10 minutes early.
 */
export async function createReservation(
  input: CreateReservationInput,
): Promise<ReservationDto> {
  return dataSource.transaction(async (manager) => {
    const event = await manager.findOneBy(EventEntity, { id: input.eventId })
    if (!event) {
      throw new NotFoundError('EVENT_NOT_FOUND', 'Event not found')
    }

    const tier = await manager.findOne(TicketTierEntity, {
      where: { id: input.tierId, eventId: input.eventId },
      lock: { mode: 'pessimistic_write' },
    })
    if (!tier) {
      throw new NotFoundError(
        'TIER_NOT_FOUND',
        'Ticket tier not found for this event',
      )
    }

    const counted: { taken: number } | undefined = await manager
      .createQueryBuilder(ReservationEntity, 'r')
      .select('COALESCE(SUM(r.quantity), 0)::int', 'taken')
      .where('r.tier_id = :tierId', { tierId: tier.id })
      .andWhere(countsAgainstCapacity('r', 'statement_timestamp()'))
      .getRawOne()
    const available = tier.capacity - (counted?.taken ?? 0)

    if (input.quantity > available) {
      throw new ConflictError(
        'INSUFFICIENT_AVAILABILITY',
        available === 0
          ? `No tickets available for ${tier.name}`
          : `Only ${available} ${available === 1 ? 'ticket' : 'tickets'} available for ${tier.name}`,
        { available, requested: input.quantity },
      )
    }

    const inserted = await manager
      .createQueryBuilder()
      .insert()
      .into(ReservationEntity)
      .values({
        tierId: tier.id,
        quantity: input.quantity,
        // Price snapshot: confirming later charges this, even if the tier price changes
        unitPriceCents: tier.priceCents,
        customerName: input.customerName,
        customerEmail: input.customerEmail,
        status: 'HELD',
        expiresAt: () =>
          `statement_timestamp() + make_interval(mins => ${HOLD_MINUTES})`,
      })
      // String form: TypeORM 1.1 ignores an array here and returns only its generated columns
      .returning('id, expires_at')
      .execute()
    const row = inserted.raw[0] as { id: string; expires_at: Date }

    return {
      id: row.id,
      status: 'HELD',
      event: { id: event.id, name: event.name },
      tier: { id: tier.id, name: tier.name },
      quantity: input.quantity,
      unitPriceCents: tier.priceCents,
      totalCents: tier.priceCents * input.quantity,
      customer: { name: input.customerName, email: input.customerEmail },
      expiresAt: row.expires_at.toISOString(),
      order: null,
    }
  })
}

/** A reservation joined with its tier and event: everything an order snapshot needs. */
interface SaleRow {
  id: string
  status: 'HELD' | 'CONFIRMED' | 'CANCELLED'
  expires_at: Date
  unexpired: boolean
  order_id: string | null
  confirmed_at: Date | null
  order_synced_at: Date | null
  quantity: number
  unit_price_cents: number
  customer_name: string
  customer_email: string
  tier_id: string
  tier_name: string
  event_id: string
  event_name: string
  event_starts_at: Date
  event_location: string
}

const SALE_COLUMNS = `
  r.id, r.status, r.expires_at, r.expires_at > now() AS unexpired, r.order_id, r.confirmed_at,
  r.order_synced_at, r.quantity, r.unit_price_cents, r.customer_name, r.customer_email,
  t.id AS tier_id, t.name AS tier_name,
  e.id AS event_id, e.name AS event_name, e.starts_at AS event_starts_at,
  e.location AS event_location`

/**
 * Confirms a hold and returns its order.
 *
 * 1. PostgreSQL, in one transaction: take a share lock on the tier, then one guarded UPDATE moves
 *    HELD → CONFIRMED only if the hold has not expired, and assigns the order id and sale time.
 *    It is the sale; it either happens once or not at all. A concurrent confirm or cancel waits on
 *    the row lock, then re-checks the WHERE and gets no row.
 *
 *    The tier lock and `clock_timestamp()` close the expiry boundary. A reserve locks the same tier
 *    row exclusively, so a confirm and a reserve on one tier never overlap: whichever goes second
 *    sees what the first committed. The expiry check reads the clock when it is evaluated,
 *    including the re-check after a row-lock wait, so a confirm that started before the hold
 *    expired can't commit it after a reserve has already treated the hold as released. Confirms
 *    share the lock, so they don't queue behind each other.
 * 2. MongoDB: write the order document with `_id` = that order id (idempotent).
 * 3. PostgreSQL: stamp `order_synced_at`.
 *
 * There is no transaction across both databases. If the process dies or MongoDB fails after step 1,
 * the sale stands with `order_synced_at IS NULL`; a retried confirm (or the reconciler) repeats
 * steps 2–3 with the same order id, so the order is written exactly once.
 */
export async function confirmReservation(id: string): Promise<OrderDto> {
  const sale = await dataSource.transaction(async (manager) => {
    await manager.query(
      `SELECT 1 FROM ticket_tiers t JOIN reservations r ON r.tier_id = t.id
       WHERE r.id = $1 FOR SHARE OF t`,
      [id],
    )
    // manager.query returns [rows, affectedCount] for an UPDATE
    const [confirmed]: [SaleRow[], number] = await manager.query(
      `UPDATE reservations r
       SET status = 'CONFIRMED', order_id = uuidv7(), confirmed_at = clock_timestamp()
       FROM ticket_tiers t JOIN events e ON e.id = t.event_id
       WHERE r.id = $1 AND t.id = r.tier_id
         AND r.status = 'HELD' AND r.expires_at > clock_timestamp()
       RETURNING ${SALE_COLUMNS}`,
      [id],
    )
    return confirmed[0]
  })
  if (sale) return syncOrder(sale)

  throw await confirmFailure(id)
}

/** The UPDATE matched nothing: reads the row to tell the client why. */
async function confirmFailure(id: string): Promise<Error> {
  const sale = await findSale(id)
  if (!sale) {
    return new NotFoundError('RESERVATION_NOT_FOUND', 'Reservation not found')
  }
  switch (sale.status) {
    case 'CONFIRMED':
      // A retry after a lost response, or after a crash before the order was written: try to
      // write the missing order, then hand the order back so the client can recover it. The 409
      // doesn't depend on MongoDB: the order is defined by the sale in PostgreSQL, and if the
      // write fails here the reconciler completes it later.
      try {
        await syncOrder(sale)
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        console.error(
          `Order write failed for confirmed reservation ${id}; the reconciler will retry: ${reason}`,
        )
      }
      return new ConflictError(
        'RESERVATION_ALREADY_CONFIRMED',
        'Reservation is already confirmed',
        { order: toOrderDto(sale) },
      )
    case 'CANCELLED':
      return new ConflictError(
        'RESERVATION_CANCELLED',
        'Reservation was cancelled',
      )
    case 'HELD':
      if (!sale.unexpired) {
        return new GoneError('RESERVATION_EXPIRED', 'Reservation has expired')
      }
      // Unreachable: an unexpired hold matches the UPDATE, and expiry only moves forward
      return new Error(
        `Reservation ${id} is HELD and unexpired but did not confirm`,
      )
  }
}

/** Steps 2–3 of a confirm. Safe to repeat: the order id is fixed and the write is idempotent. */
async function syncOrder(sale: SaleRow): Promise<OrderDto> {
  const order = toOrderDto(sale)
  if (sale.order_synced_at === null) {
    await saveOrder({
      _id: order.id,
      reservationId: sale.id,
      status: 'CONFIRMED',
      event: {
        id: sale.event_id,
        name: sale.event_name,
        startsAt: sale.event_starts_at,
        location: sale.event_location,
      },
      tier: { id: sale.tier_id, name: sale.tier_name },
      quantity: sale.quantity,
      unitPriceCents: sale.unit_price_cents,
      totalCents: order.totalCents,
      customer: { name: sale.customer_name, email: sale.customer_email },
      // The sale time from PostgreSQL, not the time this write happens
      confirmedAt: new Date(order.confirmedAt),
    })
    await dataSource.query(
      `UPDATE reservations SET order_synced_at = now()
       WHERE id = $1 AND order_synced_at IS NULL`,
      [sale.id],
    )
  }
  return order
}

/** The order as the API returns it, built from the sale in PostgreSQL alone. */
function toOrderDto(sale: SaleRow): OrderDto {
  if (sale.order_id === null || sale.confirmed_at === null) {
    throw new Error(`Reservation ${sale.id} is not a sale`)
  }
  const totalCents = sale.unit_price_cents * sale.quantity
  return {
    id: sale.order_id,
    reservationId: sale.id,
    status: 'CONFIRMED',
    event: { id: sale.event_id, name: sale.event_name },
    tier: { id: sale.tier_id, name: sale.tier_name },
    quantity: sale.quantity,
    unitPriceCents: sale.unit_price_cents,
    totalCents,
    customer: { name: sale.customer_name, email: sale.customer_email },
    confirmedAt: sale.confirmed_at.toISOString(),
  }
}

export const CANCELLED_MESSAGE =
  'Reservation cancelled; the held tickets are available again'

/**
 * Releases a hold. One guarded UPDATE moves HELD → CANCELLED only while the hold is still active,
 * so it can't undo a sale and can't race a confirm: whichever commits first wins, and the other
 * re-checks the WHERE after the row lock and matches nothing. The row is kept (soft cancel).
 * `clock_timestamp()` makes that re-check judge expiry at the time it runs, as confirm does.
 * Cancelling an already cancelled reservation answers the same 200, so a retried DELETE is safe.
 */
export async function cancelReservation(
  id: string,
): Promise<{ message: string }> {
  // dataSource.query returns [rows, affectedCount] for an UPDATE
  const [, cancelled]: [unknown[], number] = await dataSource.query(
    `UPDATE reservations SET status = 'CANCELLED'
     WHERE id = $1 AND status = 'HELD' AND expires_at > clock_timestamp()`,
    [id],
  )
  if (cancelled === 1) return { message: CANCELLED_MESSAGE }

  const [row]: { status: SaleRow['status']; unexpired: boolean }[] =
    await dataSource.query(
      `SELECT status, expires_at > now() AS unexpired
       FROM reservations WHERE id = $1`,
      [id],
    )
  if (!row) {
    throw new NotFoundError('RESERVATION_NOT_FOUND', 'Reservation not found')
  }
  switch (row.status) {
    case 'CANCELLED':
      return { message: CANCELLED_MESSAGE }
    case 'CONFIRMED':
      throw new ConflictError(
        'RESERVATION_ALREADY_CONFIRMED',
        'A confirmed reservation cannot be cancelled',
      )
    case 'HELD':
      if (!row.unexpired) {
        throw new ConflictError(
          'RESERVATION_EXPIRED',
          'Reservation has expired; its tickets are already released',
        )
      }
      // Unreachable: an unexpired hold matches the UPDATE, and expiry only moves forward
      throw new Error(
        `Reservation ${id} is HELD and unexpired but did not cancel`,
      )
  }
}

/** A reservation with its tier and event, read in one query. */
async function findSale(id: string): Promise<SaleRow | undefined> {
  const [sale]: SaleRow[] = await dataSource.query(
    `SELECT ${SALE_COLUMNS}
     FROM reservations r
     JOIN ticket_tiers t ON t.id = r.tier_id
     JOIN events e ON e.id = t.event_id
     WHERE r.id = $1`,
    [id],
  )
  return sale
}

/**
 * GET /reservations/:id. A HELD row past `expires_at` is reported as EXPIRED (derived at read
 * time, with the database clock). `order` comes from PostgreSQL: it is set as soon as the sale is
 * committed, even if the MongoDB document is still being written.
 */
export async function getReservation(id: string): Promise<ReservationDto> {
  const sale = await findSale(id)
  if (!sale) {
    throw new NotFoundError('RESERVATION_NOT_FOUND', 'Reservation not found')
  }

  return {
    id: sale.id,
    status: sale.status === 'HELD' && !sale.unexpired ? 'EXPIRED' : sale.status,
    event: { id: sale.event_id, name: sale.event_name },
    tier: { id: sale.tier_id, name: sale.tier_name },
    quantity: sale.quantity,
    unitPriceCents: sale.unit_price_cents,
    totalCents: sale.unit_price_cents * sale.quantity,
    customer: { name: sale.customer_name, email: sale.customer_email },
    expiresAt: sale.expires_at.toISOString(),
    order:
      sale.order_id === null
        ? null
        : { id: sale.order_id, status: 'CONFIRMED' },
  }
}

export interface ReconcileResult {
  synced: number
  failed: number
}

/**
 * Writes the MongoDB order for sales whose confirm never finished it (`order_synced_at IS NULL`):
 * the process died between the two writes, or MongoDB failed and the client never retried. Runs
 * the same idempotent steps as confirm, so racing a retried confirm or another instance is safe.
 *
 * `graceSeconds` skips sales a confirm in flight may still be writing; that would be harmless, but
 * it is duplicate work. One failed sale doesn't stop the rest; it is retried on the next run.
 */
export async function reconcilePendingOrders(
  graceSeconds = 30,
  limit = 100,
): Promise<ReconcileResult> {
  const pending: SaleRow[] = await dataSource.query(
    `SELECT ${SALE_COLUMNS}
     FROM reservations r
     JOIN ticket_tiers t ON t.id = r.tier_id
     JOIN events e ON e.id = t.event_id
     WHERE r.status = 'CONFIRMED' AND r.order_synced_at IS NULL
       AND r.confirmed_at < now() - make_interval(secs => $1)
     ORDER BY r.confirmed_at
     LIMIT $2`,
    [graceSeconds, limit],
  )

  const result: ReconcileResult = { synced: 0, failed: 0 }
  for (const sale of pending) {
    try {
      await syncOrder(sale)
      result.synced++
    } catch (error) {
      result.failed++
      const reason = error instanceof Error ? error.message : String(error)
      console.error(
        `Order reconcile failed for reservation ${sale.id}: ${reason}`,
      )
    }
  }
  return result
}
