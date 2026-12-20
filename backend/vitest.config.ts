import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Same decorator semantics as tsconfig.json (experimentalDecorators + emitDecoratorMetadata)
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: ['test/**/*.int.test.ts'],
          // Importing the app builds the DataSource, which needs URLs but never connects in unit
          // tests. Port 1 refuses at once, so an accidental connection fails loudly.
          env: {
            DATABASE_URL: 'postgres://unit-tests@127.0.0.1:1/never_connects',
            MONGO_URL: 'mongodb://127.0.0.1:1/never_connects',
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
