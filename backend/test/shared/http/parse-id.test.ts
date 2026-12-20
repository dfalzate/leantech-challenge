import { describe, expect, it } from 'vitest'
import { NotFoundError } from '#src/shared/http/app-error.ts'
import { parseIdOr404 } from '#src/shared/http/parse-id.ts'

describe('parseIdOr404', () => {
  it('returns a valid UUID unchanged', () => {
    const id = '00000000-0000-7000-8000-000000000100'

    expect(parseIdOr404(id, 'EVENT_NOT_FOUND', 'Event not found')).toBe(id)
  })

  it.each(['not-a-uuid', '', undefined, 42])(
    'throws a 404 with the given code for %j',
    (value) => {
      let thrown: unknown
      try {
        parseIdOr404(value, 'EVENT_NOT_FOUND', 'Event not found')
      } catch (error) {
        thrown = error
      }

      expect(thrown).toBeInstanceOf(NotFoundError)
      expect(thrown).toMatchObject({
        status: 404,
        code: 'EVENT_NOT_FOUND',
        message: 'Event not found',
      })
    },
  )
})
