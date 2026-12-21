import { loadEnv, mongoUrl } from '../../../config/env.ts'
import { dataSource } from '../../../shared/db/data-source.ts'
import { connectMongo, disconnectMongo } from '../../../shared/db/mongo.ts'
import { OrderModel } from '../../orders/models/order.model.ts'
import { RECONCILE_INTERVAL_MS } from '../constants/reservations.constants.ts'
import type {
  ReconcileResult,
  ReconcilerOptions,
} from '../types/reservations.types.ts'
import { reconcilePendingOrders } from './reservations.service.ts'

/**
 * Runs `reconcilePendingOrders` every `intervalMs` inside the API process. Each run is scheduled
 * when the previous one ends (a chained setTimeout, not setInterval), so a slow run never overlaps
 * the next. A failed run (e.g. MongoDB down) is logged and retried on the next tick.
 *
 * Returns a stop function that cancels the next run and waits for one in progress, so shutdown
 * doesn't close the databases under it.
 */
export function startOrderReconciler(
  options: ReconcilerOptions = {},
): () => Promise<void> {
  const intervalMs = options.intervalMs ?? RECONCILE_INTERVAL_MS
  let stopped = false
  let running: Promise<void> = Promise.resolve()
  let timer: NodeJS.Timeout | undefined

  const tick = (): void => {
    running = reconcilePendingOrders(options.graceSeconds)
      .then(logResult)
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : String(error)
        console.error(`Order reconcile run failed: ${reason}`)
      })
      .finally(() => {
        if (!stopped) timer = setTimeout(tick, intervalMs)
      })
  }

  timer = setTimeout(tick, intervalMs)

  return async () => {
    stopped = true
    clearTimeout(timer)
    await running
  }
}

function logResult({ synced, failed }: ReconcileResult): void {
  if (synced > 0 || failed > 0) {
    console.log(`Order reconcile: ${synced} written, ${failed} failed`)
  }
}

// `npm run reconcile`: one run, for manual use or an external scheduler
if (import.meta.main) {
  const env = loadEnv()
  await dataSource.initialize()
  await connectMongo(mongoUrl(env))
  try {
    await OrderModel.init()
    const { synced, failed } = await reconcilePendingOrders()
    console.log(`Order reconcile: ${synced} written, ${failed} failed`)
    if (failed > 0) process.exitCode = 1
  } finally {
    await Promise.allSettled([dataSource.destroy(), disconnectMongo()])
  }
}
