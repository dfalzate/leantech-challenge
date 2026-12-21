import {
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material'
import { Link as RouterLink } from 'react-router'
import type { EventDto } from '../../../api/types.ts'
import { formatEventDate } from '../../../lib/format.ts'
import { totalAvailable } from '../utils/eventAvailability.ts'

interface EventCardProps {
  event: EventDto
}

export function EventCard({ event }: EventCardProps) {
  const available = totalAvailable(event)

  return (
    <Card variant="outlined" sx={{ height: '100%' }}>
      <CardActionArea
        component={RouterLink}
        to={`/events/${event.id}`}
        sx={{ height: '100%' }}
      >
        <CardContent>
          <Stack spacing={1}>
            <Typography variant="h6" component="h2">
              {event.name}
            </Typography>
            <Typography color="text.secondary">
              {formatEventDate(event.startsAt)}
            </Typography>
            <Typography color="text.secondary">{event.location}</Typography>
            {available > 0 ? (
              <Typography>{available} tickets available</Typography>
            ) : (
              <Chip
                label="Sold out"
                color="default"
                sx={{ alignSelf: 'flex-start' }}
              />
            )}
          </Stack>
        </CardContent>
      </CardActionArea>
    </Card>
  )
}
