import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'

import { assertStaff } from '../authz'
import { functionsRegion, getSalonId } from '../config'
import { isObject } from '../schemas'
import {
  customerDocIdForEmail,
  doesCalendarTitleMatchCustomer,
  doesReservationMatchCustomerTarget,
  nameOrderInsensitiveKey,
  normalizeCustomerEmail,
  normalizeCustomerName,
  readLastVisitMonth,
} from './matching'
import {
  customersCollection,
  legacyDateFieldDeletes,
  type CustomerDoc,
  type CustomerWithId,
} from './store'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_HISTORY_ITEMS = 50

function toCustomerWithId(id: string, data: FirebaseFirestore.DocumentData): CustomerWithId {
  const firstName = String(data.firstName ?? '')
  const lastName = String(data.lastName ?? '')
  const normalizedFullName =
    typeof data.normalizedFullName === 'string' && data.normalizedFullName
      ? data.normalizedFullName
      : normalizeCustomerName(firstName, lastName)
  return {
    id,
    firstName,
    lastName,
    normalizedFullName,
    nameKey:
      typeof data.nameKey === 'string' && data.nameKey
        ? data.nameKey
        : nameOrderInsensitiveKey(normalizedFullName),
    email: typeof data.email === 'string' && data.email.trim() ? data.email.trim() : null,
    phone: typeof data.phone === 'string' && data.phone.trim() ? data.phone.trim() : null,
    stylistNotes:
      typeof data.stylistNotes === 'string' && data.stylistNotes.trim()
        ? data.stylistNotes.trim()
        : null,
    source:
      data.source === 'ONLINE' || data.source === 'MANUAL' || data.source === 'GOOGLE_CALENDAR'
        ? data.source
        : 'MANUAL',
    visitCount: typeof data.visitCount === 'number' ? data.visitCount : 0,
    lastVisitMonth: readLastVisitMonth(data),
    archived: Boolean(data.archived),
  }
}

export type CustomerHistoryItem =
  | {
      kind: 'reservation'
      id: string
      reservationId: string
      startAt: string | null
      endAt: string | null
      durationMinutes: number
      serviceIds: string[]
      serviceName: string
      status: string
      employeeName: string | null
      phone: string | null
      email: string | null
      notes: string | null
      internalNote: string | null
    }
  | {
      kind: 'googleCalendar'
      id: string
      startAt: string
      endAt: string
      durationMinutes: number
      title: string
      description: string | null
      employeeId: string | null
    }

function toValidIsoOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return Number.isNaN(new Date(trimmed).getTime()) ? null : trimmed
}

function toTimestampMs(value: unknown): number {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return 0
    const time = new Date(trimmed).getTime()
    return Number.isNaN(time) ? 0 : time
  }
  if (
    value !== null &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    const ms = (value as { toMillis: () => number }).toMillis()
    return Number.isFinite(ms) ? ms : 0
  }
  return 0
}

function minutesBetween(startAt: string | null, endAt: string | null): number {
  if (!startAt || !endAt) return 0
  const diff = new Date(endAt).getTime() - new Date(startAt).getTime()
  if (!Number.isFinite(diff) || diff <= 0) return 0
  return Math.round(diff / 60_000)
}

export const listCustomers = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  const search =
    isObject(request.data) && typeof request.data.search === 'string'
      ? request.data.search.trim().toLowerCase()
      : ''

  const db = getFirestore()
  const salonId = getSalonId()
  const snap = await customersCollection(db, salonId).get()

  let customers = snap.docs
    .map((doc) => toCustomerWithId(doc.id, doc.data()))
    .filter((customer) => !customer.archived)

  if (search) {
    customers = customers.filter(
      (customer) =>
        customer.normalizedFullName.includes(search) ||
        (customer.email?.toLowerCase().includes(search) ?? false) ||
        (customer.phone?.toLowerCase().includes(search) ?? false) ||
        (customer.stylistNotes?.toLowerCase().includes(search) ?? false),
    )
  }

  customers.sort((a, b) => {
    const monthCmp = (b.lastVisitMonth ?? '').localeCompare(a.lastVisitMonth ?? '')
    if (monthCmp !== 0) return monthCmp
    return a.normalizedFullName.localeCompare(b.normalizedFullName)
  })

  return { customers }
})

async function loadCustomerHistory(
  db: FirebaseFirestore.Firestore,
  salonId: string,
  target: {
    customerId: string | null
    firstName: string
    lastName: string
    email: string | null
    nameKey: string
    excludeReservationId?: string | null
  },
): Promise<CustomerHistoryItem[]> {
  const resCol = db.collection('salons').doc(salonId).collection('reservations')
  const blocksCol = db.collection('salons').doc(salonId).collection('blockedSlots')

  // Run targeted single-field indexed queries instead of full collection scans.
  const reservationQueries: Array<Promise<FirebaseFirestore.QuerySnapshot>> = []
  if (target.customerId) {
    reservationQueries.push(resCol.where('customerId', '==', target.customerId).limit(50).get())
  }
  if (target.email) {
    reservationQueries.push(resCol.where('email', '==', target.email).limit(50).get())
  }
  // Fallback for legacy reservations created before customerId existed when searching by name.
  if (target.firstName && (!target.email || !target.customerId)) {
    reservationQueries.push(resCol.where('firstName', '==', target.firstName).limit(50).get())
  }

  const blockQueries: Array<Promise<FirebaseFirestore.QuerySnapshot>> = []
  if (target.nameKey) {
    blockQueries.push(blocksCol.where('customerNameKey', '==', target.nameKey).limit(50).get())
  }

  const [resSnaps, blockSnaps] = await Promise.all([
    Promise.all(reservationQueries),
    Promise.all(blockQueries),
  ])

  const seenResIds = new Set<string>()
  const historyEntries: Array<{ sortTime: number; item: CustomerHistoryItem }> = []

  for (const snap of resSnaps) {
    for (const doc of snap.docs) {
      if (seenResIds.has(doc.id)) continue
      seenResIds.add(doc.id)
      if (target.excludeReservationId && doc.id === target.excludeReservationId) continue

      const data = doc.data()
      const matches = doesReservationMatchCustomerTarget(
        {
          customerId: typeof data.customerId === 'string' ? data.customerId : null,
          firstName: typeof data.firstName === 'string' ? data.firstName : null,
          lastName: typeof data.lastName === 'string' ? data.lastName : null,
          email: typeof data.email === 'string' ? data.email : null,
        },
        {
          customerId: target.customerId,
          email: target.email,
          nameKey: target.nameKey,
        },
      )
      if (!matches) continue

      const startAt = toValidIsoOrNull(data.startAt)
      const endAt = toValidIsoOrNull(data.endAt)
      const serviceIds = Array.isArray(data.serviceIds)
        ? data.serviceIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : typeof data.serviceId === 'string' && data.serviceId.trim().length > 0
          ? [data.serviceId.trim()]
          : []
      historyEntries.push({
        sortTime: startAt ? toTimestampMs(startAt) : toTimestampMs(data.createdAt),
        item: {
          kind: 'reservation',
          id: `res:${doc.id}`,
          reservationId: doc.id,
          startAt,
          endAt,
          durationMinutes:
            typeof data.durationMinutes === 'number'
              ? data.durationMinutes
              : minutesBetween(startAt, endAt),
          serviceIds,
          serviceName: String(data.serviceName ?? ''),
          status: String(data.status ?? ''),
          employeeName: typeof data.employeeName === 'string' ? data.employeeName : null,
          phone: typeof data.phone === 'string' && data.phone.trim() ? data.phone.trim() : null,
          email: typeof data.email === 'string' && data.email.trim() ? data.email.trim() : null,
          notes: typeof data.notes === 'string' ? data.notes : null,
          internalNote: typeof data.internalNote === 'string' ? data.internalNote : null,
        },
      })
    }
  }

  // Strictly exclude private Google Calendar events from customer history.
  const seenBlockIds = new Set<string>()
  for (const snap of blockSnaps) {
    for (const doc of snap.docs) {
      if (seenBlockIds.has(doc.id)) continue
      seenBlockIds.add(doc.id)
      const data = doc.data()
      if (data.source !== 'GOOGLE_CALENDAR') continue
      if (data.isPrivate === true || data.allDay === true) continue
      const title = typeof data.title === 'string' ? data.title : ''
      if (!doesCalendarTitleMatchCustomer(title, target.firstName, target.lastName)) continue

      const startAt = toValidIsoOrNull(data.startAt)
      const endAt = toValidIsoOrNull(data.endAt)
      if (!startAt || !endAt) continue
      historyEntries.push({
        sortTime: toTimestampMs(startAt),
        item: {
          kind: 'googleCalendar',
          id: `gcal:${doc.id}`,
          startAt,
          endAt,
          durationMinutes: minutesBetween(startAt, endAt),
          title,
          description: typeof data.description === 'string' ? data.description : null,
          employeeId: typeof data.employeeId === 'string' ? data.employeeId : null,
        },
      })
    }
  }

  historyEntries.sort((a, b) => b.sortTime - a.sortTime)
  return historyEntries.slice(0, MAX_HISTORY_ITEMS).map((entry) => entry.item)
}

export const getCustomerDetail = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data) || typeof request.data.customerId !== 'string') {
    throw new HttpsError('invalid-argument', 'customerId is required.')
  }
  const customerId = request.data.customerId.trim()
  if (!customerId) {
    throw new HttpsError('invalid-argument', 'customerId is required.')
  }

  const db = getFirestore()
  const salonId = getSalonId()
  const customerSnap = await customersCollection(db, salonId).doc(customerId).get()
  if (!customerSnap.exists) {
    throw new HttpsError('not-found', 'Customer not found.')
  }

  const customer = toCustomerWithId(customerSnap.id, customerSnap.data()!)
  const history = await loadCustomerHistory(db, salonId, {
    customerId: customer.id,
    firstName: customer.firstName,
    lastName: customer.lastName,
    email: customer.email,
    nameKey: customer.nameKey,
  })

  return { customer, history }
})

export const lookupCustomerContext = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }

  const customerId =
    typeof request.data.customerId === 'string' && request.data.customerId.trim()
      ? request.data.customerId.trim()
      : null
  const firstName = typeof request.data.firstName === 'string' ? request.data.firstName.trim() : ''
  const lastName = typeof request.data.lastName === 'string' ? request.data.lastName.trim() : ''
  const email = normalizeCustomerEmail(
    typeof request.data.email === 'string' ? request.data.email : null,
  )
  const excludeReservationId =
    typeof request.data.excludeReservationId === 'string' &&
    request.data.excludeReservationId.trim()
      ? request.data.excludeReservationId.trim()
      : null

  const db = getFirestore()
  const salonId = getSalonId()
  const col = customersCollection(db, salonId)

  let customer: CustomerWithId | null = null
  if (customerId) {
    const snap = await col.doc(customerId).get()
    if (snap.exists && snap.data()?.archived !== true) {
      customer = toCustomerWithId(snap.id, snap.data()!)
    }
  }
  if (!customer && email) {
    const byEmail = await col.where('email', '==', email).limit(1).get()
    if (!byEmail.empty && byEmail.docs[0]!.data().archived !== true) {
      customer = toCustomerWithId(byEmail.docs[0]!.id, byEmail.docs[0]!.data())
    }
  }
  const inputNameKey = nameOrderInsensitiveKey(normalizeCustomerName(firstName, lastName))
  if (!customer && inputNameKey.length >= 2) {
    const byName = await col.where('nameKey', '==', inputNameKey).limit(3).get()
    const match = byName.docs.find((doc) => doc.data().archived !== true)
    if (match) {
      customer = toCustomerWithId(match.id, match.data())
    }
  }

  const effectiveFirstName = customer?.firstName ?? firstName
  const effectiveLastName = customer?.lastName ?? lastName
  const effectiveEmail = customer?.email ?? email
  const effectiveNameKey =
    customer?.nameKey ??
    nameOrderInsensitiveKey(normalizeCustomerName(effectiveFirstName, effectiveLastName))

  if (!customer && !effectiveEmail && effectiveNameKey.length < 2) {
    return { customer: null, history: [] as CustomerHistoryItem[] }
  }

  const history = await loadCustomerHistory(db, salonId, {
    customerId: customer?.id ?? null,
    firstName: effectiveFirstName,
    lastName: effectiveLastName,
    email: effectiveEmail,
    nameKey: effectiveNameKey,
    excludeReservationId,
  })

  return { customer, history }
})

export const saveCustomer = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }

  const customerId =
    typeof request.data.customerId === 'string' && request.data.customerId.trim()
      ? request.data.customerId.trim()
      : null
  const firstName = typeof request.data.firstName === 'string' ? request.data.firstName.trim() : ''
  const lastName = typeof request.data.lastName === 'string' ? request.data.lastName.trim() : ''

  if (!firstName || firstName.length > 80) {
    throw new HttpsError('invalid-argument', 'firstName is required (max 80 chars).')
  }
  if (lastName.length > 80) {
    throw new HttpsError('invalid-argument', 'lastName must be at most 80 chars.')
  }

  const email = normalizeCustomerEmail(
    typeof request.data.email === 'string' ? request.data.email : null,
  )
  if (email && (email.length > 254 || !EMAIL_PATTERN.test(email))) {
    throw new HttpsError('invalid-argument', 'email must be a valid email address.')
  }

  const phone =
    typeof request.data.phone === 'string' && request.data.phone.trim()
      ? request.data.phone.trim().slice(0, 40)
      : null

  const stylistNotes =
    typeof request.data.stylistNotes === 'string' && request.data.stylistNotes.trim()
      ? request.data.stylistNotes.trim().slice(0, 4000)
      : null

  const db = getFirestore()
  const salonId = getSalonId()
  const col = customersCollection(db, salonId)

  if (email) {
    const dupSnap = await col.where('email', '==', email).limit(2).get()
    const conflict = dupSnap.docs.find(
      (doc) => doc.id !== customerId && doc.data().archived !== true,
    )
    if (conflict) {
      throw new HttpsError('already-exists', 'A customer with this email address already exists.')
    }
  }

  const normalizedFullName = normalizeCustomerName(firstName, lastName)
  const nameKey = nameOrderInsensitiveKey(normalizedFullName)

  if (customerId) {
    const ref = col.doc(customerId)
    const existing = await ref.get()
    if (!existing.exists) {
      throw new HttpsError('not-found', 'Customer not found.')
    }
    const existingData = existing.data()!
    const lastVisitMonth = readLastVisitMonth(existingData)
    await ref.update({
      firstName,
      lastName,
      normalizedFullName,
      nameKey,
      email,
      phone,
      stylistNotes,
      lastVisitMonth,
      ...legacyDateFieldDeletes(existingData),
    })
    const after = await ref.get()
    return { customer: toCustomerWithId(after.id, after.data()!) }
  }

  const ref = email ? col.doc(customerDocIdForEmail(email)) : col.doc()
  const doc: CustomerDoc = {
    firstName,
    lastName,
    normalizedFullName,
    nameKey,
    email,
    phone,
    stylistNotes,
    source: 'MANUAL',
    visitCount: 0,
    lastVisitMonth: null,
    archived: false,
  }
  await ref.set(doc)
  return { customer: { id: ref.id, ...doc } }
})

export const archiveCustomer = onCall({ region: functionsRegion }, async (request) => {
  await assertStaff(request)
  if (!isObject(request.data) || typeof request.data.customerId !== 'string') {
    throw new HttpsError('invalid-argument', 'customerId is required.')
  }
  const customerId = request.data.customerId.trim()
  if (!customerId) {
    throw new HttpsError('invalid-argument', 'customerId is required.')
  }

  const db = getFirestore()
  const salonId = getSalonId()
  const ref = customersCollection(db, salonId).doc(customerId)
  const snap = await ref.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Customer not found.')
  }

  const existingData = snap.data()!
  const lastVisitMonth = readLastVisitMonth(existingData)

  await ref.update({
    archived: true,
    lastVisitMonth,
    ...legacyDateFieldDeletes(existingData),
  })

  return { ok: true as const }
})
