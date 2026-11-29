import assert from 'node:assert/strict'
import test from 'node:test'

import { initializeApp, getApps } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8180'

async function emulatorReachable() {
  process.env.FIRESTORE_EMULATOR_HOST = EMULATOR_HOST
  process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-react-firebase-template'
  if (getApps().length === 0) {
    initializeApp({ projectId: 'demo-react-firebase-template' })
  }
  try {
    await getFirestore().collection('_health').limit(1).get()
    return true
  } catch {
    return false
  }
}

test('request-only booking creates unscheduled PENDING inquiry, skips expiry, and confirms on schedule', async (t) => {
  const reachable = await emulatorReachable()
  if (!reachable) {
    t.skip('Firestore emulator not reachable; start with pnpm emulators')
    return
  }

  const { createReservationTransactional, updateReservationTransactional, lockIdForStart } =
    await import('./lib/booking/reservationWrite.js')
  const { processPendingReservationsOnce } =
    await import('./lib/booking/processPendingReservations.js')
  const { seedSalonData, salonSeedConfig } = await import('../scripts/seed-salon-data.mjs')
  const { zonedLocalToUtc } = await import('./lib/domain/timezone.js')

  const db = getFirestore()
  const config = salonSeedConfig()
  await seedSalonData(db, config)

  const servicesCol = db.collection('salons').doc(config.salonId).collection('services')
  const regularSnap = await servicesCol.where('active', '==', true).limit(1).get()
  assert.ok(!regularSnap.empty, 'need at least one active regular service')
  const regularService = regularSnap.docs[0]

  const requestOnlyRef = servicesCol.doc('request-only-color-test')
  const nowIso = '2026-04-01T08:00:00.000Z'
  await requestOnlyRef.set({
    nameDe: 'Färben',
    nameIt: 'Colore',
    descriptionDe: '',
    descriptionIt: '',
    durationMinutes: 90,
    priceCents: 9500,
    requestOnly: true,
    active: true,
    sortOrder: 99,
    createdAt: nowIso,
    updatedAt: nowIso,
  })

  // Mixed cart (regular + requestOnly) must become unscheduled PENDING with summed estimated duration.
  const created = await createReservationTransactional(
    {
      firstName: 'Clara',
      lastName: 'Wunsch',
      phone: '+43 660 9999999',
      email: 'clara@example.com',
      notes: 'Gerne Dienstagnachmittag oder Freitagvormittag',
      serviceId: regularService.id,
      serviceIds: [regularService.id, requestOnlyRef.id],
      startAt: null,
      source: 'ONLINE',
      internalNote: null,
      idempotencyKey: `request-only-${Date.now()}`,
      enforceAdvanceRestrictions: true,
      now: new Date(nowIso),
    },
    db,
    config.salonId,
  )
  assert.equal(created.ok, true)
  if (!created.ok) return
  assert.equal(created.status, 'PENDING')
  assert.equal(created.startAt, null)

  const resRef = db
    .collection('salons')
    .doc(config.salonId)
    .collection('reservations')
    .doc(created.reservationId)
  const createdDoc = (await resRef.get()).data()
  assert.equal(createdDoc?.startAt, null)
  assert.equal(createdDoc?.endAt, null)
  assert.equal(createdDoc?.status, 'PENDING')

  const locksForInquiry = await db
    .collection('salons')
    .doc(config.salonId)
    .collection('slotLocks')
    .where('reservationId', '==', created.reservationId)
    .get()
  assert.equal(locksForInquiry.size, 0, 'unscheduled inquiry must not create slotLocks')

  // Pending expiry job must NOT expire unscheduled inquiries even well past pendingExpirationHours.
  await processPendingReservationsOnce({
    salonId: config.salonId,
    now: new Date('2026-04-10T08:00:00.000Z'),
  })
  const afterExpiryDoc = (await resRef.get()).data()
  assert.equal(afterExpiryDoc?.status, 'PENDING')

  // Admin assigns date, time, and final duration + confirmIfPending.
  const assignedStart = zonedLocalToUtc(2027, 4, 6, 10, 0, config.timezone)
  const scheduled = await updateReservationTransactional(
    {
      reservationId: created.reservationId,
      firstName: 'Clara',
      lastName: 'Wunsch',
      phone: '+43 660 9999999',
      email: 'clara@example.com',
      serviceId: regularService.id,
      serviceIds: [regularService.id, requestOnlyRef.id],
      startAt: assignedStart,
      durationMinutesOverride: 150,
      internalNote: 'Mit Kundin abgestimmt',
      confirmIfPending: true,
      enforceAdvanceRestrictions: false,
      now: new Date('2026-04-02T09:00:00.000Z'),
    },
    db,
    config.salonId,
  )
  assert.equal(scheduled.ok, true)
  if (!scheduled.ok) return
  assert.equal(scheduled.status, 'CONFIRMED')
  assert.equal(scheduled.durationMinutes, 150)

  const scheduledDoc = (await resRef.get()).data()
  assert.equal(scheduledDoc?.status, 'CONFIRMED')
  assert.equal(scheduledDoc?.startAt, assignedStart.toISOString())
  assert.equal(scheduledDoc?.durationMinutes, 150)

  const lockSnap = await db
    .collection('salons')
    .doc(config.salonId)
    .collection('slotLocks')
    .doc(lockIdForStart(assignedStart, scheduledDoc?.employeeId ?? null))
    .get()
  assert.equal(lockSnap.exists, true)
  assert.equal(lockSnap.data()?.reservationId, created.reservationId)
})
