import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Grid,
  Stack,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useGetEventsQuery } from '../../../api/api.ts'
import { getApiError } from '../../../api/errors.ts'
import { RefreshErrorAlert } from '../../../app/RefreshErrorAlert.tsx'
import { EventCard } from '../components/EventCard.tsx'

export function EventsListPage() {
  // Refetch on every visit: coming back from an event page must not show
  // availability from a cache entry that predates other customers' holds.
  const {
    data: events,
    error,
    isLoading,
    refetch,
  } = useGetEventsQuery(undefined, { refetchOnMountOrArgChange: true })

  let content: ReactNode
  if (isLoading) {
    content = (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress aria-label="Loading events" />
      </Box>
    )
  } else if (error && !events) {
    content = (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={() => refetch()}>
            Retry
          </Button>
        }
      >
        {getApiError(error).message}
      </Alert>
    )
  } else if (!events || events.length === 0) {
    content = (
      <Typography color="text.secondary">
        No events available right now.
      </Typography>
    )
  } else {
    content = (
      <Grid container spacing={2}>
        {events.map((event) => (
          <Grid key={event.id} size={{ xs: 12, sm: 6, md: 4 }}>
            <EventCard event={event} />
          </Grid>
        ))}
      </Grid>
    )
  }

  return (
    <Stack spacing={3}>
      <Typography variant="h4" component="h1">
        Events
      </Typography>
      {error && events && (
        <RefreshErrorAlert
          subject="the events"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {content}
    </Stack>
  )
}
