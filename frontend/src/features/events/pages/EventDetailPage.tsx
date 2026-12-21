import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Stack,
  Typography,
} from '@mui/material'
import { useState } from 'react'
import { Link as RouterLink, useParams } from 'react-router'
import { useGetEventQuery } from '../../../api/api.ts'
import { getApiError } from '../../../api/errors.ts'
import { RefreshErrorAlert } from '../../../app/RefreshErrorAlert.tsx'
import type { EventDto, TierDto } from '../../../api/types.ts'
import { formatEventDate, formatPrice } from '../../../lib/format.ts'
import { ReserveDialog } from '../../reservations/components/ReserveDialog.tsx'

export function EventDetailPage() {
  const { id = '' } = useParams()
  // Always refetch on entry: availability shown from an old cache entry
  // would invite reservations that the backend then rejects.
  const {
    data: event,
    error,
    isLoading,
    refetch,
  } = useGetEventQuery(id, { refetchOnMountOrArgChange: true })

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress aria-label="Loading event" />
      </Box>
    )
  }

  // A failed refetch (e.g. after reserving while the backend is down) keeps
  // the event on screen, and with it an open reserve dialog and its values.
  if (error && !event) {
    const apiError = getApiError(error)
    if (apiError.status === 404) {
      return (
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Typography variant="h4" component="h1">
            Event not found
          </Typography>
          <Typography>This event does not exist or was removed.</Typography>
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

  if (!event) return null

  return (
    <Stack spacing={2}>
      {error && (
        <RefreshErrorAlert
          subject="the event"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <EventDetail event={event} />
    </Stack>
  )
}

function EventDetail({ event }: { event: EventDto }) {
  const [selectedTierId, setSelectedTierId] = useState<string | null>(null)
  // Read from the latest event data so a refetch (e.g. after a 409)
  // updates the open dialog's availability and quantity cap.
  const selectedTier = event.tiers.find((tier) => tier.id === selectedTierId)

  return (
    <Stack spacing={3}>
      <Stack spacing={1}>
        <Typography variant="h4" component="h1">
          {event.name}
        </Typography>
        <Typography color="text.secondary">
          {formatEventDate(event.startsAt)} · {event.location}
        </Typography>
        <Typography>{event.description}</Typography>
      </Stack>

      <Stack spacing={2}>
        {event.tiers.map((tier) => (
          <TierRow
            key={tier.id}
            tier={tier}
            onReserve={() => setSelectedTierId(tier.id)}
          />
        ))}
      </Stack>

      {selectedTier && (
        <ReserveDialog
          eventId={event.id}
          tier={selectedTier}
          onClose={() => setSelectedTierId(null)}
        />
      )}
    </Stack>
  )
}

function TierRow({
  tier,
  onReserve,
}: {
  tier: TierDto
  onReserve: () => void
}) {
  const soldOut = tier.available === 0

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
      >
        <Box>
          <Typography variant="h6" component="h2">
            {tier.name}
          </Typography>
          <Typography>{formatPrice(tier.priceCents)}</Typography>
          <Typography color={soldOut ? 'error' : 'text.secondary'}>
            {soldOut ? 'Sold out' : `${tier.available} available`}
          </Typography>
        </Box>
        <Button
          variant="contained"
          onClick={onReserve}
          disabled={soldOut}
          aria-label={`Reserve ${tier.name}`}
        >
          Reserve
        </Button>
      </Stack>
    </Paper>
  )
}
