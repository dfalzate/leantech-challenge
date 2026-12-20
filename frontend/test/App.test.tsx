import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { describe, expect, it } from 'vitest'
import App from '#src/App.tsx'
import { makeStore } from '#src/app/store.ts'

describe('App', () => {
  it('starts on the events list inside the app layout', () => {
    render(
      <Provider store={makeStore()}>
        <App />
      </Provider>,
    )

    expect(
      screen.getByRole('link', { name: 'Ticket Reservation' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Events' }),
    ).toBeInTheDocument()
  })
})
