/** The event columns of a row from `eventsQuery`. */
export interface EventColumns {
  event_id: string
  event_name: string
  starts_at: Date
  location: string
  description: string
}

/** One row per tier; an event without tiers comes back as one row with every tier column NULL. */
export type EventTierRow = EventColumns &
  (
    | {
        tier_id: string
        tier_name: string
        price_cents: number
        capacity: number
        available: number
      }
    | {
        tier_id: null
        tier_name: null
        price_cents: null
        capacity: null
        available: null
      }
  )
