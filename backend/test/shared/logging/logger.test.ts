import { QueryFailedError } from 'typeorm'
import { describe, expect, it } from 'vitest'
import { serializeError } from '#src/shared/logging/logger.ts'

/** What TypeORM throws when PostgreSQL rejects an insert of a reservation. */
function rejectedInsert(): QueryFailedError {
  const driverError = Object.assign(
    new Error('new row for relation "reservations" violates check constraint'),
    {
      code: '23514',
      constraint: 'ck_reservations_quantity',
      table: 'reservations',
      detail: 'Failing row contains (…, Ana Pérez, ana@example.com, …).',
    },
  )
  return new QueryFailedError(
    'INSERT INTO "reservations" ("customer_name", "customer_email") VALUES ($1, $2)',
    ['Ana Pérez', 'ana@example.com'],
    driverError,
  )
}

describe('serializeError', () => {
  it('keeps what failed and where, but none of the values involved', () => {
    const serialized = serializeError(rejectedInsert())

    expect(serialized).toMatchObject({
      type: 'QueryFailedError',
      code: '23514',
      constraint: 'ck_reservations_quantity',
      table: 'reservations',
      query: expect.stringContaining('VALUES ($1, $2)'),
      stack: expect.any(String),
    })
    const text = JSON.stringify(serialized)
    expect(text).not.toContain('ana@example.com')
    expect(text).not.toContain('Ana Pérez')
    expect(serialized).not.toHaveProperty('parameters')
    expect(serialized).not.toHaveProperty('detail')
    expect(serialized).not.toHaveProperty('driverError')
  })

  it('serializes the attempts of an AggregateError and the cause chain', () => {
    const refused = new AggregateError(
      [
        new Error('connect ECONNREFUSED ::1:5433'),
        new Error('connect ECONNREFUSED 127.0.0.1:5433'),
      ],
      '',
    )
    const serialized = serializeError(
      new Error('startup failed', { cause: refused }),
    )

    expect(serialized.cause).toMatchObject({
      type: 'AggregateError',
      errors: [
        { message: 'connect ECONNREFUSED ::1:5433' },
        { message: 'connect ECONNREFUSED 127.0.0.1:5433' },
      ],
    })
  })

  it('accepts values that are not errors', () => {
    expect(serializeError('boom')).toEqual({ message: 'boom' })
  })
})
