import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Same decorator semantics as tsconfig.json (experimentalDecorators + emitDecoratorMetadata)
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    environment: 'node',
    // The logger reads LOG_LEVEL at import; tests that check logging spy on it or pass their own stream
    env: { LOG_LEVEL: 'silent' },
    // Spies (e.g. on the logger) end with their test
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: ['test/**/*.int.test.ts'],
          // Importing the app builds the DataSource, which needs settings but never connects in
          // unit tests. Port 1 refuses at once, so an accidental connection fails loudly.
          env: {
            POSTGRES_HOST: '127.0.0.1',
            POSTGRES_PORT: '1',
            POSTGRES_USER: 'unit-tests',
            POSTGRES_PASSWORD: 'unit-tests',
            POSTGRES_DB: 'never_connects',
            MONGO_HOST: '127.0.0.1',
            MONGO_PORT: '1',
            MONGO_DB: 'never_connects',
          },
        },
      },
      {
        // Real PostgreSQL and MongoDB in Docker (Testcontainers); requires a running Docker daemon
        extends: true,
        test: {
          name: 'integration',
          include: ['test/**/*.int.test.ts'],
          globalSetup: ['test/global-setup.ts'],
          setupFiles: ['test/setup-env.ts'],
          // Files share one database, so they run one at a time
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
})
