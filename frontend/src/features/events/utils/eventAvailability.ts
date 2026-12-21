import type { EventDto } from '../../../api/types.ts'

/** Tickets still available across all tiers, as reported by the API. */
export function totalAvailable(event: EventDto): number {
  return event.tiers.reduce((sum, tier) => sum + tier.available, 0)
}
