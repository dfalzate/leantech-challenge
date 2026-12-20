import { Button, Container, Stack, Typography } from '@mui/material'
import { Link as RouterLink } from 'react-router'

/** Shown when a route throws while rendering, instead of React Router's default screen. */
export function RouteErrorPage() {
  return (
    <Container component="main" maxWidth="sm" sx={{ py: 4 }}>
      <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
        <Typography variant="h4" component="h1">
          Something went wrong
        </Typography>
        <Typography>
          An unexpected error occurred. Please go back and try again.
        </Typography>
        <Button component={RouterLink} to="/" variant="contained">
          Back to events
        </Button>
      </Stack>
    </Container>
  )
}
