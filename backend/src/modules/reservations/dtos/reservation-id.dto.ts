import { parseIdOr404 } from '../../../shared/http/parse-id.ts'

export function parseReservationId(value: unknown): string {
  return parseIdOr404(value, 'RESERVATION_NOT_FOUND', 'Reservation not found')
}
