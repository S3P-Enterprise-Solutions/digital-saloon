import { describe, expect, it } from 'vitest'

import { parseServiceWorkerPushMessage, pushServiceWorkerUrl } from './pushNotificationsApi'

describe('pushServiceWorkerUrl', () => {
  it('encodes the brand-specific favicon path for the service worker', () => {
    expect(pushServiceWorkerUrl('kimm')).toBe('/firebase-messaging-sw.js?icon=%2Ffavicon.svg')
    expect(pushServiceWorkerUrl('salon1500')).toBe(
      '/firebase-messaging-sw.js?icon=%2Ffavicon-salon1500.svg',
    )
    expect(pushServiceWorkerUrl('hairboutique')).toBe(
      '/firebase-messaging-sw.js?icon=%2Ffavicon-hairboutique.svg',
    )
  })
})

describe('parseServiceWorkerPushMessage', () => {
  it('parses a valid staff push message payload', () => {
    const parsed = parseServiceWorkerPushMessage({
      type: 'STAFF_PUSH_NOTIFICATION',
      title: 'Neuer Termin',
      body: 'Anna Muster · Damenschnitt · Mi, 2. Dez, 14:00',
      link: '/admin',
      reservationId: 'res-42',
    })
    expect(parsed).not.toBeNull()
    expect(parsed?.title).toBe('Neuer Termin')
    expect(parsed?.body).toBe('Anna Muster · Damenschnitt · Mi, 2. Dez, 14:00')
    expect(parsed?.link).toBe('/admin')
    expect(parsed?.id).toMatch(/^res-42-/)
  })

  it('ignores unrelated or malformed payloads', () => {
    expect(parseServiceWorkerPushMessage(null)).toBeNull()
    expect(parseServiceWorkerPushMessage('hello')).toBeNull()
    expect(parseServiceWorkerPushMessage({ type: 'OTHER', title: 'X' })).toBeNull()
    expect(parseServiceWorkerPushMessage({ type: 'STAFF_PUSH_NOTIFICATION' })).toBeNull()
  })
})
