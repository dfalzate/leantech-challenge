import { Schema, model } from 'mongoose'

/** Immutable purchase record. PostgreSQL stays the source of truth for availability. */
export interface Order {
  /** Same value as reservations.order_id, generated in PostgreSQL. */
  _id: string
  reservationId: string
  status: 'CONFIRMED'
  event: { id: string; name: string; startsAt: Date; location: string }
  tier: { id: string; name: string }
  quantity: number
  unitPriceCents: number
  totalCents: number
  customer: { name: string; email: string }
  confirmedAt: Date
  createdAt: Date
}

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
