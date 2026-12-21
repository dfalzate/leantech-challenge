import { inject } from 'vitest'

// Runs before each integration test file imports anything, so the data source singleton
// (which reads the environment at import time) points at the test containers
Object.assign(process.env, inject('databaseEnv'))
