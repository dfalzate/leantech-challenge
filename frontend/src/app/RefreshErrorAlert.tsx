import { Alert, Button } from '@mui/material'
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query'
import type { SerializedError } from '@reduxjs/toolkit'
import { getApiError } from '../api/errors.ts'

interface RefreshErrorAlertProps {
  /** What failed to refresh, e.g. "the event". */
  subject: string
  error: FetchBaseQueryError | SerializedError
  onRetry: () => void
}

/**
 * Shown above data that is still on screen when refetching it failed, so the
 * page (and an open dialog or typed form values) stays usable.
 */
export function RefreshErrorAlert({
  subject,
  error,
  onRetry,
}: RefreshErrorAlertProps) {
  return (
    <Alert
      severity="warning"
      action={
        <Button color="inherit" size="small" onClick={onRetry}>
          Retry
        </Button>
      }
    >
      Couldn't refresh {subject}: {getApiError(error).message}
    </Alert>
  )
}
