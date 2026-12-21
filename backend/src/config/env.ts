import { z } from 'zod'

const port = z.coerce.number().int().min(1).max(65535)
const required = z.string().trim().min(1)

/**
 * The same names docker-compose.yml uses, so one set of variables describes the databases for the
 * containers and for the backend. Outside Docker they come from backend/.env; inside Docker,
 * compose sets them, with the hosts and ports of its own network.
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  BACKEND_PORT: port.default(3000),
  POSTGRES_HOST: required,
  POSTGRES_PORT: port,
  POSTGRES_USER: required,
  POSTGRES_PASSWORD: required,
  POSTGRES_DB: required,
  MONGO_HOST: required,
  MONGO_PORT: port,
  MONGO_DB: required,
})

export type Env = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(parsed.error)}`,
    )
  }
  return parsed.data
}

/**
 * MongoDB runs without authentication (as in docker-compose.yml). `directConnection` talks to that
 * one host without replica-set discovery, which a single-node replica set (Testcontainers) needs.
 */
export function mongoUrl(env: Env): string {
  return `mongodb://${env.MONGO_HOST}:${env.MONGO_PORT}/${encodeURIComponent(env.MONGO_DB)}?directConnection=true`
}
