import { describe, expect, it } from 'vitest'
import { loadEnv } from '#src/config/env.ts'

const databases = {
  DATABASE_URL: 'postgres://tickets:tickets@localhost:5433/tickets',
  MONGO_URL: 'mongodb://localhost:27017/tickets',
}

describe('loadEnv', () => {
  it('applies defaults to optional variables', () => {
    expect(loadEnv(databases)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      ...databases,
    })
  })

  it('coerces PORT from string to number', () => {
    expect(loadEnv({ ...databases, PORT: '4000' }).PORT).toBe(4000)
  })

  it('requires both database URLs', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL[\s\S]*MONGO_URL/)
  })

  it('rejects URLs with the wrong scheme', () => {
    expect(() =>
      loadEnv({ ...databases, DATABASE_URL: 'mysql://localhost/db' }),
    ).toThrow(/DATABASE_URL/)
    expect(() =>
      loadEnv({ ...databases, MONGO_URL: 'http://localhost:27017' }),
    ).toThrow(/MONGO_URL/)
  })

  it('throws a descriptive error for invalid values', () => {
    expect(() => loadEnv({ ...databases, PORT: 'not-a-number' })).toThrow(
      /Invalid environment variables/,
    )
    expect(() => loadEnv({ ...databases, NODE_ENV: 'staging' })).toThrow(
      /NODE_ENV/,
    )
  })
})
