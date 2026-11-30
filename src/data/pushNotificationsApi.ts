import { httpsCallable } from 'firebase/functions'

import {
  firebaseFunctions,
  firebaseVapidKey,
  getFirebaseMessaging,
  usesEmulators,
} from '../firebase'
import type { Locale } from '../i18n/types'

export type ForegroundPushMessage = {
  id: string
  title: string
  body: string
  link: string
}

export const PUSH_TOKEN_STORAGE_KEY = 'salonflow.pushToken'

export function isPushEnvironmentSupported(): boolean {
  if (typeof window === 'undefined') return false
  if (usesEmulators || !firebaseVapidKey) return false
  return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isPushEnvironmentSupported()) return 'unsupported'
  return window.Notification.permission
}

function readStoredPushToken(): string | null {
  try {
    const raw = window.localStorage.getItem(PUSH_TOKEN_STORAGE_KEY)
    return raw && raw.trim().length > 0 ? raw.trim() : null
  } catch {
    return null
  }
}

function writeStoredPushToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(PUSH_TOKEN_STORAGE_KEY, token)
    } else {
      window.localStorage.removeItem(PUSH_TOKEN_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export async function registerPushTokenCallable(input: {
  token: string
  locale: Locale
}): Promise<void> {
  const callable = httpsCallable<{ token: string; locale: Locale }, { ok: true }>(
    firebaseFunctions,
    'registerPushToken',
  )
  await callable(input)
}

export async function unregisterPushTokenCallable(token: string): Promise<void> {
  const callable = httpsCallable<{ token: string }, { ok: true }>(
    firebaseFunctions,
    'unregisterPushToken',
  )
  await callable({ token })
}

/**
 * Registers the service worker, obtains an FCM Web Push token, and saves it on the server.
 * Caller must ensure `Notification.permission === 'granted'`.
 */
export async function syncCurrentPushToken(locale: Locale): Promise<string | null> {
  if (!isPushEnvironmentSupported()) return null
  if (window.Notification.permission !== 'granted') return null

  const messaging = await getFirebaseMessaging()
  if (!messaging) return null

  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
    scope: '/',
  })
  const { getToken } = await import('firebase/messaging')
  const token = await getToken(messaging, {
    vapidKey: firebaseVapidKey,
    serviceWorkerRegistration: registration,
  })
  if (!token) return null

  await registerPushTokenCallable({ token, locale })
  writeStoredPushToken(token)
  return token
}

/** Best-effort token cleanup on staff sign-out so shared devices stop receiving pushes. */
export async function unregisterStoredPushToken(): Promise<void> {
  if (typeof window === 'undefined') return
  const token = readStoredPushToken()
  if (!token) return
  writeStoredPushToken(null)
  try {
    await unregisterPushTokenCallable(token)
  } catch {
    // Non-blocking on sign-out.
  }
}

type ServiceWorkerPushPayload = {
  type?: unknown
  title?: unknown
  body?: unknown
  link?: unknown
  reservationId?: unknown
}

export function parseServiceWorkerPushMessage(data: unknown): ForegroundPushMessage | null {
  if (typeof data !== 'object' || data === null) return null
  const payload = data as ServiceWorkerPushPayload
  if (payload.type !== 'STAFF_PUSH_NOTIFICATION') return null
  const title = typeof payload.title === 'string' ? payload.title.trim() : ''
  const body = typeof payload.body === 'string' ? payload.body.trim() : ''
  if (!title && !body) return null
  const link = typeof payload.link === 'string' && payload.link.trim() ? payload.link.trim() : ''
  const id =
    typeof payload.reservationId === 'string' && payload.reservationId.trim()
      ? `${payload.reservationId}-${Date.now()}`
      : `push-${Date.now()}`
  return { id, title: title || 'SalonFlow', body, link }
}

/**
 * Subscribes to foreground push messages from both the service worker `postMessage` bridge
 * and Firebase Messaging's `onMessage` callback.
 */
export function subscribeForegroundPushMessages(
  onReceive: (message: ForegroundPushMessage) => void,
): () => void {
  if (!isPushEnvironmentSupported()) return () => {}

  let disposed = false
  let unsubscribeFcm: (() => void) | null = null

  const handleSwMessage = (event: MessageEvent): void => {
    const parsed = parseServiceWorkerPushMessage(event.data)
    if (parsed) {
      onReceive(parsed)
    }
  }

  navigator.serviceWorker.addEventListener('message', handleSwMessage)

  void getFirebaseMessaging().then(async (messaging) => {
    if (disposed || !messaging) return
    const { onMessage } = await import('firebase/messaging')
    if (disposed) return
    unsubscribeFcm = onMessage(messaging, (payload) => {
      const title =
        payload.data?.title?.trim() || payload.notification?.title?.trim() || 'SalonFlow'
      const body = payload.data?.body?.trim() || payload.notification?.body?.trim() || ''
      if (!title && !body) return
      const link = payload.data?.link?.trim() || ''
      const reservationId = payload.data?.reservationId?.trim() || ''
      onReceive({
        id: reservationId ? `${reservationId}-${Date.now()}` : `push-${Date.now()}`,
        title,
        body,
        link,
      })
    })
  })

  return () => {
    disposed = true
    navigator.serviceWorker.removeEventListener('message', handleSwMessage)
    if (unsubscribeFcm) {
      unsubscribeFcm()
    }
  }
}
