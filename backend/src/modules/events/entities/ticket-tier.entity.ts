import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
  type Relation,
} from 'typeorm'
import { EventEntity } from './event.entity.ts'

@Entity({ name: 'ticket_tiers' })
@Unique('uq_ticket_tiers_event_name', ['eventId', 'name'])
@Check('ck_ticket_tiers_capacity_positive', '"capacity" > 0')
@Check('ck_ticket_tiers_price_non_negative', '"price_cents" >= 0')
export class TicketTierEntity {
  @PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' })
  id!: string

  @Column({ name: 'event_id', type: 'uuid' })
  eventId!: string

  @ManyToOne(() => EventEntity, (event) => event.tiers, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'event_id' })
  event?: Relation<EventEntity>

  @Column({ type: 'text' })
  name!: string

  @Column({ name: 'price_cents', type: 'integer' })
  priceCents!: number

  @Column({ type: 'integer' })
  capacity!: number
}
