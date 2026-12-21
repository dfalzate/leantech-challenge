import { MongoDBContainer } from '@testcontainers/mongodb'
import { PostgreSqlContainer } from '@testcontainers/postgresql'
import type { TestProject } from 'vitest/node'
import { loadEnv, mongoUrl } from '#src/config/env.ts'

declare module 'vitest' {
  export interface ProvidedContext {
    databaseEnv: Record<string, string>
    mongoUrl: string
  }
}

/**
 * Starts disposable PostgreSQL and MongoDB (same images as docker-compose) once per run and
 * applies the real migrations. Integration test files receive the same variables the backend reads
 * (`POSTGRES_*`, `MONGO_*`) through `inject()`.
 */
export default async function setup(project: TestProject) {
  const [postgres, mongo] = await Promise.all([
    new PostgreSqlContainer('postgres:18-alpine').start(),
    new MongoDBContainer('mongo:8').start(),
  ])

  const databaseEnv = {
    POSTGRES_HOST: postgres.getHost(),
    POSTGRES_PORT: String(postgres.getPort()),
    POSTGRES_USER: postgres.getUsername(),
    POSTGRES_PASSWORD: postgres.getPassword(),
    POSTGRES_DB: postgres.getDatabase(),
    MONGO_HOST: mongo.getHost(),
    MONGO_PORT: String(mongo.getMappedPort(27017)),
    MONGO_DB: 'tickets_test',
  }

  // The data source reads the environment when imported, so set it before importing
  Object.assign(process.env, databaseEnv)
  const { dataSource } = await import('#src/shared/db/data-source.ts')
  await dataSource.initialize()
  await dataSource.runMigrations()
  await dataSource.destroy()

  project.provide('databaseEnv', databaseEnv)
  project.provide('mongoUrl', mongoUrl(loadEnv()))

  return async () => {
    await Promise.all([postgres.stop(), mongo.stop()])
  }
}
