import { parseIdOr404 } from '../../../shared/http/parse-id.ts'

export function parseEventId(value: unknown): string {
  return parseIdOr404(value, 'EVENT_NOT_FOUND', 'Event not found')
}
