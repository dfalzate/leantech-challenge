import type { SerializedError } from '@reduxjs/toolkit'
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query'
import type { ApiError, ApiErrorCode, AvailabilityDetails } from './types.ts'

export interface ApiErrorInfo {
  /** HTTP status, or null when the request never got a response. */
  status: number | null
  code: ApiErrorCode | null
  message: string
  fields?: Record<string, string>
  details?: AvailabilityDetails
}

const NETWORK_ERROR_MESSAGE =
  'Could not reach the server. Check your connection and try again.'
const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.'

/** Normalizes an RTK Query error into the API's error shape for the UI. */
export function getApiError(
  error: FetchBaseQueryError | SerializedError,
): ApiErrorInfo {
  if (!('status' in error)) {
    return {
      status: null,
      code: null,
      message: error.message ?? UNEXPECTED_ERROR_MESSAGE,
    }
  }

  if (typeof error.status === 'number') {
    if (isApiErrorBody(error.data)) {
      return { status: error.status, ...error.data.error }
    }
    return {
      status: error.status,
      code: null,
      message: UNEXPECTED_ERROR_MESSAGE,
    }
  }

  if (error.status === 'FETCH_ERROR' || error.status === 'TIMEOUT_ERROR') {
    return { status: null, code: null, message: NETWORK_ERROR_MESSAGE }
  }

  // PARSING_ERROR (non-JSON body) or CUSTOM_ERROR.
  const status = 'originalStatus' in error ? error.originalStatus : null
  return { status, code: null, message: UNEXPECTED_ERROR_MESSAGE }
}

function isApiErrorBody(data: unknown): data is ApiError {
  if (typeof data !== 'object' || data === null || !('error' in data)) {
    return false
  }
  const { error } = data
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  )
}
