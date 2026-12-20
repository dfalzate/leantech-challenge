import { afterAll, afterEach, beforeAll, beforeEach, inject, vi } from 'vitest'
import { OrderModel } from '#src/modules/orders/models/order.model.ts'
import { seedDatabase } from '#src/seed/seed.ts'
import { dataSource } from '#src/shared/db/data-source.ts'
import { connectMongo, disconnectMongo } from '#src/shared/db/mongo.ts'
import { truncateAll } from './postgres.ts'

/**
 * Connects to the Testcontainers PostgreSQL and MongoDB for the calling file, and gives every test
 * a freshly seeded PostgreSQL and an empty `orders` collection.
 */
export function useTestDatabases(): void {
  beforeAll(async () => {
    await dataSource.initialize()
    await connectMongo(inject('mongoUrl'))
    await OrderModel.init()
  })

  afterAll(async () => {
    await truncateAll()
    await OrderModel.deleteMany({})
    await disconnectMongo()
    await dataSource.destroy()
  })

  beforeEach(async () => {
    await truncateAll()
    await OrderModel.deleteMany({})
    await seedDatabase()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })
}
