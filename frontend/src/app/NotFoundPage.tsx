import { Button, Stack, Typography } from '@mui/material'
import { Link as RouterLink } from 'react-router'

export function NotFoundPage() {
  return (
    <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Typography variant="h4" component="h1">
        Page not found
      </Typography>
      <Typography>The page you are looking for does not exist.</Typography>
      <Button component={RouterLink} to="/" variant="contained">
        Back to events
      </Button>
    </Stack>
  )
}
