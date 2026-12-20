import { DataSource } from 'typeorm'
import { loadEnv } from '../../config/env.ts'
import { EventEntity } from '../../modules/events/entities/event.entity.ts'
import { TicketTierEntity } from '../../modules/events/entities/ticket-tier.entity.ts'
import { ReservationEntity } from '../../modules/reservations/entities/reservation.entity.ts'
import { migrations } from '../../migrations/index.ts'

/**
 * The application's only PostgreSQL DataSource, also loaded by the TypeORM CLI
 * (`-d dist/shared/db/data-source.js`). Creating it doesn't connect: call `initialize()`.
 * The schema is owned by migrations, so `synchronize` stays off and migrations run through
 * `npm run migration:run`, never at boot.
 */
export const dataSource = new DataSource({
  type: 'postgres',
  url: loadEnv().DATABASE_URL,
  entities: [EventEntity, TicketTierEntity, ReservationEntity],
  migrations,
  synchronize: false,
  migrationsRun: false,
  // TypeORM's default handler logs at "warn", which is silent with logging off
  poolErrorHandler: (error: Error) => {
    console.error(`PostgreSQL pool error: ${error.message}`)
  },
})
