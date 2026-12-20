import {
  Column,
  Entity,
  OneToMany,
  PrimaryColumn,
  type Relation,
} from 'typeorm'
import { TicketTierEntity } from './ticket-tier.entity.ts'

@Entity({ name: 'events' })
export class EventEntity {
  @PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' })
  id!: string

  @Column({ type: 'text' })
  name!: string

  @Column({ name: 'starts_at', type: 'timestamptz' })
  startsAt!: Date

  @Column({ type: 'text' })
  location!: string

  @Column({ type: 'text' })
  description!: string

  @OneToMany(() => TicketTierEntity, (tier) => tier.event)
  tiers?: Relation<TicketTierEntity[]>
}
