import { inject } from 'vitest'

// Runs before each integration test file imports anything, so the data source singleton
// (which reads DATABASE_URL at import time) points at the test container
process.env.DATABASE_URL = inject('databaseUrl')
process.env.MONGO_URL = inject('mongoUrl')
