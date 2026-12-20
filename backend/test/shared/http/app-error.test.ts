import { describe, expect, it } from 'vitest'
import {
  AppError,
  ConflictError,
  GoneError,
  NotFoundError,
} from '#src/shared/http/app-error.ts'

describe('AppError subclasses', () => {
  it.each([
    [new NotFoundError('RESERVATION_NOT_FOUND', 'm'), 404, 'NotFoundError'],
    [new ConflictError('RESERVATION_CANCELLED', 'm'), 409, 'ConflictError'],
    [new GoneError('RESERVATION_EXPIRED', 'm'), 410, 'GoneError'],
  ])('%s carries status %i and its class name', (error, status, name) => {
    expect(error).toBeInstanceOf(AppError)
    expect(error).toBeInstanceOf(Error)
    expect(error.status).toBe(status)
    expect(error.name).toBe(name)
  })

  it('keeps conflict details', () => {
    const error = new ConflictError('INSUFFICIENT_AVAILABILITY', 'm', {
      available: 1,
      requested: 2,
    })

    expect(error.details).toEqual({ available: 1, requested: 2 })
  })

  it('has no details unless given', () => {
    expect(new NotFoundError('EVENT_NOT_FOUND', 'm').details).toBeUndefined()
  })
})
