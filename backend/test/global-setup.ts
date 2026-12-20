import { MongoDBContainer } from '@testcontainers/mongodb'
import { PostgreSqlContainer } from '@testcontainers/postgresql'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string
    mongoUrl: string
  }
}

/**
 * Starts disposable PostgreSQL and MongoDB (same images as docker-compose) once per run and
 * applies the real migrations. Integration test files receive the URLs through `inject()`.
 */
export default async function setup(project: TestProject) {
  const [postgres, mongo] = await Promise.all([
    new PostgreSqlContainer('postgres:18-alpine').start(),
    new MongoDBContainer('mongo:8').start(),
  ])

  const databaseUrl = postgres.getConnectionUri()
  // The container runs a single-node replica set, reachable only with directConnection
  const mongoUrl = `${mongo.getConnectionString()}/tickets_test?directConnection=true`

  // The data source reads DATABASE_URL when imported, so set it before importing
  process.env.DATABASE_URL = databaseUrl
  process.env.MONGO_URL = mongoUrl
  const { dataSource } = await import('#src/shared/db/data-source.ts')
  await dataSource.initialize()
  await dataSource.runMigrations()
  await dataSource.destroy()

  project.provide('databaseUrl', databaseUrl)
  project.provide('mongoUrl', mongoUrl)

  return async () => {
    await Promise.all([postgres.stop(), mongo.stop()])
  }
}
