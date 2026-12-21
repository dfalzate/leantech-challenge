import { Schema, model } from 'mongoose'
import type { Order } from '../types/orders.types.ts'

const requiredString = { type: String, required: true }
const requiredDate = { type: Date, required: true }
const integerAtLeast = (min: number) => ({
  type: Number,
  required: true,
  min,
  validate: Number.isInteger,
})

const orderSchema = new Schema<Order>(
  {
    _id: requiredString,
    // Unique so a retried or reconciled write can never create a second order
    reservationId: { ...requiredString, unique: true },
    status: { ...requiredString, enum: ['CONFIRMED'] },
    event: {
      id: requiredString,
      name: requiredString,
      startsAt: requiredDate,
      location: requiredString,
    },
    tier: { id: requiredString, name: requiredString },
    quantity: integerAtLeast(1),
    unitPriceCents: integerAtLeast(0),
    totalCents: integerAtLeast(0),
    customer: { name: requiredString, email: requiredString },
    confirmedAt: requiredDate,
  },
  {
    collection: 'orders',
    versionKey: false,
    timestamps: { createdAt: true, updatedAt: false },
  },
)

export const OrderModel = model<Order>('Order', orderSchema)
