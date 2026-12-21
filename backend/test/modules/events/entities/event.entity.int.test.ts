import { describe, expect, it } from 'vitest'
import { EventEntity } from '#src/modules/events/entities/event.entity.ts'
import { dataSource } from '#src/shared/db/data-source.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'

describe('events table', () => {
  useTestDatabases()

  it('generates a time-ordered UUIDv7 id and keeps the start time in UTC', async () => {
    const saved = await dataSource.getRepository(EventEntity).save({
      name: 'Test event',
      startsAt: new Date('2027-01-02T03:04:05Z'),
      location: 'Somewhere',
      description: 'A test event',
    })

    const found = await dataSource
      .getRepository(EventEntity)
      .findOneByOrFail({ id: saved.id })
    // Version nibble 7
    expect(found.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/)
    expect(found.startsAt.toISOString()).toBe('2027-01-02T03:04:05.000Z')
  })

  it.each(['name', 'starts_at', 'location', 'description'])(
    'requires %s',
    async (column) => {
      const values: Record<string, unknown> = {
        name: 'Test event',
        starts_at: '2027-01-02T03:04:05Z',
        location: 'Somewhere',
        description: 'A test event',
        [column]: null,
      }

      await expect(
        dataSource.query(
          `INSERT INTO events (name, starts_at, location, description) VALUES ($1, $2, $3, $4)`,
          [values.name, values.starts_at, values.location, values.description],
        ),
      ).rejects.toMatchObject({ driverError: { code: '23502' } })
    },
  )
})
