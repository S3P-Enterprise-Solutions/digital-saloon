import { useCallback, useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import {
  getBrowserNotificationPermission,
  isPushEnvironmentSupported,
  subscribeForegroundPushMessages,
  syncCurrentPushToken,
  type ForegroundPushMessage,
} from '../data/pushNotificationsApi'
import { useLocale } from '../i18n'
import { queryKeyOf } from './queryKeys'

export type StaffPushState = {
  supported: boolean
  permission: NotificationPermission | 'unsupported'
  isEnabling: boolean
  error: boolean
  latestMessage: ForegroundPushMessage | null
  enableNotifications: () => void
  dismissMessage: () => void
}

/**
 * Manages browser Web Push registration for signed-in staff (admins & employees),
 * listens for foreground notifications, and refreshes open reservation queries.
 */
export function useStaffPushNotifications(enabled: boolean): StaffPushState {
  const { locale } = useLocale()
  const queryClient = useQueryClient()
  const supported = isPushEnvironmentSupported()
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission(),
  )
  const [latestMessage, setLatestMessage] = useState<ForegroundPushMessage | null>(null)

  const registerMutation = useMutation({
    mutationFn: async () => {
      if (!supported) return null
      const result =
        window.Notification.permission === 'granted'
          ? 'granted'
          : await window.Notification.requestPermission()
      setPermission(result)
      if (result !== 'granted') return null
      return syncCurrentPushToken(locale)
    },
  })

  // Silently keep token + locale synced when permission is already granted.
  useEffect(() => {
    if (!enabled || !supported) return
    if (window.Notification.permission !== 'granted') return
    void syncCurrentPushToken(locale).catch(() => {
      // Non-blocking background sync.
    })
  }, [enabled, supported, locale])

  // Subscribe to foreground push messages and refresh open booking views.
  useEffect(() => {
    if (!enabled || !supported) return
    return subscribeForegroundPushMessages((message) => {
      setLatestMessage(message)
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('adminReservations') })
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('adminReservation') })
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('myEmployeeReservations') })
    })
  }, [enabled, supported, queryClient])

  const enableNotifications = useCallback(() => {
    registerMutation.mutate()
  }, [registerMutation])

  const dismissMessage = useCallback(() => {
    setLatestMessage(null)
  }, [])

  return {
    supported,
    permission,
    isEnabling: registerMutation.isPending,
    error: registerMutation.isError,
    latestMessage,
    enableNotifications,
    dismissMessage,
  }
}
