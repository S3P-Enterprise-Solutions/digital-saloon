import assert from 'node:assert/strict'
import test from 'node:test'

import {
  hashPushToken,
  parsePushLocale,
  validatePushToken,
} from './lib/notifications/pushTokens.js'
import {
  buildStaffPushMessage,
  dedupePushTargets,
  extractStaleTokenDocIds,
  isEmulatorEnvironment,
  resolveNotificationIcon,
  resolveRecipientUids,
  resolveWebPushFcmLink,
} from './lib/notifications/sendStaffPush.js'

const BASE_INPUT = {
  kind: 'created',
  reservationId: 'res-123',
  firstName: 'Anna',
  lastName: 'Muster',
  serviceName: 'Damenschnitt',
  startAt: new Date('2026-12-02T13:00:00.000Z'),
  employeeId: 'emp-1',
  employeeName: 'Lisa',
  timeZone: 'Europe/Vienna',
  salonName: 'KIMM Hair',
}

test('buildStaffPushMessage formats German confirmed booking with full name, service, and link', () => {
  const adminMsg = buildStaffPushMessage(BASE_INPUT, { role: 'admin', locale: 'de' })
  assert.equal(adminMsg.title, 'Neuer Termin')
  assert.match(adminMsg.body, /Anna Muster/)
  assert.match(adminMsg.body, /Damenschnitt/)
  assert.match(adminMsg.body, /Lisa/)
  assert.equal(adminMsg.link, '/admin')

  const empMsg = buildStaffPushMessage(BASE_INPUT, { role: 'employee', locale: 'de' })
  assert.equal(empMsg.title, 'Neuer Termin')
  assert.match(empMsg.body, /Anna Muster/)
  assert.match(empMsg.body, /Damenschnitt/)
  assert.doesNotMatch(empMsg.body, /Lisa/)
  assert.equal(empMsg.link, '/employee/bookings')
})

test('buildStaffPushMessage formats Italian request, cancelled, and rescheduled messages', () => {
  const reqMsg = buildStaffPushMessage(
    { ...BASE_INPUT, kind: 'request', startAt: null },
    { role: 'employee', locale: 'it' },
  )
  assert.equal(reqMsg.title, 'Nuova richiesta di appuntamento')
  assert.match(reqMsg.body, /Anna Muster · Damenschnitt · Su richiesta/)

  const cancelMsg = buildStaffPushMessage(
    { ...BASE_INPUT, kind: 'cancelled' },
    { role: 'admin', locale: 'it' },
  )
  assert.equal(cancelMsg.title, 'Appuntamento annullato')
  assert.match(cancelMsg.body, /Anna Muster/)

  const rescheduleMsg = buildStaffPushMessage(
    { ...BASE_INPUT, kind: 'rescheduled' },
    { role: 'admin', locale: 'it' },
  )
  assert.equal(rescheduleMsg.title, 'Appuntamento spostato')
  assert.match(rescheduleMsg.body, /Nuovo:/)
})

test('resolveRecipientUids unions admins and employee without duplicates', () => {
  assert.deepEqual(resolveRecipientUids(['admin-1', 'admin-2'], 'emp-1'), [
    'admin-1',
    'admin-2',
    'emp-1',
  ])
  assert.deepEqual(resolveRecipientUids(['admin-1'], 'admin-1'), ['admin-1'])
  assert.deepEqual(resolveRecipientUids(['admin-1'], null), ['admin-1'])
  assert.deepEqual(resolveRecipientUids(['  ', 'admin-1 '], ' '), ['admin-1'])
})

test('extractStaleTokenDocIds selects only permanently invalid tokens', () => {
  const targets = [
    { tokenDocId: 'doc-ok', uid: 'u1', role: 'admin', token: 't1', locale: 'de' },
    { tokenDocId: 'doc-unreg', uid: 'u2', role: 'employee', token: 't2', locale: 'de' },
    { tokenDocId: 'doc-invalid', uid: 'u3', role: 'admin', token: 't3', locale: 'it' },
    { tokenDocId: 'doc-temp', uid: 'u4', role: 'admin', token: 't4', locale: 'de' },
  ]
  const responses = [
    { success: true },
    { success: false, error: { code: 'messaging/registration-token-not-registered' } },
    { success: false, error: { code: 'messaging/invalid-registration-token' } },
    { success: false, error: { code: 'messaging/internal-error' } },
  ]
  assert.deepEqual(extractStaleTokenDocIds(targets, responses), ['doc-unreg', 'doc-invalid'])
})

test('push token helpers validate, hash, and parse locale safely', () => {
  const token = 'fcm-token-example-1234567890'
  assert.equal(validatePushToken(`  ${token}  `), token)
  assert.throws(() => validatePushToken('short'))
  assert.throws(() => validatePushToken(123))

  const hashA = hashPushToken(token)
  const hashB = hashPushToken(token)
  assert.equal(hashA, hashB)
  assert.equal(hashA.length, 64)

  assert.equal(parsePushLocale('it'), 'it')
  assert.equal(parsePushLocale('de'), 'de')
  assert.equal(parsePushLocale('fr'), 'de')
})

test('isEmulatorEnvironment detects FUNCTIONS_EMULATOR=true', () => {
  assert.equal(isEmulatorEnvironment({ FUNCTIONS_EMULATOR: 'true' }), true)
  assert.equal(isEmulatorEnvironment({ FUNCTIONS_EMULATOR: 'false' }), false)
  assert.equal(isEmulatorEnvironment({}), false)
})

test('dedupePushTargets deduplicates overlapping admin and employee token docs', () => {
  const adminToken = {
    tokenDocId: 'tok-1',
    uid: 'admin-emp-1',
    role: 'admin',
    token: 't1',
    locale: 'de',
  }
  const empToken = {
    tokenDocId: 'tok-2',
    uid: 'emp-2',
    role: 'employee',
    token: 't2',
    locale: 'it',
  }
  const deduped = dedupePushTargets([adminToken, adminToken, empToken])
  assert.deepEqual(deduped, [adminToken, empToken])
})

test('resolveWebPushFcmLink requires an absolute HTTPS PUBLIC_APP_URL', () => {
  assert.equal(
    resolveWebPushFcmLink('https://kimm.example.com/', '/admin'),
    'https://kimm.example.com/admin',
  )
  assert.equal(
    resolveWebPushFcmLink('https://kimm.example.com', '/employee/bookings'),
    'https://kimm.example.com/employee/bookings',
  )
  assert.equal(resolveWebPushFcmLink('http://127.0.0.1:3100', '/admin'), null)
  assert.equal(resolveWebPushFcmLink('', '/admin'), null)
  assert.equal(resolveWebPushFcmLink(undefined, '/admin'), null)
})

test('resolveNotificationIcon maps each salonId to its brand icon', () => {
  assert.equal(resolveNotificationIcon('salon1500'), '/favicon-salon1500.svg')
  assert.equal(resolveNotificationIcon('hairboutique'), '/favicon-hairboutique.svg')
  assert.equal(resolveNotificationIcon('pilot'), '/favicon.svg')
  assert.equal(resolveNotificationIcon('unknown'), '/favicon.svg')
})
