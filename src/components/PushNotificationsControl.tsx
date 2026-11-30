import type * as React from 'react'
import { useState } from 'react'
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive'
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone'
import NotificationsOffIcon from '@mui/icons-material/NotificationsOff'
import { Alert, Box, Button, Chip, Snackbar, Stack, Typography } from '@mui/material'

import { useStaffPushNotifications } from '../hooks/useStaffPushNotifications'
import { useLocale } from '../i18n'

export type PushNotificationsControlProps = {
  enabled: boolean
  onOpenBookingsClick: () => void
}

export const PushNotificationsControl: React.FunctionComponent<PushNotificationsControlProps> = ({
  enabled,
  onOpenBookingsClick,
}) => {
  const { t } = useLocale()
  const [dismissedPrompt, setDismissedPrompt] = useState(false)
  const push = useStaffPushNotifications(enabled)

  if (!enabled || !push.supported) {
    return null
  }

  return (
    <>
      {push.permission === 'default' && !dismissedPrompt ? (
        <Alert
          severity="info"
          icon={<NotificationsNoneIcon fontSize="small" />}
          sx={{ mb: 2, alignItems: 'center' }}
          action={
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Button
                size="small"
                variant="contained"
                onClick={push.enableNotifications}
                disabled={push.isEnabling}
              >
                {push.isEnabling ? t('push.enabling') : t('push.enableButton')}
              </Button>
              <Button size="small" color="inherit" onClick={() => setDismissedPrompt(true)}>
                {t('push.later')}
              </Button>
            </Stack>
          }
        >
          {t('push.promptText')}
        </Alert>
      ) : null}

      {push.error ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t('push.error')}
        </Alert>
      ) : null}

      {push.permission === 'denied' ? (
        <Box sx={{ mb: 1.5, display: 'flex', justifyContent: 'flex-end' }}>
          <Chip
            size="small"
            variant="outlined"
            icon={<NotificationsOffIcon fontSize="small" />}
            label={t('push.blocked')}
          />
        </Box>
      ) : null}

      {push.permission === 'granted' ? (
        <Box sx={{ mb: 1.5, display: 'flex', justifyContent: 'flex-end' }}>
          <Chip
            size="small"
            color="success"
            variant="outlined"
            icon={<NotificationsActiveIcon fontSize="small" />}
            label={t('push.active')}
          />
        </Box>
      ) : null}

      <Snackbar
        open={push.latestMessage !== null}
        autoHideDuration={8000}
        onClose={push.dismissMessage}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Alert
          severity="info"
          variant="filled"
          onClose={push.dismissMessage}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                push.dismissMessage()
                onOpenBookingsClick()
              }}
            >
              {t('push.viewBookings')}
            </Button>
          }
        >
          {push.latestMessage ? (
            <Box>
              <Typography variant="subtitle2" component="div" sx={{ fontWeight: 700 }}>
                {push.latestMessage.title}
              </Typography>
              {push.latestMessage.body ? (
                <Typography variant="body2" component="div">
                  {push.latestMessage.body}
                </Typography>
              ) : null}
            </Box>
          ) : null}
        </Alert>
      </Snackbar>
    </>
  )
}
