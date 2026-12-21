import { createApp } from './app.ts'
import { loadEnv, mongoUrl } from './config/env.ts'
import { OrderModel } from './modules/orders/models/order.model.ts'
import { startOrderReconciler } from './modules/reservations/services/order-reconciler.ts'
import { dataSource } from './shared/db/data-source.ts'
import { connectMongo, disconnectMongo } from './shared/db/mongo.ts'
import { logger } from './shared/logging/logger.ts'

const env = loadEnv()

function errorMessage(error: unknown): string {
  // Connection refusals arrive as an AggregateError (one attempt per address) with no message
  if (error instanceof AggregateError && error.errors.length > 0) {
    return error.errors.map(errorMessage).join('; ')
  }
  if (error instanceof Error) return error.message || error.name
  return String(error)
}

/** Logs why startup failed, closes whatever was opened and exits with code 1. */
async function abortStartup(message: string): Promise<never> {
  logger.fatal(message)
  await Promise.allSettled([dataSource.destroy(), disconnectMongo()])
  process.exit(1)
}

// Host and database only, never the credentials
const postgresTarget = `${env.POSTGRES_HOST}:${env.POSTGRES_PORT}/${env.POSTGRES_DB}`

await dataSource
  .initialize()
  .catch((error: unknown) =>
    abortStartup(
      `PostgreSQL connection to ${postgresTarget} failed: ${errorMessage(error)}`,
    ),
  )
logger.info(`PostgreSQL connected to ${postgresTarget}`)

if (await dataSource.showMigrations()) {
  await abortStartup(
    'PostgreSQL has pending migrations: run `npm run migration:run` first',
  )
}
logger.info('PostgreSQL migrations are up to date')

const mongo = await connectMongo(mongoUrl(env)).catch((error: unknown) =>
  abortStartup(`MongoDB connection failed: ${errorMessage(error)}`),
)
logger.info(`MongoDB connected to ${mongo.host}:${mongo.port}/${mongo.name}`)

// The reservationId unique index must exist before the first order is written
await OrderModel.init().catch((error: unknown) =>
  abortStartup(`MongoDB index creation failed: ${errorMessage(error)}`),
)

const app = createApp()
const server = app.listen(env.BACKEND_PORT, (error) => {
  if (error) {
    void abortStartup(
      `Cannot listen on port ${env.BACKEND_PORT}: ${error.message}`,
    )
    return
  }
  logger.info(`API listening on http://localhost:${env.BACKEND_PORT}`)
})

// Writes MongoDB orders that a confirm left unwritten (crash or MongoDB failure)
const stopReconciler = startOrderReconciler()

function shutdown(signal: NodeJS.Signals): void {
  logger.info(`${signal} received, shutting down`)
  server.close(() => {
    // Let a reconcile run in progress finish before its databases close
    void stopReconciler().then(() =>
      Promise.allSettled([dataSource.destroy(), disconnectMongo()]),
    )
  })
}

process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
