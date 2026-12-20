// Fixed locale and an explicit UTC zone: the model stores no venue time zone,
// so showing UTC keeps every viewer (and every test machine) on the same text.
const eventDateFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
  timeZoneName: 'short',
})

/** `2026-10-10T18:00:00.000Z` → `Sat, Oct 10, 2026, 6:00 PM UTC`. */
export function formatEventDate(iso: string): string {
  return eventDateFormat.format(new Date(iso))
}

const priceFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

/** Integer cents from the API → `$45.00`. Display only: never do math on the result. */
export function formatPrice(cents: number): string {
  return priceFormat.format(cents / 100)
}

// The hold is relative to "now", so its expiry is shown in the viewer's zone.
const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
})

/** ISO instant → local wall-clock time, e.g. `6:02:15 PM`. */
export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso))
}

/** Milliseconds left → `mm:ss`, rounding up so `00:00` only shows at the end. */
export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
