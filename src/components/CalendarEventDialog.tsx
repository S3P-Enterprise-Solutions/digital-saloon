import type * as React from 'react'
import { useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  Typography,
} from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'

import type { BlockedSlotWithId } from '../data/blockedSlots'
import { formatViennaDateTime, formatViennaTime } from '../data/dateFormat'
import { durationMinutesBetween } from '../data/reservationsList'
import { formatBookedTime } from '../data/weekPlanner'
import { useLocale } from '../i18n'

export type CalendarEventDialogProps = {
  slot: BlockedSlotWithId | null
  busy: boolean
  error: string | null
  deleteBusy?: boolean
  deleteError?: string | null
  onClose: () => void
  onTogglePrivacy?: (slotId: string, isPrivate: boolean) => void
  onDelete?: (slotId: string) => Promise<void>
  onClearDeleteError?: () => void
}

export const CalendarEventDialog: React.FunctionComponent<CalendarEventDialogProps> = ({
  slot,
  busy,
  error,
  deleteBusy = false,
  deleteError = null,
  onClose,
  onTogglePrivacy,
  onDelete,
  onClearDeleteError,
}) => {
  const { t, intlLocale } = useLocale()
  const [confirmingSlotId, setConfirmingSlotId] = useState<string | null>(null)
  if (!slot) return null

  const anyBusy = busy || deleteBusy
  const confirmingDelete = confirmingSlotId === slot.id
  const canDelete = Boolean(slot.canDelete && onDelete)
  const isPrivate = Boolean(slot.isPrivate)
  const isRedacted = Boolean(slot.redacted)
  const displayTitle = isRedacted
    ? t('admin.googleCalendarPrivateLabel')
    : slot.title || slot.reason || t('admin.googleCalendarEventFallback')
  const durationMinutes = durationMinutesBetween(slot.startAt, slot.endAt)

  const handleClose = () => {
    if (anyBusy) return
    setConfirmingSlotId(null)
    onClearDeleteError?.()
    onClose()
  }

  return (
    <Dialog
      open
      onClose={handleClose}
      maxWidth="xs"
      fullWidth
      aria-labelledby="calendar-event-dialog-title"
    >
      <DialogTitle id="calendar-event-dialog-title">{displayTitle}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: 0.5 }}>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
            <Chip size="small" label={t('admin.googleCalendarEventFallback')} variant="outlined" />
            {isPrivate ? (
              <Chip
                size="small"
                icon={<LockOutlinedIcon />}
                label={t('admin.googleCalendarPrivateLabel')}
                color="default"
              />
            ) : null}
          </Stack>

          <Typography variant="body2">
            {formatViennaDateTime(slot.startAt, intlLocale)} –{' '}
            {formatViennaTime(slot.endAt, intlLocale)}
          </Typography>

          {durationMinutes > 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t('admin.googleCalendarEventDuration', {
                duration: formatBookedTime(durationMinutes),
              })}
            </Typography>
          ) : null}

          {!isRedacted && slot.description ? (
            <Stack spacing={0.5}>
              <Typography variant="caption" color="text.secondary">
                {t('admin.googleCalendarEventDescription')}
              </Typography>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                {slot.description}
              </Typography>
            </Stack>
          ) : null}

          {slot.canTogglePrivacy && onTogglePrivacy ? (
            <Stack spacing={0.25} sx={{ pt: 1 }}>
              <FormControlLabel
                control={
                  <Switch
                    checked={isPrivate}
                    disabled={anyBusy}
                    onChange={(event) => {
                      onTogglePrivacy(slot.id, event.target.checked)
                    }}
                  />
                }
                label={t('admin.googleCalendarPrivateToggle')}
              />
              <Typography variant="caption" color="text.secondary">
                {t('admin.googleCalendarPrivateHint')}
              </Typography>
            </Stack>
          ) : null}

          {confirmingDelete ? (
            <Alert severity="warning">{t('admin.googleCalendarDeleteConfirm')}</Alert>
          ) : null}

          {error ? <Alert severity="error">{error}</Alert> : null}
          {deleteError ? <Alert severity="error">{deleteError}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, justifyContent: 'space-between' }}>
        {confirmingDelete && onDelete ? (
          <>
            <Button
              disabled={anyBusy}
              onClick={() => {
                setConfirmingSlotId(null)
                onClearDeleteError?.()
              }}
            >
              {t('admin.dialogDismiss')}
            </Button>
            <Button
              color="error"
              variant="contained"
              disabled={anyBusy}
              onClick={() => {
                void onDelete(slot.id).then(
                  () => {
                    setConfirmingSlotId(null)
                    onClose()
                  },
                  () => {
                    // Error is surfaced inside the dialog via `deleteError`.
                  },
                )
              }}
            >
              {t('admin.googleCalendarDeleteConfirmAction')}
            </Button>
          </>
        ) : (
          <>
            {canDelete ? (
              <Button
                color="error"
                startIcon={<DeleteOutlinedIcon />}
                disabled={anyBusy}
                onClick={() => {
                  onClearDeleteError?.()
                  setConfirmingSlotId(slot.id)
                }}
              >
                {t('admin.googleCalendarDelete')}
              </Button>
            ) : (
              <Box />
            )}
            <Button disabled={anyBusy} onClick={handleClose}>
              {t('admin.googleCalendarClose')}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  )
}
