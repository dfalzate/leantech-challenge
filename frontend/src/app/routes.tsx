import type { RouteObject } from 'react-router'
import { EventDetailPage } from '../features/events/pages/EventDetailPage.tsx'
import { EventsListPage } from '../features/events/pages/EventsListPage.tsx'
import { ReservationPage } from '../features/reservations/pages/ReservationPage.tsx'
import { AppLayout } from './AppLayout.tsx'
import { NotFoundPage } from './NotFoundPage.tsx'
import { RouteErrorPage } from './RouteErrorPage.tsx'

// Exported as data so tests mount the real route table in a memory router.
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <EventsListPage /> },
      { path: 'events/:id', element: <EventDetailPage /> },
      { path: 'reservations/:id', element: <ReservationPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
