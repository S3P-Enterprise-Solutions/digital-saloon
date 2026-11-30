import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const rulesPath = join(dirname(fileURLToPath(import.meta.url)), '../firestore.rules')

test('reservations are readable by staff only and blockedSlots stay server-only', () => {
  const rules = readFileSync(rulesPath, 'utf8')
  const reservationsBlock = rules.match(
    /match \/reservations\/\{reservationId\} \{[\s\S]*?^\s{6}\}/m,
  )
  assert.ok(reservationsBlock, 'reservations rules block present')
  assert.ok(reservationsBlock[0].includes('allow read: if isStaff()'))
  assert.ok(!reservationsBlock[0].includes('allow read: if true'))
  assert.ok(reservationsBlock[0].includes('allow write: if false'))

  const blockedBlock = rules.match(/match \/blockedSlots\/\{blockedSlotId\} \{[\s\S]*?^\s{6}\}/m)
  assert.ok(blockedBlock, 'blockedSlots rules block present')
  assert.ok(blockedBlock[0].includes('allow read, write: if false'))
})
