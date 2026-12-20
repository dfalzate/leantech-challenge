import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm'
import { TicketTierEntity } from '../../events/entities/ticket-tier.entity.ts'

/**
 * Statuses that are stored. EXPIRED is never written: a HELD row whose `expires_at` has passed
 * is expired, and the API derives that at read time.
 */
export const RESERVATION_STATUSES = ['HELD', 'CONFIRMED', 'CANCELLED'] as const

export type ReservationStatus = (typeof RESERVATION_STATUSES)[number]

const statusList = RESERVATION_STATUSES.map((status) => `'${status}'`).join(
  ', ',
)

@Entity({ name: 'reservations' })
@Check('ck_reservations_quantity_positive', '"quantity" > 0')
@Check('ck_reservations_unit_price_non_negative', '"unit_price_cents" >= 0')
@Check('ck_reservations_status', `"status" IN (${statusList})`)
// A confirmed reservation is the sale: it always has its order id and sale time, and nothing else does
@Check(
  'ck_reservations_confirmed_has_order',
  `("status" = 'CONFIRMED') = ("order_id" IS NOT NULL AND "confirmed_at" IS NOT NULL)`,
)
@Check(
  'ck_reservations_synced_only_when_confirmed',
  `"order_synced_at" IS NULL OR "status" = 'CONFIRMED'`,
)
// Rows that count against availability (confirmed sales and holds)
@Index('ix_reservations_tier_counted', ['tierId'], {
  where: `"status" IN ('HELD', 'CONFIRMED')`,
})
export class ReservationEntity {
  @PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' })
  id!: string

  @Column({ name: 'tier_id', type: 'uuid' })
  tierId!: string

  @ManyToOne(() => TicketTierEntity, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tier_id' })
  tier?: Relation<TicketTierEntity>

  @Column({ type: 'integer' })
  quantity!: number

  /** Price snapshot taken when the hold is created; confirm never re-reads the tier price. */
  @Column({ name: 'unit_price_cents', type: 'integer' })
  unitPriceCents!: number

  @Column({ name: 'customer_name', type: 'text' })
  customerName!: string

  @Column({ name: 'customer_email', type: 'text' })
  customerEmail!: string

  @Column({ type: 'text' })
  status!: ReservationStatus

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  /** Sale time, set by the confirm transition; the MongoDB order copies it as `confirmedAt`. */
  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt!: Date | null

  /** Assigned on confirm and reused by retries, so the MongoDB order id is stable. */
  @Column({ name: 'order_id', type: 'uuid', nullable: true, unique: true })
  orderId!: string | null

  /** NULL while the MongoDB order document is still pending. */
  @Column({ name: 'order_synced_at', type: 'timestamptz', nullable: true })
  orderSyncedAt!: Date | null
}
