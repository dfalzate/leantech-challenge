import { ThemeProvider } from '@mui/material'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import {
  createMemoryRouter,
  type RouteObject,
  RouterProvider,
} from 'react-router'
import { type AppStore, makeStore } from '#src/app/store.ts'
import { theme } from '#src/app/theme.ts'
import { CurrentLocation } from './CurrentLocation.tsx'

interface RouterOptions {
  /** Initial URL, e.g. `/events/evt-comedy`. */
  route?: string
  store?: AppStore
}

interface RenderOptions extends RouterOptions {
  /** Route pattern the element is mounted on, e.g. `/events/:id`. */
  path?: string
}

/** Renders a route table with the real store and theme; the API is MSW. */
export function renderRoutes(
  routes: RouteObject[],
  { route = '/', store = makeStore() }: RouterOptions = {},
) {
  const router = createMemoryRouter(routes, { initialEntries: [route] })

  return {
    store,
    router,
    ...render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <RouterProvider router={router} />
        </ThemeProvider>
      </Provider>,
    ),
  }
}

/**
 * Renders one element on `path`. Any other URL shows the current pathname,
 * so tests can assert where the element navigated to.
 */
export function renderWithProviders(
  ui: ReactElement,
  { path = '/', route = path, store }: RenderOptions = {},
) {
  return renderRoutes(
    [
      { path, element: ui },
      { path: '*', element: <CurrentLocation /> },
    ],
    { route, store },
  )
}
