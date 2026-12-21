import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from './msw/server.ts'

// MSW's 'error' strategy only logs and turns the request into a network
// error, which a test that never looks at that request would still pass.
// Recording each unhandled request and failing in afterEach makes a missing
// handler fail the test that made the request.
const unhandledRequests: string[] = []

beforeAll(() => {
  server.listen({
    async onUnhandledFrame({ frame, defaults }) {
      unhandledRequests.push(await frame.getUnhandledMessage())
      defaults.error()
    },
  })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  if (unhandledRequests.length > 0) {
    const messages = unhandledRequests.splice(0)
    throw new Error(
      `Request(s) without an MSW handler:\n\n${messages.join('\n\n')}`,
    )
  }
})

afterAll(() => {
  server.close()
})
