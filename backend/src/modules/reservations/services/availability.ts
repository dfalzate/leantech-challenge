/**
 * The one definition of "takes tickets from a tier", shared by the reserve check and the events
 * listing: confirmed sales and holds that have not expired. The `IN` is implied by the rest, but
 * written out so PostgreSQL can use the partial index `ix_reservations_tier_counted`. `now()` is
 * the database clock, the single time reference.
 */
export function countsAgainstCapacity(alias: string): string {
  return `${alias}.status IN ('HELD', 'CONFIRMED')
    AND (${alias}.status = 'CONFIRMED' OR ${alias}.expires_at > now())`
}
