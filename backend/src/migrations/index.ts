import { InitialSchema1797713077858 } from './1797713077858-InitialSchema.ts'
import { ReservationStateConstraints1797716761203 } from './1797716761203-ReservationStateConstraints.ts'
import { ReservationIdempotencyKey1797863830396 } from './1797863830396-ReservationIdempotencyKey.ts'

/** Every migration, in order. Listed explicitly so tests (TS) and dist (JS) load the same set. */
export const migrations = [
  InitialSchema1797713077858,
  ReservationStateConstraints1797716761203,
  ReservationIdempotencyKey1797863830396,
]
