import { AppBar, Container, Link, Toolbar } from '@mui/material'
import { Outlet, Link as RouterLink } from 'react-router'

export function AppLayout() {
  return (
    <>
      <AppBar position="static">
        <Toolbar>
          <Link
            component={RouterLink}
            to="/"
            variant="h6"
            color="inherit"
            underline="none"
          >
            Ticket Reservation
          </Link>
        </Toolbar>
      </AppBar>
      <Container component="main" maxWidth="lg" sx={{ py: { xs: 2, sm: 4 } }}>
        <Outlet />
      </Container>
    </>
  )
}
