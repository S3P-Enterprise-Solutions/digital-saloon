import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'

import { assertStaff } from '../authz'
import { functionsRegion, getSalonId } from '../config'
import { linkReservationToCustomer } from '../customers/store'
import { isObject } from '../schemas'
import {
  notifyCustomerCancelled,
  notifyCustomerConfirmed,
  notifyCustomerRescheduled,
} from './customerNotify'
import { toPublicReservationView } from './findByToken'
import {
  deleteReservationFromGoogleCalendar,
  syncReservationToGoogleCalendar,
} from '../googleCalendar/sync'
import { recordActivityLog } from '../logging/activityLog'
import {
  lockIdForStart,
  parseDurationOverride,
  updateReservationTransactional,
} from './reservationWrite'
import { loadSalonContext } from './salonContext'

const ACTIVE = new Set(['PENDING', 'CONFIRMED'])

function requireReservationId(data: Record<string, unknown>): string {
  if (typeof data.reservationId !== 'string' || data.reservationId.trim().length === 0) {
    throw new HttpsError('invalid-argument', 'reservationId is required.')
  }
  return data.reservationId.trim()
}

async function loadReservation(reservationId: string) {
  const db = getFirestore()
  const salonId = getSalonId()
  const ref = db.collection('salons').doc(salonId).collection('reservations').doc(reservationId)
  const snap = await ref.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Reservation not found.')
  }
  return { db, salonId, ref, snap }
}

function viewOf(snap: { id: string; data: () => Record<string, unknown> | undefined }) {
  return toPublicReservationView(snap)
}

export const confirmReservation = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data)) throw new HttpsError('invalid-argument', 'Invalid payload.')
  const reservationId = requireReservationId(request.data)
  const { db, ref, snap } = await loadReservation(reservationId)
  const snapData = snap.data()
  if (String(snapData?.status) !== 'PENDING') {
    throw new HttpsError('failed-precondition', 'Only pending reservations can be confirmed.')
  }
  if (typeof snapData?.startAt !== 'string' || snapData.startAt.trim().length === 0) {
    throw new HttpsError(
      'failed-precondition',
      'An unscheduled request must be assigned a date and time before confirming.',
    )
  }
  const updatedAt = new Date().toISOString()

  await db.runTransaction(async (tx) => {
    const fresh = await tx.get(ref)
    if (!fresh.exists) throw new Error('NOT_FOUND')
    if (String(fresh.data()?.status) !== 'PENDING') throw new Error('INACTIVE')
    tx.update(ref, { status: 'CONFIRMED', updatedAt })
  })

  await syncReservationToGoogleCalendar(reservationId)
  await recordActivityLog({
    request,
    action: 'admin_reservation_confirmed',
    source: 'server',
    path: '/admin',
    details: { reservationId },
  })
  const after = await ref.get()
  return { reservation: viewOf(after) }
})

export const declineReservation = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data)) throw new HttpsError('invalid-argument', 'Invalid payload.')
  if (request.data.confirmed !== true) {
    throw new HttpsError('invalid-argument', 'Decline must be confirmed.')
  }
  const reservationId = requireReservationId(request.data)
  const { db, salonId, ref, snap } = await loadReservation(reservationId)
  if (String(snap.data()?.status) !== 'PENDING') {
    throw new HttpsError('failed-precondition', 'Only pending reservations can be declined.')
  }

  const declineData = snap.data() ?? {}
  const hasDeclineStartAt =
    typeof declineData.startAt === 'string' && declineData.startAt.trim().length > 0
  const startAt = hasDeclineStartAt ? new Date(declineData.startAt as string) : null
  const empId = typeof declineData.employeeId === 'string' ? declineData.employeeId : null
  const lockRef =
    startAt && !Number.isNaN(startAt.getTime())
      ? db
          .collection('salons')
          .doc(salonId)
          .collection('slotLocks')
          .doc(lockIdForStart(startAt, empId))
      : null
  const updatedAt = new Date().toISOString()

  await db.runTransaction(async (tx) => {
    const fresh = await tx.get(ref)
    const lockSnap = lockRef ? await tx.get(lockRef) : null
    if (!fresh.exists) throw new Error('NOT_FOUND')
    if (String(fresh.data()?.status) !== 'PENDING') throw new Error('INACTIVE')
    tx.update(ref, { status: 'DECLINED', updatedAt })
    if (lockRef && lockSnap?.exists && lockSnap.data()?.reservationId === reservationId) {
      tx.delete(lockRef)
    }
  })

  await syncReservationToGoogleCalendar(reservationId)
  await recordActivityLog({
    request,
    action: 'admin_reservation_declined',
    source: 'server',
    path: '/admin',
    details: { reservationId },
  })
  const after = await ref.get()
  return {
    reservation: viewOf(after),
    customerMessage: 'Please contact the salon by phone — the online booking request was declined.',
  }
})

export const adminCancelReservation = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data)) throw new HttpsError('invalid-argument', 'Invalid payload.')
  const reservationId = requireReservationId(request.data)
  const { db, salonId, ref, snap } = await loadReservation(reservationId)
  const beforeData = snap.data() ?? {}
  if (!ACTIVE.has(String(beforeData.status))) {
    throw new HttpsError('failed-precondition', 'Reservation cannot be cancelled.')
  }

  const hasCancelStartAt =
    typeof beforeData.startAt === 'string' && beforeData.startAt.trim().length > 0
  const startAt = hasCancelStartAt ? new Date(beforeData.startAt as string) : null
  const empId = typeof beforeData.employeeId === 'string' ? beforeData.employeeId : null
  const lockRef =
    startAt && !Number.isNaN(startAt.getTime())
      ? db
          .collection('salons')
          .doc(salonId)
          .collection('slotLocks')
          .doc(lockIdForStart(startAt, empId))
      : null
  const updatedAt = new Date().toISOString()

  await db.runTransaction(async (tx) => {
    const fresh = await tx.get(ref)
    const lockSnap = lockRef ? await tx.get(lockRef) : null
    if (!fresh.exists) throw new Error('NOT_FOUND')
    if (!ACTIVE.has(String(fresh.data()?.status))) throw new Error('INACTIVE')
    tx.update(ref, { status: 'CANCELLED', updatedAt })
    if (lockRef && lockSnap?.exists && lockSnap.data()?.reservationId === reservationId) {
      tx.delete(lockRef)
    }
  })

  await syncReservationToGoogleCalendar(reservationId)
  await recordActivityLog({
    request,
    action: 'admin_reservation_cancelled',
    source: 'server',
    path: '/admin',
    details: { reservationId },
    db,
    salonId,
  })
  const salon = await loadSalonContext(db, salonId)
  await notifyCustomerCancelled({
    reservationId,
    data: beforeData,
    salon,
  })
  const after = await ref.get()
  return { reservation: viewOf(after) }
})

/**
 * Permanently deletes a reservation document of any status (intentionally without
 * sending a customer cancellation email, unlike `adminCancelReservation`).
 * Also removes its `slotLock`, decrements the linked customer's `visitCount`,
 * and removes any synced Google Calendar event.
 */
export const adminDeleteReservation = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data)) throw new HttpsError('invalid-argument', 'Invalid payload.')
  if (request.data.confirmed !== true) {
    throw new HttpsError('invalid-argument', 'Deletion must be confirmed.')
  }
  const reservationId = requireReservationId(request.data)
  const { db, salonId, ref, snap } = await loadReservation(reservationId)
  const beforeData = snap.data() ?? {}

  const hasStartAt = typeof beforeData.startAt === 'string' && beforeData.startAt.trim().length > 0
  const startAt = hasStartAt ? new Date(beforeData.startAt as string) : null
  const empId = typeof beforeData.employeeId === 'string' ? beforeData.employeeId : null
  const lockRef =
    startAt && !Number.isNaN(startAt.getTime())
      ? db
          .collection('salons')
          .doc(salonId)
          .collection('slotLocks')
          .doc(lockIdForStart(startAt, empId))
      : null
  const customerId =
    typeof beforeData.customerId === 'string' && beforeData.customerId.trim().length > 0
      ? beforeData.customerId.trim()
      : null
  const customerRef = customerId
    ? db.collection('salons').doc(salonId).collection('customers').doc(customerId)
    : null

  await db.runTransaction(async (tx) => {
    const fresh = await tx.get(ref)
    const lockSnap = lockRef ? await tx.get(lockRef) : null
    const customerSnap = customerRef ? await tx.get(customerRef) : null
    if (!fresh.exists) {
      throw new HttpsError('not-found', 'Reservation not found.')
    }
    tx.delete(ref)
    if (lockRef && lockSnap?.exists && lockSnap.data()?.reservationId === reservationId) {
      tx.delete(lockRef)
    }
    if (customerRef && customerSnap?.exists) {
      const currentVisits = Number(customerSnap.data()?.visitCount ?? 0)
      if (Number.isFinite(currentVisits) && currentVisits > 0) {
        tx.update(customerRef, { visitCount: Math.max(0, currentVisits - 1) })
      }
    }
  })

  await deleteReservationFromGoogleCalendar(reservationId, beforeData, db, salonId)
  await recordActivityLog({
    request,
    action: 'admin_reservation_deleted',
    source: 'server',
    path: '/admin',
    details: { reservationId },
    db,
    salonId,
  })
  return { deleted: true as const, reservationId }
})

export const completeReservation = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data)) throw new HttpsError('invalid-argument', 'Invalid payload.')
  const reservationId = requireReservationId(request.data)
  const { ref, snap } = await loadReservation(reservationId)
  if (String(snap.data()?.status) !== 'CONFIRMED') {
    throw new HttpsError('failed-precondition', 'Only confirmed reservations can be completed.')
  }
  const updatedAt = new Date().toISOString()
  await ref.update({ status: 'COMPLETED', updatedAt })
  await syncReservationToGoogleCalendar(reservationId)
  await recordActivityLog({
    request,
    action: 'admin_reservation_completed',
    source: 'server',
    path: '/admin',
    details: { reservationId },
  })
  const after = await ref.get()
  return { reservation: viewOf(after) }
})

function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpsError('invalid-argument', `${field} is required.`)
  }
  return value.trim()
}

function resolveAdminServiceIds(data: Record<string, unknown>): {
  serviceId: string
  serviceIds: string[]
} {
  if (data.serviceIds !== undefined) {
    if (!Array.isArray(data.serviceIds)) {
      throw new HttpsError('invalid-argument', 'serviceIds must be an array of service ids.')
    }
    const ids = Array.from(
      new Set(
        data.serviceIds
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    )
    if (ids.length === 0) {
      throw new HttpsError('invalid-argument', 'serviceIds must not be empty.')
    }
    if (ids.length > 15) {
      throw new HttpsError('invalid-argument', 'At most 15 services can be booked at once.')
    }
    return { serviceId: ids[0], serviceIds: ids }
  }
  const serviceId = requireNonEmptyString(data.serviceId, 'serviceId')
  return { serviceId, serviceIds: [serviceId] }
}

export const adminUpdateReservation = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data)) throw new HttpsError('invalid-argument', 'Invalid payload.')

  const reservationId = requireReservationId(request.data)
  const startAtRaw = requireNonEmptyString(request.data.startAt, 'startAt')
  const startAt = new Date(startAtRaw)
  if (Number.isNaN(startAt.getTime())) {
    throw new HttpsError('invalid-argument', 'startAt must be an ISO timestamp.')
  }

  const { serviceId, serviceIds } = resolveAdminServiceIds(request.data)
  const { db, salonId, ref, snap } = await loadReservation(reservationId)
  const beforeData = snap.data() ?? {}

  let durationMinutesOverride: number | null = null
  if (
    request.data.durationMinutesOverride !== undefined &&
    request.data.durationMinutesOverride !== null
  ) {
    const parsed = parseDurationOverride(request.data.durationMinutesOverride)
    if (parsed === null) {
      throw new HttpsError(
        'invalid-argument',
        'durationMinutesOverride must be an integer between 5 and 600.',
      )
    }
    durationMinutesOverride = parsed
  }

  const editedFirstName = requireNonEmptyString(request.data.firstName, 'firstName')
  const editedLastName = requireNonEmptyString(request.data.lastName, 'lastName')
  const editedPhone =
    typeof request.data.phone === 'string' ? request.data.phone.trim().slice(0, 40) : ''
  const editedEmail =
    typeof request.data.email === 'string' && request.data.email.trim().length > 0
      ? request.data.email.trim()
      : null

  const result = await updateReservationTransactional(
    {
      reservationId,
      firstName: editedFirstName,
      lastName: editedLastName,
      phone: editedPhone,
      email: editedEmail,
      serviceId,
      serviceIds,
      ...(request.data.employeeId !== undefined
        ? {
            employeeId:
              typeof request.data.employeeId === 'string' && request.data.employeeId.trim()
                ? request.data.employeeId.trim()
                : null,
          }
        : {}),
      startAt,
      ...(durationMinutesOverride !== null ? { durationMinutesOverride } : {}),
      internalNote:
        typeof request.data.internalNote === 'string' && request.data.internalNote.trim().length > 0
          ? request.data.internalNote.trim()
          : null,
      confirmIfPending: request.data.confirm === true,
      enforceAdvanceRestrictions: false,
    },
    db,
    salonId,
  )

  if (!result.ok) {
    throw new HttpsError('failed-precondition', result.message, { reason: result.code })
  }

  await linkReservationToCustomer(
    {
      reservationId,
      firstName: editedFirstName,
      lastName: editedLastName,
      phone: editedPhone || null,
      email: editedEmail,
      startAtIso: startAt.toISOString(),
      source: beforeData.source === 'ONLINE' ? 'ONLINE' : 'MANUAL',
      previousCustomerId: typeof beforeData.customerId === 'string' ? beforeData.customerId : null,
    },
    db,
    salonId,
  )

  const after = await ref.get()
  const afterData = after.data() ?? {}
  const salon = await loadSalonContext(db, salonId)
  await syncReservationToGoogleCalendar(reservationId)
  await recordActivityLog({
    request,
    action: 'admin_reservation_updated',
    source: 'server',
    path: '/admin',
    details: { reservationId, startAt: startAt.toISOString() },
    db,
    salonId,
  })
  const wasUnscheduled =
    typeof beforeData.startAt !== 'string' || beforeData.startAt.trim().length === 0
  if (wasUnscheduled) {
    if (afterData.status === 'CONFIRMED') {
      await notifyCustomerConfirmed({
        reservationId,
        data: afterData,
        salon,
      })
    }
  } else {
    await notifyCustomerRescheduled({
      reservationId,
      before: beforeData,
      after: afterData,
      salon,
    })
  }
  return { reservation: viewOf(after) }
})
