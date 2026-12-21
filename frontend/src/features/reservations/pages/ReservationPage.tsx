import {
  Alert,
  Box,
  Button,
  Chip,
  type ChipProps,
  CircularProgress,
  Link,
  Paper,
  Stack,
  Typography,
} from '@mui/material'
import { type ReactNode, useEffect, useEffectEvent, useState } from 'react'
import { Link as RouterLink, useParams } from 'react-router'
import {
  useCancelReservationMutation,
  useConfirmReservationMutation,
  useGetReservationQuery,
} from '../../../api/api.ts'
import { getApiError } from '../../../api/errors.ts'
import { RefreshErrorAlert } from '../../../app/RefreshErrorAlert.tsx'
import type {
  ApiErrorCode,
  ReservationDto,
  ReservationStatus,
} from '../../../api/types.ts'
import {
  formatCountdown,
  formatPrice,
  formatTime,
} from '../../../lib/format.ts'
import { CancelReservationDialog } from '../components/CancelReservationDialog.tsx'
import { useCountdown } from '../hooks/useCountdown.ts'

const STATUS_CHIP: Record<
  ReservationStatus,
  { label: string; color: ChipProps['color'] }
> = {
  HELD: { label: 'Held', color: 'warning' },
  CONFIRMED: { label: 'Confirmed', color: 'success' },
  EXPIRED: { label: 'Expired', color: 'default' },
  CANCELLED: { label: 'Cancelled', color: 'default' },
}

// Confirm/cancel failures that mean "the reservation changed state". The
// mutation invalidates the reservation, the refetch brings the new status,
// and the status view explains it, so no extra error message is shown.
const STATE_CHANGE_CODES: ReadonlySet<ApiErrorCode> = new Set([
  'RESERVATION_EXPIRED',
  'RESERVATION_ALREADY_CONFIRMED',
  'RESERVATION_CANCELLED',
  'RESERVATION_NOT_FOUND',
])

export function ReservationPage() {
  const { id = '' } = useParams()
  const {
    data: reservation,
    error,
    isLoading,
    refetch,
  } = useGetReservationQuery(id, { refetchOnMountOrArgChange: true })

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress aria-label="Loading reservation" />
      </Box>
    )
  }

  // A failed refetch keeps the last data on screen (with a warning) so the
  // actions stay available; only a first load that failed replaces the page.
  if (error && !reservation) {
    const apiError = getApiError(error)
    if (apiError.status === 404) {
      return (
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Typography variant="h4" component="h1">
            Reservation not found
          </Typography>
          <Typography>This reservation does not exist.</Typography>
          <Button component={RouterLink} to="/" variant="contained">
            Back to events
          </Button>
        </Stack>
      )
    }
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={() => refetch()}>
            Retry
          </Button>
        }
      >
        {apiError.message}
      </Alert>
    )
  }

  if (!reservation) return null

  return (
    <Stack spacing={2}>
      {error && (
        <RefreshErrorAlert
          subject="the reservation"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <ReservationDetail reservation={reservation} onHoldTimeout={refetch} />
    </Stack>
  )
}

interface ReservationDetailProps {
  reservation: ReservationDto
  /** Called once when the local countdown reaches zero on a held reservation. */
  onHoldTimeout: () => void
}

function ReservationDetail({
  reservation,
  onHoldTimeout,
}: ReservationDetailProps) {
  const [confirm, confirmState] = useConfirmReservationMutation()
  const [cancel, cancelState] = useCancelReservationMutation()
  const [askingToCancel, setAskingToCancel] = useState(false)
  const remainingMs = useCountdown(reservation.expiresAt)

  // The client clock says the hold is over: show it as expired right away and
  // ask the server, which owns the real status (EXPIRED, or a 410 on confirm).
  const holdTimedOut = reservation.status === 'HELD' && remainingMs === 0
  const handleHoldTimeout = useEffectEvent(onHoldTimeout)
  useEffect(() => {
    if (holdTimedOut) handleHoldTimeout()
  }, [holdTimedOut])

  // The confirm response shows the order immediately; after a reload it
  // comes from the reservation itself.
  const order = confirmState.data ?? reservation.order
  const status: ReservationStatus = order
    ? 'CONFIRMED'
    : holdTimedOut
      ? 'EXPIRED'
      : reservation.status

  const busy = confirmState.isLoading || cancelState.isLoading
  // Each action clears the other's result, so only the latest error is left.
  const mutationError = confirmState.error ?? cancelState.error
  const actionError = mutationError ? getApiError(mutationError) : null
  // Errors are only actionable while the hold is open. A confirm that failed
  // after the sale was saved (500, lost response) refetches a confirmed
  // reservation: the order is the answer, not the error.
  const showActionError =
    status === 'HELD' &&
    actionError !== null &&
    !(actionError.code && STATE_CHANGE_CODES.has(actionError.code))

  const chip = STATUS_CHIP[status]
  const eventPath = `/events/${reservation.event.id}`

  return (
    <Stack spacing={3}>
      <Stack
        direction="row"
        spacing={2}
        sx={{ alignItems: 'center', flexWrap: 'wrap' }}
      >
        <Typography variant="h4" component="h1">
          Reservation
        </Typography>
        <Chip label={chip.label} color={chip.color} />
      </Stack>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack component="dl" spacing={1} sx={{ m: 0 }}>
          <SummaryRow label="Event">
            <Link component={RouterLink} to={eventPath}>
              {reservation.event.name}
            </Link>
          </SummaryRow>
          <SummaryRow label="Tier">{reservation.tier.name}</SummaryRow>
          <SummaryRow label="Quantity">{reservation.quantity}</SummaryRow>
          <SummaryRow label="Price per ticket">
            {formatPrice(reservation.unitPriceCents)}
          </SummaryRow>
          <SummaryRow label="Total">
            {formatPrice(reservation.totalCents)}
          </SummaryRow>
          <SummaryRow label="Name">{reservation.customer.name}</SummaryRow>
          <SummaryRow label="Email">{reservation.customer.email}</SummaryRow>
        </Stack>
      </Paper>

      {status === 'HELD' && (
        <Stack spacing={2}>
          <Alert severity="info">
            Time left to confirm:{' '}
            <Box component="strong" role="timer">
              {formatCountdown(remainingMs)}
            </Box>{' '}
            (hold expires at {formatTime(reservation.expiresAt)})
          </Alert>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Button
              variant="contained"
              disabled={busy}
              onClick={() => {
                cancelState.reset()
                confirm(reservation.id)
              }}
            >
              {confirmState.isLoading ? 'Confirming…' : 'Confirm Order'}
            </Button>
            <Button
              variant="outlined"
              color="error"
              disabled={busy}
              onClick={() => setAskingToCancel(true)}
            >
              {cancelState.isLoading ? 'Cancelling…' : 'Cancel'}
            </Button>
          </Stack>
          {/* Inside the HELD view, so it closes on its own if the hold expires. */}
          <CancelReservationDialog
            open={askingToCancel}
            reservation={reservation}
            onKeep={() => setAskingToCancel(false)}
            onCancel={() => {
              setAskingToCancel(false)
              confirmState.reset()
              cancel(reservation.id)
            }}
          />
        </Stack>
      )}

      {status === 'CONFIRMED' && order && (
        <Alert severity="success">
          Order confirmed. Order ID: <strong>{order.id}</strong> · Status:{' '}
          {STATUS_CHIP[order.status].label}
        </Alert>
      )}

      {status === 'EXPIRED' && (
        <ClosedHold
          message="This hold has expired and the tickets were released."
          eventPath={eventPath}
        />
      )}

      {status === 'CANCELLED' && (
        <ClosedHold
          message="This reservation was cancelled and the tickets were released."
          eventPath={eventPath}
        />
      )}

      {showActionError && <Alert severity="error">{actionError.message}</Alert>}
    </Stack>
  )
}

function SummaryRow({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <Stack direction="row" spacing={2}>
      <Typography component="dt" color="text.secondary" sx={{ minWidth: 130 }}>
        {label}
      </Typography>
      {/* A flex item won't shrink below its longest word by default, and an email has no
          spaces: without this, a long one runs past the card on a phone. */}
      <Typography
        component="dd"
        sx={{ m: 0, minWidth: 0, overflowWrap: 'anywhere' }}
      >
        {children}
      </Typography>
    </Stack>
  )
}

function ClosedHold({
  message,
  eventPath,
}: {
  message: string
  eventPath: string
}) {
  return (
    <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Alert severity="warning" sx={{ alignSelf: 'stretch' }}>
        {message}
      </Alert>
      <Button component={RouterLink} to={eventPath} variant="contained">
        Back to event
      </Button>
    </Stack>
  )
}
