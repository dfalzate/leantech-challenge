import { describe, expect, it } from 'vitest'
import { loadEnv, mongoUrl } from '#src/config/env.ts'

const databases = {
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5433',
  POSTGRES_USER: 'tickets',
  POSTGRES_PASSWORD: 'tickets',
  POSTGRES_DB: 'tickets',
  MONGO_HOST: 'localhost',
  MONGO_PORT: '27017',
  MONGO_DB: 'tickets',
}

describe('loadEnv', () => {
  it('applies defaults to optional variables and coerces ports', () => {
    expect(loadEnv(databases)).toEqual({
      ...databases,
      NODE_ENV: 'development',
      BACKEND_PORT: 3000,
      POSTGRES_PORT: 5433,
      MONGO_PORT: 27017,
    })
  })

  it('coerces BACKEND_PORT from string to number', () => {
    expect(loadEnv({ ...databases, BACKEND_PORT: '4000' }).BACKEND_PORT).toBe(
      4000,
    )
  })

  it('requires every database variable', () => {
    expect(() => loadEnv({})).toThrow(
      /POSTGRES_HOST[\s\S]*POSTGRES_PORT[\s\S]*POSTGRES_USER[\s\S]*POSTGRES_PASSWORD[\s\S]*POSTGRES_DB[\s\S]*MONGO_HOST[\s\S]*MONGO_PORT[\s\S]*MONGO_DB/,
    )
  })

  it('rejects empty values and ports out of range', () => {
    expect(() => loadEnv({ ...databases, POSTGRES_PASSWORD: '' })).toThrow(
      /POSTGRES_PASSWORD/,
    )
    expect(() => loadEnv({ ...databases, MONGO_PORT: '70000' })).toThrow(
      /MONGO_PORT/,
    )
  })

  it('throws a descriptive error for invalid values', () => {
    expect(() =>
      loadEnv({ ...databases, BACKEND_PORT: 'not-a-number' }),
    ).toThrow(/Invalid environment variables/)
    expect(() => loadEnv({ ...databases, NODE_ENV: 'staging' })).toThrow(
      /NODE_ENV/,
    )
  })
})

describe('mongoUrl', () => {
  it('builds a direct connection URL from the MongoDB variables', () => {
    expect(mongoUrl(loadEnv(databases))).toBe(
      'mongodb://localhost:27017/tickets?directConnection=true',
    )
  })
})
