/** One ticket tier with its live availability. Mirrors `TierDto` in frontend/src/api/types.ts. */
export interface TierDto {
  id: string
  name: string
  priceCents: number
  capacity: number
  available: number
}

/** GET /events (array) and GET /events/:id. Mirrors `EventDto` in frontend/src/api/types.ts. */
export interface EventDto {
  id: string
  name: string
  startsAt: string
  location: string
  description: string
  tiers: TierDto[]
}
