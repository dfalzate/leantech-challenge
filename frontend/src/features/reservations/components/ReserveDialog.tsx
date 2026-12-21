import { zodResolver } from '@hookform/resolvers/zod'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { useMemo, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { useCreateReservationMutation } from '../../../api/api.ts'
import { type ApiErrorInfo, getApiError } from '../../../api/errors.ts'
import { newIdempotencyKey } from '../../../api/idempotencyKey.ts'
import type { TierDto } from '../../../api/types.ts'
import { formatPrice } from '../../../lib/format.ts'
import {
  makeReservationSchema,
  type ReservationFormValues,
} from '../validation/reservationSchema.ts'

interface ReserveDialogProps {
  eventId: string
  /** Latest tier data: its `available` caps the quantity. */
  tier: TierDto
  onClose: () => void
}

const FORM_FIELDS: ReadonlyArray<keyof ReservationFormValues> = [
  'quantity',
  'customerName',
  'customerEmail',
]

function isFormField(field: string): field is keyof ReservationFormValues {
  return (FORM_FIELDS as readonly string[]).includes(field)
}

function conflictMessage(error: ApiErrorInfo): string {
  if (error.code === 'IDEMPOTENCY_KEY_REUSED') {
    return 'This reservation was already sent with other details. Press Reserve to send it again.'
  }
  if (error.details && 'available' in error.details) {
    const { available, requested } = error.details
    return `Not enough tickets: only ${available} left, you asked for ${requested}.`
  }
  return error.message
}

export function ReserveDialog({ eventId, tier, onClose }: ReserveDialogProps) {
  const theme = useTheme()
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'))
  const navigate = useNavigate()
  const [createReservation, { isLoading }] = useCreateReservationMutation()
  const [formError, setFormError] = useState<string | null>(null)
  // The last request sent and its Idempotency-Key. Re-sending the same body
  // reuses the key, so a retry after a lost response gets the hold that was
  // already made instead of a second one; any change gets a new key.
  const lastAttempt = useRef<{ body: string; key: string } | null>(null)

  const schema = useMemo(
    () => makeReservationSchema(tier.available),
    [tier.available],
  )
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<ReservationFormValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: { quantity: 1, customerName: '', customerEmail: '' },
  })

  // A 409 can leave the tier empty while the dialog is open.
  const soldOut = tier.available === 0
  const quantity = useWatch({ control, name: 'quantity' })
  const total =
    Number.isInteger(quantity) && quantity > 0
      ? formatPrice(tier.priceCents * quantity)
      : null

  const onSubmit = async (values: ReservationFormValues) => {
    setFormError(null)
    const request = { eventId, tierId: tier.id, ...values }
    const body = JSON.stringify(request)
    const attempt =
      lastAttempt.current?.body === body
        ? lastAttempt.current
        : { body, key: newIdempotencyKey() }
    lastAttempt.current = attempt
    const result = await createReservation({
      ...request,
      idempotencyKey: attempt.key,
    })

    if (result.error === undefined) {
      navigate(`/reservations/${result.data.id}`)
      return
    }
    // A 4xx is a definitive answer and created nothing, so the next try is a
    // new request. After a network error or a 5xx the hold may exist: keep
    // the key, and a re-send returns it.
    if (
      'status' in result.error &&
      typeof result.error.status === 'number' &&
      result.error.status < 500
    ) {
      lastAttempt.current = null
    }

    const error = getApiError(result.error)
    if (error.code === 'VALIDATION_ERROR' && error.fields) {
      // Field names match the request body, so server messages map 1:1.
      const unmapped: string[] = []
      for (const [field, message] of Object.entries(error.fields)) {
        if (isFormField(field)) {
          setError(field, { type: 'server', message })
        } else {
          unmapped.push(message)
        }
      }
      if (unmapped.length > 0) setFormError(unmapped.join(' '))
      return
    }
    // A 409 also refetches the event (see api.ts), so `tier.available`
    // and the quantity cap update while the dialog stays open.
    setFormError(conflictMessage(error))
  }

  return (
    <Dialog
      open
      fullScreen={fullScreen}
      fullWidth
      maxWidth="xs"
      onClose={isLoading ? undefined : onClose}
      aria-labelledby="reserve-dialog-title"
    >
      {/* Wrapped so the handler, which reads the key ref, is built on submit, not during render. */}
      <form noValidate onSubmit={(event) => handleSubmit(onSubmit)(event)}>
        <DialogTitle id="reserve-dialog-title">Reserve {tier.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography color="text.secondary">
              {formatPrice(tier.priceCents)} per ticket ·{' '}
              {soldOut ? 'Sold out' : `${tier.available} available`}
            </Typography>
            {formError && <Alert severity="error">{formError}</Alert>}
            {soldOut && (
              <Alert severity="info">
                This tier just sold out. Choose another tier or try again later:
                tickets come back when holds expire.
              </Alert>
            )}
            <TextField
              label="Quantity"
              required
              type="number"
              {...register('quantity', { valueAsNumber: true })}
              error={Boolean(errors.quantity)}
              helperText={errors.quantity?.message}
              slotProps={{ htmlInput: { min: 1, max: tier.available } }}
            />
            <TextField
              label="Name"
              required
              autoComplete="name"
              {...register('customerName')}
              error={Boolean(errors.customerName)}
              helperText={errors.customerName?.message}
            />
            <TextField
              label="Email"
              required
              type="email"
              autoComplete="email"
              {...register('customerEmail')}
              error={Boolean(errors.customerEmail)}
              helperText={errors.customerEmail?.message}
            />
            {total && <Typography>Total: {total}</Typography>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={isLoading || soldOut}
          >
            {isLoading ? 'Reserving…' : 'Reserve'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
