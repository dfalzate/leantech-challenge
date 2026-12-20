import { dataSource } from '#src/shared/db/data-source.ts'

/** Empties every entity table (not `migrations`) so each test starts from a clean database. */
export async function truncateAll(): Promise<void> {
  const tables = dataSource.entityMetadatas
    .map((metadata) => `"${metadata.tableName}"`)
    .join(', ')
  await dataSource.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`)
}
