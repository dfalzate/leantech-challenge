import { useLocation } from 'react-router'

/** Shows where the app navigated to, so tests can assert redirects. */
export function CurrentLocation() {
  const { pathname } = useLocation()
  return <p data-testid="current-location">{pathname}</p>
}
