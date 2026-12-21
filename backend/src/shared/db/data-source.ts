import { DataSource } from 'typeorm'
import { loadEnv } from '../../config/env.ts'
import { EventEntity } from '../../modules/events/entities/event.entity.ts'
import { TicketTierEntity } from '../../modules/events/entities/ticket-tier.entity.ts'
import { ReservationEntity } from '../../modules/reservations/entities/reservation.entity.ts'
import { migrations } from '../../migrations/index.ts'
import { logger } from '../logging/logger.ts'

/**
 * The application's only PostgreSQL DataSource, also loaded by the TypeORM CLI
 * (`-d dist/shared/db/data-source.js`). Creating it doesn't connect: call `initialize()`.
 * The schema is owned by migrations, so `synchronize` stays off and migrations run through
 * `npm run migration:run`, never at boot.
 */
const env = loadEnv()

export const dataSource = new DataSource({
  type: 'postgres',
  // Separate fields rather than a URL, so a password needs no percent-encoding
  host: env.POSTGRES_HOST,
  port: env.POSTGRES_PORT,
  username: env.POSTGRES_USER,
  password: env.POSTGRES_PASSWORD,
  database: env.POSTGRES_DB,
  entities: [EventEntity, TicketTierEntity, ReservationEntity],
  migrations,
  synchronize: false,
  migrationsRun: false,
  // TypeORM's default handler logs at "warn", which is silent with logging off
  poolErrorHandler: (error: Error) => {
    logger.error({ err: error }, 'PostgreSQL pool error')
  },
})
