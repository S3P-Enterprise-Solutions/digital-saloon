import { describe, expect, it } from 'vitest'

import { parseServiceWorkerPushMessage } from './pushNotificationsApi'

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
