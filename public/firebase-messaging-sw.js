/* eslint-disable no-restricted-globals */
/**
 * Web Push Service Worker for SalonFlow staff notifications (FCM).
 * Handles background OS notifications, foreground client forwarding, and click deep-links.
 */

function isSafeIconPath(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
}

self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload = {}
  try {
    payload = event.data.json()
  } catch {
    payload = { notification: { title: 'SalonFlow', body: event.data.text() } }
  }

  const notification = payload.notification || {}
  const data = payload.data || {}
  const fcmOptions = payload.fcmOptions || {}

  const title = data.title || notification.title || 'SalonFlow'
  const body = data.body || notification.body || ''
  const link = data.link || fcmOptions.link || '/admin'
  const swIcon = new URL(self.location.href).searchParams.get('icon')
  const icon =
    (isSafeIconPath(data.icon) ? data.icon : null) ||
    (isSafeIconPath(notification.icon) ? notification.icon : null) ||
    (isSafeIconPath(swIcon) ? swIcon : null) ||
    '/favicon.svg'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const visibleClients = clients.filter((client) => client.visibilityState === 'visible')
      if (visibleClients.length > 0) {
        for (const client of visibleClients) {
          client.postMessage({
            type: 'STAFF_PUSH_NOTIFICATION',
            title,
            body,
            link,
            kind: data.kind || null,
            reservationId: data.reservationId || null,
          })
        }
        return
      }

      return self.registration.showNotification(title, {
        body,
        icon,
        tag: data.reservationId ? `reservation-${data.reservationId}` : undefined,
        data: { link },
      })
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const rawLink =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.link === 'string'
      ? event.notification.data.link
      : '/admin'
  const targetUrl = new URL(rawLink, self.location.origin).href

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if ('navigate' in client && client.url !== targetUrl) {
            return client.navigate(targetUrl).then(() => client.focus())
          }
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})
