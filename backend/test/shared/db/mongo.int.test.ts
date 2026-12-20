import mongoose from 'mongoose'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { connectMongo, disconnectMongo } from '#src/shared/db/mongo.ts'

describe('connectMongo', () => {
  beforeAll(async () => {
    await connectMongo(inject('mongoUrl'))
  })

  afterAll(async () => {
    await disconnectMongo()
  })

  it('connects to the configured database', () => {
    expect(mongoose.connection.db?.databaseName).toBe('tickets_test')
    expect(mongoose.connection.readyState).toBe(
      mongoose.ConnectionStates.connected,
    )
  })
})
