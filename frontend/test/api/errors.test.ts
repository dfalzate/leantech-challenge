import { describe, expect, it } from 'vitest'
import { getApiError } from '#src/api/errors.ts'

describe('getApiError', () => {
  it('returns field messages from a validation error', () => {
    const info = getApiError({
      status: 400,
      data: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request body',
          fields: { customerEmail: 'Must be a valid email' },
        },
      },
    })

    expect(info).toEqual({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid request body',
      fields: { customerEmail: 'Must be a valid email' },
    })
  })

  it('keeps availability details from an insufficient-availability 409', () => {
    const info = getApiError({
      status: 409,
      data: {
        error: {
          code: 'INSUFFICIENT_AVAILABILITY',
          message: 'Only 1 ticket left',
          details: { available: 1, requested: 2 },
        },
      },
    })

    expect(info.code).toBe('INSUFFICIENT_AVAILABILITY')
    expect(info.details).toEqual({ available: 1, requested: 2 })
  })

  it('falls back to a generic message when the body is not an API error', () => {
    const info = getApiError({ status: 502, data: 'Bad Gateway' })

    expect(info).toEqual({
      status: 502,
      code: null,
      message: 'Something went wrong. Please try again.',
    })
  })

  it('reports a network failure when the server cannot be reached', () => {
    const info = getApiError({
      status: 'FETCH_ERROR',
      error: 'TypeError: Failed to fetch',
    })

    expect(info.status).toBeNull()
    expect(info.message).toMatch(/could not reach the server/i)
  })

  it('keeps the HTTP status when the response is not JSON', () => {
    const info = getApiError({
      status: 'PARSING_ERROR',
      originalStatus: 504,
      data: '<html>Gateway Timeout</html>',
      error: 'SyntaxError: Unexpected token <',
    })

    expect(info).toMatchObject({ status: 504, code: null })
  })

  it('uses the message of a serialized client-side error', () => {
    const info = getApiError({ name: 'Error', message: 'Aborted' })

    expect(info).toEqual({ status: null, code: null, message: 'Aborted' })
  })
})
