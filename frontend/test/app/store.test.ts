import { describe, expect, it } from 'vitest'
import { api } from '#src/api/api.ts'
import { makeStore } from '#src/app/store.ts'

describe('makeStore', () => {
  it('mounts the API cache and serves queries through it', async () => {
    const store = makeStore()

    await store.dispatch(api.endpoints.getEvents.initiate())

    expect(
      api.endpoints.getEvents.select()(store.getState()).data,
    ).toHaveLength(4)
  })

  it('creates stores with independent caches', async () => {
    const first = makeStore()
    const second = makeStore()

    await first.dispatch(api.endpoints.getEvents.initiate())

    expect(api.endpoints.getEvents.select()(second.getState()).data).toBe(
      undefined,
    )
  })
})
