import { describe, expect, it, vi } from 'vitest'
import { startOrderReconciler } from '#src/modules/reservations/services/order-reconciler.ts'
import { useTestDatabases } from '../../../helpers/databases.ts'
import {
  confirmInPostgresOnly,
  hold,
  stored,
} from '../../../helpers/reservations.ts'

async function unsyncedSale(): Promise<string> {
  const id = await hold()
  await confirmInPostgresOnly(id, 60)
  return id
}

describe('startOrderReconciler', () => {
  useTestDatabases()

  it('reconciles on a timer until stopped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const id = await unsyncedSale()

    const stop = startOrderReconciler({ intervalMs: 20 })
    try {
      await vi.waitFor(
        async () => {
          expect((await stored(id)).order_synced_at).not.toBeNull()
        },
        { timeout: 5000, interval: 20 },
      )
    } finally {
      await stop()
    }

    const later = await unsyncedSale()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect((await stored(later)).order_synced_at).toBeNull()
  })
})
