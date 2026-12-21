import { mongo } from 'mongoose'
import { OrderModel } from '../models/order.model.ts'
import type { Order } from '../types/orders.types.ts'

/**
 * Writes the order document once. `_id` is the order id PostgreSQL assigned on confirm, so a
 * retried or reconciled write hits a duplicate key and is treated as already written: it can never
 * create a second order.
 */
export async function saveOrder(
  order: Omit<Order, 'createdAt'>,
): Promise<void> {
  try {
    await OrderModel.create(order)
  } catch (error) {
    if (isDuplicateOrderId(error)) return
    throw error
  }
}

/** Only a clash on `_id` means "already written"; any other duplicate key is a real bug. */
function isDuplicateOrderId(error: unknown): boolean {
  return (
    error instanceof mongo.MongoServerError &&
    error.code === 11000 &&
    '_id' in (error.keyPattern ?? {})
  )
}
