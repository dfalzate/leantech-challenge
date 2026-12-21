import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material'
import type { ReservationDto } from '../../../api/types.ts'

interface CancelReservationDialogProps {
  open: boolean
  reservation: ReservationDto
  onKeep: () => void
  onCancel: () => void
}

/**
 * Asks before releasing a hold: cancelling can't be undone, and the tickets
 * may be taken by someone else right after.
 */
export function CancelReservationDialog({
  open,
  reservation,
  onKeep,
  onCancel,
}: CancelReservationDialogProps) {
  const tickets = reservation.quantity === 1 ? 'ticket' : 'tickets'

  return (
    <Dialog
      open={open}
      onClose={onKeep}
      aria-labelledby="cancel-reservation-title"
      aria-describedby="cancel-reservation-description"
    >
      <DialogTitle id="cancel-reservation-title">
        Cancel this reservation?
      </DialogTitle>
      <DialogContent>
        <DialogContentText id="cancel-reservation-description">
          Your {reservation.quantity} {reservation.tier.name} {tickets} for{' '}
          {reservation.event.name} will be released. This can't be undone.
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onKeep} autoFocus>
          Keep reservation
        </Button>
        <Button color="error" onClick={onCancel}>
          Cancel reservation
        </Button>
      </DialogActions>
    </Dialog>
  )
}
