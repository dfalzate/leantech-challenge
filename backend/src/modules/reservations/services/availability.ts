/**
 * The one definition of "takes tickets from a tier", shared by the reserve check and the events
 * listing: confirmed sales and holds that have not expired. The `IN` is implied by the rest, but
 * written out so PostgreSQL can use the partial index `ix_reservations_tier_counted`.
 *
 * `clock` is a PostgreSQL time expression. `now()` (the default) is the start of the transaction,
 * which is right for a single-statement read; a statement that runs after waiting for a lock passes
 * `statement_timestamp()` so it judges expiry at the time it actually reads.
 */
export function countsAgainstCapacity(alias: string, clock = 'now()'): string {
  return `${alias}.status IN ('HELD', 'CONFIRMED')
    AND (${alias}.status = 'CONFIRMED' OR ${alias}.expires_at > ${clock})`
}
