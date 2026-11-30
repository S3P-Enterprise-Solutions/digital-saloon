import { randomBytes } from 'node:crypto'

import { getFirestore, type Firestore } from 'firebase-admin/firestore'

import { DEMO_RESERVATION_FLAG } from '../demoFlags'
import {
  isSlotAvailable,
  listAvailableSlots,
  type EmployeeAvailabilityEnvelope,
} from '../domain/availability'
import { isEmployeeManagementEnabled } from '../config'
import { resolveEmployeeIdsToCheck } from './employeeBooking'
import {
  loadBookingCandidates,
  loadBusyIntervals,
  loadEmployeeAvailabilityEnvelope,
  loadSalonContext,
  type ActiveEmployee,
  type BookingCandidateEmployee,
  type SalonContext,
} from './salonContext'
import { hashManagementToken } from './tokens'

export const MIN_DURATION_OVERRIDE_MINUTES = 5
export const MAX_DURATION_OVERRIDE_MINUTES = 600

export function parseDurationOverride(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value < MIN_DURATION_OVERRIDE_MINUTES || value > MAX_DURATION_OVERRIDE_MINUTES) return null
  return value
}

export type CreateReservationInput = {
  firstName: string
  lastName: string
  phone: string
  email: string | null
  notes?: string | null
  serviceId: string
  serviceIds?: string[]
  employeeId?: string | null
  startAt: Date | null
  /** Admin-only override for individualized appointments (e.g. colouring). */
  durationMinutesOverride?: number | null
  source: 'ONLINE' | 'MANUAL'
  internalNote: string | null
  idempotencyKey: string | null
  /** Manual bookings set this false; online bookings keep true. */
  enforceAdvanceRestrictions: boolean
  now?: Date
}

export type CreateReservationResult =
  | {
      ok: true
      reservationId: string
      status: 'PENDING' | 'CONFIRMED'
      managementToken: string | null
      reused: boolean
      startAt?: string | null
      serviceName?: string
      durationMinutes?: number
      employeeId?: string | null
      employeeName?: string | null
      timeZone?: string
      salonName?: string
      salonAddress?: string
      salonPhone?: string
    }
  | { ok: false; code: 'UNAVAILABLE' | 'SERVICE_INACTIVE' | 'NOT_FOUND'; message: string }

async function loadEmployeeEnvelopeCached(
  db: Firestore,
  salonId: string,
  employeeId: string,
  cache: Map<string, EmployeeAvailabilityEnvelope>,
): Promise<EmployeeAvailabilityEnvelope> {
  const cached = cache.get(employeeId)
  if (cached) return cached
  const envelope = await loadEmployeeAvailabilityEnvelope(db, salonId, employeeId)
  cache.set(employeeId, envelope)
  return envelope
}

async function resolveBookingTargets(
  db: Firestore,
  salonId: string,
  serviceIds: string[],
  requestedEmployeeId: string | null,
  serviceAllowedEmployees: ReadonlyArray<readonly string[] | undefined> = [],
): Promise<
  | {
      ok: true
      featureEnabled: boolean
      employeeIds: Array<string | null>
      candidates: BookingCandidateEmployee[]
    }
  | { ok: false; code: 'NOT_FOUND'; message: string }
> {
  const featureEnabled = isEmployeeManagementEnabled()
  const loaded = featureEnabled
    ? await loadBookingCandidates(db, salonId, serviceIds, serviceAllowedEmployees)
    : { candidates: [], hasAnyBookableEmployee: false }
  const targets = resolveEmployeeIdsToCheck({
    featureEnabled,
    candidates: loaded.candidates,
    requestedEmployeeId,
    hasAnyBookableEmployee: loaded.hasAnyBookableEmployee,
  })
  if (!targets.ok) {
    return { ok: false, code: 'NOT_FOUND', message: 'Selected employee not found.' }
  }
  return {
    ok: true,
    featureEnabled,
    employeeIds: targets.employeeIds,
    candidates: loaded.candidates,
  }
}

function candidatesForLoop(
  employeeIds: Array<string | null>,
  allCandidates: BookingCandidateEmployee[],
): Array<BookingCandidateEmployee | null> {
  if (employeeIds.length === 1 && employeeIds[0] === null) {
    return [null]
  }
  const byId = new Map(allCandidates.map((emp) => [emp.id, emp]))
  return employeeIds.map((id) => (id ? (byId.get(id) ?? null) : null))
}

export function lockIdForStart(startAt: Date, employeeId?: string | null): string {
  const base = startAt.toISOString().replace(/[:.]/g, '-')
  return employeeId ? `${employeeId}_${base}` : base
}

/** Snapshot label for a booking: bilingual when DE/IT differ, with legacy `name` fallback. */
function bilingualLabel(service: Record<string, unknown>): string {
  const nameDe = String(service.nameDe ?? '').trim()
  const nameIt = String(service.nameIt ?? '').trim()
  if (nameDe && nameIt && nameDe !== nameIt) return `${nameDe} / ${nameIt}`
  if (nameDe || nameIt) return nameDe || nameIt
  return String(service.name ?? '').trim()
}

type ResolvedBookingServices =
  | {
      ok: true
      serviceIds: string[]
      serviceName: string
      durationMinutes: number
      priceCents: number
      requestOnly: boolean
      /**
       * Per-service confirmation override when services specify `bookingMode`:
       * - `'MANUAL'` if any service is `REQUEST_WITH_DATE` or `REQUEST_NO_DATE`
       * - `'AUTOMATIC'` if all services explicitly specify `ONLINE`
       * - `null` if any service is legacy (no `bookingMode`), falling back to salon settings.
       */
      serviceConfirmationOverride: 'AUTOMATIC' | 'MANUAL' | null
      serviceAllowedEmployees: ReadonlyArray<readonly string[]>
    }
  | { ok: false; code: 'NOT_FOUND' | 'SERVICE_INACTIVE'; message: string }

export const MAX_BOOKING_SERVICES = 15

async function loadActiveServicesForBooking(
  db: Firestore,
  salonId: string,
  rawIds: string[],
): Promise<ResolvedBookingServices> {
  const uniqueIds = Array.from(new Set(rawIds.map((id) => id.trim()).filter(Boolean)))
  if (uniqueIds.length === 0) {
    return { ok: false, code: 'NOT_FOUND', message: 'Service not found.' }
  }
  if (uniqueIds.length > MAX_BOOKING_SERVICES) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      message: `At most ${MAX_BOOKING_SERVICES} services can be booked at once.`,
    }
  }

  const snaps = await Promise.all(
    uniqueIds.map((id) =>
      db.collection('salons').doc(salonId).collection('services').doc(id).get(),
    ),
  )

  let durationMinutes = 0
  let priceCents = 0
  let requestOnly = false
  let requiresManualConfirmation = false
  let allExplicitOnline = true
  const labels: string[] = []
  const serviceAllowedEmployees: string[][] = []

  for (const snap of snaps) {
    if (!snap.exists) {
      return { ok: false, code: 'NOT_FOUND', message: 'Service not found.' }
    }
    const data = snap.data()!
    const bookingMode = typeof data.bookingMode === 'string' ? data.bookingMode : null
    if (!data.active || bookingMode === 'DISABLED') {
      return { ok: false, code: 'SERVICE_INACTIVE', message: 'Service is not active.' }
    }
    const effectiveMode = bookingMode ?? (data.requestOnly === true ? 'REQUEST_NO_DATE' : null)
    if (effectiveMode === 'REQUEST_NO_DATE') {
      requestOnly = true
      requiresManualConfirmation = true
      allExplicitOnline = false
    } else if (effectiveMode === 'REQUEST_WITH_DATE') {
      requiresManualConfirmation = true
      allExplicitOnline = false
    } else if (effectiveMode !== 'ONLINE') {
      allExplicitOnline = false
    }
    const minDuration = Number(data.durationMinutes)
    const maxDuration = Number(data.durationMaxMinutes ?? minDuration)
    durationMinutes += Math.max(minDuration, maxDuration)
    priceCents += Number(data.priceCents)
    labels.push(bilingualLabel(data))
    serviceAllowedEmployees.push(
      Array.isArray(data.allowedEmployeeIds)
        ? data.allowedEmployeeIds.filter((item): item is string => typeof item === 'string')
        : [],
    )
  }

  const serviceConfirmationOverride = requiresManualConfirmation
    ? 'MANUAL'
    : allExplicitOnline
      ? 'AUTOMATIC'
      : null

  return {
    ok: true,
    serviceIds: uniqueIds,
    serviceName: labels.join(' + '),
    durationMinutes,
    priceCents,
    requestOnly,
    serviceConfirmationOverride,
    serviceAllowedEmployees,
  }
}

/**
 * Transactional create shared by online and manual booking.
 * Revalidates availability inside the transaction and takes a slot lock
 * so concurrent overlapping creates cannot both succeed.
 */
export async function createReservationTransactional(
  input: CreateReservationInput,
  db: Firestore = getFirestore(),
  salonId?: string,
): Promise<CreateReservationResult> {
  const context = await loadSalonContext(db, salonId)
  const now = input.now ?? new Date()
  const requestedServiceIds =
    input.serviceIds && input.serviceIds.length > 0 ? input.serviceIds : [input.serviceId]
  const resolvedServices = await loadActiveServicesForBooking(
    db,
    context.salonId,
    requestedServiceIds,
  )

  if (!resolvedServices.ok) {
    return resolvedServices
  }

  const {
    durationMinutes: defaultDurationMinutes,
    priceCents,
    serviceName,
    serviceIds,
    requestOnly,
    serviceConfirmationOverride,
    serviceAllowedEmployees,
  } = resolvedServices
  const durationMinutes =
    parseDurationOverride(input.durationMinutesOverride) ?? defaultDurationMinutes
  const isUnscheduledRequest = input.source === 'ONLINE' && requestOnly

  if (!isUnscheduledRequest && input.startAt === null) {
    return { ok: false, code: 'UNAVAILABLE', message: 'Timeslot is required.' }
  }

  if (input.idempotencyKey) {
    const existing = await db
      .collection('salons')
      .doc(context.salonId)
      .collection('reservations')
      .where('idempotencyKey', '==', input.idempotencyKey)
      .limit(1)
      .get()
    if (!existing.empty) {
      const doc = existing.docs[0]
      const existingData = doc.data()
      return {
        ok: true,
        reservationId: doc.id,
        status: existingData.status === 'PENDING' ? 'PENDING' : 'CONFIRMED',
        managementToken: null,
        reused: true,
        startAt:
          typeof existingData.startAt === 'string' && existingData.startAt.trim()
            ? existingData.startAt
            : null,
      }
    }
  }

  const requestedEmployeeId =
    typeof input.employeeId === 'string' && input.employeeId.trim() ? input.employeeId.trim() : null
  const bookingTargets = await resolveBookingTargets(
    db,
    context.salonId,
    serviceIds,
    requestedEmployeeId,
    serviceAllowedEmployees,
  )
  if (!bookingTargets.ok) {
    return bookingTargets
  }

  const reservationRef = db
    .collection('salons')
    .doc(context.salonId)
    .collection('reservations')
    .doc()
  const managementToken = randomBytes(32).toString('base64url')
  const managementTokenHash = hashManagementToken(managementToken)
  const createdAt = now.toISOString()

  if (isUnscheduledRequest) {
    const requestedEmployee =
      requestedEmployeeId !== null
        ? (bookingTargets.candidates.find((emp) => emp.id === requestedEmployeeId) ?? null)
        : null

    await reservationRef.set({
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      email: input.email,
      notes: input.notes ?? null,
      serviceId: serviceIds[0],
      serviceIds,
      serviceName,
      durationMinutes,
      priceCents,
      employeeId: requestedEmployee?.id ?? null,
      employeeName: requestedEmployee?.displayName ?? null,
      startAt: null,
      endAt: null,
      status: 'PENDING',
      source: input.source,
      managementTokenHash,
      internalNote: input.internalNote,
      idempotencyKey: input.idempotencyKey,
      createdAt,
      updatedAt: createdAt,
    })

    return {
      ok: true,
      reservationId: reservationRef.id,
      status: 'PENDING',
      managementToken,
      reused: false,
      startAt: null,
      serviceName,
      durationMinutes,
      employeeId: requestedEmployee?.id ?? null,
      employeeName: requestedEmployee?.displayName ?? null,
      timeZone: context.timeZone,
      salonName: context.salonName,
      salonAddress: context.salonAddress,
      salonPhone: context.salonPhone,
    }
  }

  const scheduledStartAt = input.startAt!
  const endAt = new Date(scheduledStartAt.getTime() + durationMinutes * 60_000)

  if (bookingTargets.featureEnabled && bookingTargets.employeeIds.length === 0) {
    return { ok: false, code: 'UNAVAILABLE', message: 'Timeslot is not available.' }
  }
  const candidateEmployees = candidatesForLoop(
    bookingTargets.employeeIds,
    bookingTargets.candidates,
  )
  const envelopeCache = new Map<string, EmployeeAvailabilityEnvelope>()
  if (bookingTargets.featureEnabled) {
    await Promise.all(
      candidateEmployees
        .filter((emp): emp is BookingCandidateEmployee => emp !== null)
        .map((emp) => loadEmployeeEnvelopeCached(db, context.salonId, emp.id, envelopeCache)),
    )
  }

  const slotLocksCol = db.collection('salons').doc(context.salonId).collection('slotLocks')

  const effectiveConfirmationMode = serviceConfirmationOverride ?? context.settings.confirmationMode
  const status =
    input.source === 'MANUAL' || effectiveConfirmationMode === 'AUTOMATIC' ? 'CONFIRMED' : 'PENDING'

  let resolvedEmployee: ActiveEmployee | null = null

  try {
    resolvedEmployee = await db.runTransaction(async (tx): Promise<ActiveEmployee | null> => {
      const lockRefs = candidateEmployees.map((emp) =>
        slotLocksCol.doc(lockIdForStart(scheduledStartAt, emp?.id ?? null)),
      )
      const lockSnaps = await Promise.all(lockRefs.map((ref) => tx.get(ref)))

      // Re-read blocking reservations overlapping this window inside the transaction.
      const overlapQuery = db
        .collection('salons')
        .doc(context.salonId)
        .collection('reservations')
        .where('startAt', '<', endAt.toISOString())
      const overlapSnap = await tx.get(overlapQuery)
      const overlappingReservations = overlapSnap.docs
        .filter((doc) => {
          const data = doc.data()
          if (data[DEMO_RESERVATION_FLAG] === true) return false
          if (data.status !== 'PENDING' && data.status !== 'CONFIRMED') return false
          const existingEnd = new Date(String(data.endAt))
          return existingEnd.getTime() > scheduledStartAt.getTime()
        })
        .map((doc) => ({
          employeeId: typeof doc.data().employeeId === 'string' ? doc.data().employeeId : null,
          startAt: new Date(String(doc.data().startAt)),
          endAt: new Date(String(doc.data().endAt)),
        }))

      const blocksSnap = await tx.get(
        db
          .collection('salons')
          .doc(context.salonId)
          .collection('blockedSlots')
          .where('startAt', '<', endAt.toISOString()),
      )
      const overlappingBlocks = blocksSnap.docs
        .filter((doc) => new Date(String(doc.data().endAt)).getTime() > scheduledStartAt.getTime())
        .map((doc) => ({
          employeeId: typeof doc.data().employeeId === 'string' ? doc.data().employeeId : null,
          startAt: new Date(String(doc.data().startAt)),
          endAt: new Date(String(doc.data().endAt)),
        }))

      let chosenEmployee: ActiveEmployee | null = null
      let chosenLockRef = lockRefs[0]
      let foundAvailable = false

      for (let i = 0; i < candidateEmployees.length; i += 1) {
        if (lockSnaps[i].exists) continue
        const candidate = candidateEmployees[i]
        const empId = candidate?.id ?? null
        const busy = [
          ...overlappingReservations.filter(
            (r) => !empId || !r.employeeId || r.employeeId === empId,
          ),
          ...overlappingBlocks.filter((b) => !empId || !b.employeeId || b.employeeId === empId),
        ].map((item) => ({ startAt: item.startAt, endAt: item.endAt }))

        const employeeEnvelope =
          bookingTargets.featureEnabled && empId ? envelopeCache.get(empId) : undefined
        const available = isSlotAvailable({
          startAt: scheduledStartAt,
          durationMinutes,
          timeZone: context.timeZone,
          weekly: context.weekly,
          holidays: context.holidays,
          dayExceptions: context.dayExceptions,
          busy,
          settings: context.settings,
          now,
          enforceAdvanceRestrictions: input.enforceAdvanceRestrictions,
          employeeEnvelope,
        })
        if (available) {
          chosenEmployee = candidate
          chosenLockRef = lockRefs[i]
          foundAvailable = true
          break
        }
      }

      if (!foundAvailable) {
        throw new Error('UNAVAILABLE')
      }

      tx.set(chosenLockRef, {
        reservationId: reservationRef.id,
        employeeId: chosenEmployee?.id ?? null,
        startAt: scheduledStartAt.toISOString(),
        endAt: endAt.toISOString(),
        createdAt,
      })

      tx.set(reservationRef, {
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        email: input.email,
        notes: input.notes ?? null,
        serviceId: serviceIds[0],
        serviceIds,
        serviceName,
        durationMinutes,
        priceCents,
        employeeId: chosenEmployee?.id ?? null,
        employeeName: chosenEmployee?.displayName ?? null,
        startAt: scheduledStartAt.toISOString(),
        endAt: endAt.toISOString(),
        status,
        source: input.source,
        managementTokenHash,
        internalNote: input.internalNote,
        idempotencyKey: input.idempotencyKey,
        createdAt,
        updatedAt: createdAt,
      })

      return chosenEmployee
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAVAILABLE') {
      return { ok: false, code: 'UNAVAILABLE', message: 'Timeslot is not available.' }
    }
    throw error
  }

  return {
    ok: true,
    reservationId: reservationRef.id,
    status,
    managementToken,
    reused: false,
    startAt: scheduledStartAt.toISOString(),
    serviceName,
    durationMinutes,
    employeeId: resolvedEmployee?.id ?? null,
    employeeName: resolvedEmployee?.displayName ?? null,
    timeZone: context.timeZone,
    salonName: context.salonName,
    salonAddress: context.salonAddress,
    salonPhone: context.salonPhone,
  }
}

export type UpdateReservationInput = {
  reservationId: string
  firstName: string
  lastName: string
  phone: string
  email: string | null
  serviceId: string
  serviceIds?: string[]
  employeeId?: string | null
  startAt: Date
  /** Admin-only override for individualized appointments (e.g. colouring). */
  durationMinutesOverride?: number | null
  internalNote: string | null
  /** When true, transitions a PENDING reservation to CONFIRMED upon saving. */
  confirmIfPending?: boolean
  enforceAdvanceRestrictions: boolean
  now?: Date
}

export type UpdateReservationResult =
  | {
      ok: true
      reservationId: string
      status: 'PENDING' | 'CONFIRMED'
      serviceName: string
      durationMinutes: number
    }
  | {
      ok: false
      code: 'UNAVAILABLE' | 'SERVICE_INACTIVE' | 'NOT_FOUND' | 'INACTIVE'
      message: string
    }

/**
 * Admin edit: change services, time, and customer fields for an active reservation.
 * Moves the slot lock when `startAt` changes.
 */
export async function updateReservationTransactional(
  input: UpdateReservationInput,
  db: Firestore = getFirestore(),
  salonId?: string,
): Promise<UpdateReservationResult> {
  const context = await loadSalonContext(db, salonId)
  const now = input.now ?? new Date()
  const reservationRef = db
    .collection('salons')
    .doc(context.salonId)
    .collection('reservations')
    .doc(input.reservationId)

  const existingSnap = await reservationRef.get()
  if (!existingSnap.exists) {
    return { ok: false, code: 'NOT_FOUND', message: 'Reservation not found.' }
  }
  const existing = existingSnap.data()!
  const status = String(existing.status)
  if (status !== 'PENDING' && status !== 'CONFIRMED') {
    return { ok: false, code: 'INACTIVE', message: 'Reservation cannot be edited.' }
  }

  const requestedServiceIds =
    input.serviceIds && input.serviceIds.length > 0 ? input.serviceIds : [input.serviceId]
  const resolvedServices = await loadActiveServicesForBooking(
    db,
    context.salonId,
    requestedServiceIds,
  )
  if (!resolvedServices.ok) {
    return resolvedServices
  }

  const {
    durationMinutes: defaultDurationMinutes,
    priceCents,
    serviceName,
    serviceIds,
    serviceAllowedEmployees,
  } = resolvedServices
  const durationMinutes =
    parseDurationOverride(input.durationMinutesOverride) ?? defaultDurationMinutes
  const newStartAt = input.startAt
  const newEndAt = new Date(newStartAt.getTime() + durationMinutes * 60_000)
  const hasOldStartAt = typeof existing.startAt === 'string' && existing.startAt.trim().length > 0
  const oldStartAt = hasOldStartAt ? new Date(existing.startAt) : null
  const oldEmpId =
    typeof existing.employeeId === 'string' && existing.employeeId.trim()
      ? existing.employeeId.trim()
      : null
  let empId = oldEmpId
  let empName: string | null =
    typeof existing.employeeName === 'string' && existing.employeeName.trim()
      ? existing.employeeName.trim()
      : null
  if (input.employeeId !== undefined) {
    const requestedEmpId =
      typeof input.employeeId === 'string' && input.employeeId.trim()
        ? input.employeeId.trim()
        : null
    if (requestedEmpId) {
      const bookingTargets = await resolveBookingTargets(
        db,
        context.salonId,
        serviceIds,
        requestedEmpId,
        serviceAllowedEmployees,
      )
      if (!bookingTargets.ok) {
        return bookingTargets
      }
      const matched = bookingTargets.candidates.find((emp) => emp.id === requestedEmpId)
      if (!matched) {
        return { ok: false, code: 'NOT_FOUND', message: 'Selected employee not found.' }
      }
      empId = matched.id
      empName = matched.displayName
    } else {
      empId = null
      empName = null
    }
  }
  const featureEnabled = isEmployeeManagementEnabled()
  let employeeEnvelope: EmployeeAvailabilityEnvelope | undefined
  const anyAssignEnvelopeCache = new Map<string, EmployeeAvailabilityEnvelope>()
  let anyAssignCandidates: Array<BookingCandidateEmployee | null> = []
  if (featureEnabled && empId) {
    employeeEnvelope = await loadEmployeeAvailabilityEnvelope(db, context.salonId, empId)
  } else if (featureEnabled && !empId) {
    const bookingTargets = await resolveBookingTargets(
      db,
      context.salonId,
      serviceIds,
      null,
      serviceAllowedEmployees,
    )
    if (!bookingTargets.ok || bookingTargets.employeeIds.length === 0) {
      return { ok: false, code: 'UNAVAILABLE', message: 'Timeslot is not available.' }
    }
    anyAssignCandidates = candidatesForLoop(bookingTargets.employeeIds, bookingTargets.candidates)
    await Promise.all(
      anyAssignCandidates
        .filter((emp): emp is BookingCandidateEmployee => emp !== null)
        .map((emp) =>
          loadEmployeeEnvelopeCached(db, context.salonId, emp.id, anyAssignEnvelopeCache),
        ),
    )
  }
  const slotLocksCol = db.collection('salons').doc(context.salonId).collection('slotLocks')
  const oldLockRef =
    oldStartAt && !Number.isNaN(oldStartAt.getTime())
      ? slotLocksCol.doc(lockIdForStart(oldStartAt, oldEmpId))
      : null
  const assignedLockRef = slotLocksCol.doc(lockIdForStart(newStartAt, empId))
  const anyAssignLockRefs =
    featureEnabled && !empId
      ? anyAssignCandidates.map((candidate) =>
          slotLocksCol.doc(lockIdForStart(newStartAt, candidate?.id ?? null)),
        )
      : []
  const updatedAt = now.toISOString()

  try {
    await db.runTransaction(async (tx) => {
      const fresh = await tx.get(reservationRef)
      if (!fresh.exists) throw new Error('NOT_FOUND')
      const freshData = fresh.data()!
      const freshStatus = String(freshData.status)
      if (freshStatus !== 'PENDING' && freshStatus !== 'CONFIRMED') throw new Error('INACTIVE')

      const overlapSnap = await tx.get(
        db
          .collection('salons')
          .doc(context.salonId)
          .collection('reservations')
          .where('startAt', '<', newEndAt.toISOString()),
      )
      const overlappingReservations = overlapSnap.docs
        .filter((doc) => {
          if (doc.id === input.reservationId) return false
          const data = doc.data()
          if (data[DEMO_RESERVATION_FLAG] === true) return false
          if (data.status !== 'PENDING' && data.status !== 'CONFIRMED') return false
          return new Date(String(data.endAt)).getTime() > newStartAt.getTime()
        })
        .map((doc) => {
          const data = doc.data()
          return {
            employeeId:
              typeof data.employeeId === 'string' && data.employeeId.trim()
                ? data.employeeId.trim()
                : null,
            startAt: new Date(String(data.startAt)),
            endAt: new Date(String(data.endAt)),
          }
        })

      const blocksSnap = await tx.get(
        db
          .collection('salons')
          .doc(context.salonId)
          .collection('blockedSlots')
          .where('startAt', '<', newEndAt.toISOString()),
      )
      const overlappingBlocks = blocksSnap.docs
        .filter((doc) => new Date(String(doc.data().endAt)).getTime() > newStartAt.getTime())
        .map((doc) => {
          const data = doc.data()
          return {
            employeeId:
              typeof data.employeeId === 'string' && data.employeeId.trim()
                ? data.employeeId.trim()
                : null,
            startAt: new Date(String(data.startAt)),
            endAt: new Date(String(data.endAt)),
          }
        })

      const oldLockSnap = oldLockRef ? await tx.get(oldLockRef) : null

      let chosenEmpId = empId
      let chosenEmpName = empName
      let chosenLockRef = assignedLockRef
      let available = false

      if (featureEnabled && !empId) {
        const lockSnaps = await Promise.all(anyAssignLockRefs.map((ref) => tx.get(ref)))
        for (let i = 0; i < anyAssignCandidates.length; i += 1) {
          const lockSnap = lockSnaps[i]
          if (lockSnap.exists && lockSnap.data()?.reservationId !== input.reservationId) {
            continue
          }
          const candidate = anyAssignCandidates[i]
          const candidateId = candidate?.id ?? null
          const candidateBusy = [
            ...overlappingReservations.filter(
              (r) => !candidateId || !r.employeeId || r.employeeId === candidateId,
            ),
            ...overlappingBlocks.filter(
              (b) => !candidateId || !b.employeeId || b.employeeId === candidateId,
            ),
          ].map((item) => ({ startAt: item.startAt, endAt: item.endAt }))
          if (
            isSlotAvailable({
              startAt: newStartAt,
              durationMinutes,
              timeZone: context.timeZone,
              weekly: context.weekly,
              holidays: context.holidays,
              dayExceptions: context.dayExceptions,
              busy: candidateBusy,
              settings: context.settings,
              now,
              enforceAdvanceRestrictions: input.enforceAdvanceRestrictions,
              employeeEnvelope: candidateId ? anyAssignEnvelopeCache.get(candidateId) : undefined,
            })
          ) {
            chosenEmpId = candidateId
            chosenEmpName = candidate?.displayName ?? null
            chosenLockRef = anyAssignLockRefs[i]
            available = true
            break
          }
        }
      } else {
        const newLockSnap = await tx.get(assignedLockRef)
        if (newLockSnap.exists && newLockSnap.data()?.reservationId !== input.reservationId) {
          throw new Error('UNAVAILABLE')
        }
        const busyForAssigned = [
          ...overlappingReservations.filter(
            (r) => !empId || !r.employeeId || r.employeeId === empId,
          ),
          ...overlappingBlocks.filter((b) => !empId || !b.employeeId || b.employeeId === empId),
        ].map((item) => ({ startAt: item.startAt, endAt: item.endAt }))
        available = isSlotAvailable({
          startAt: newStartAt,
          durationMinutes,
          timeZone: context.timeZone,
          weekly: context.weekly,
          holidays: context.holidays,
          dayExceptions: context.dayExceptions,
          busy: busyForAssigned,
          settings: context.settings,
          now,
          enforceAdvanceRestrictions: input.enforceAdvanceRestrictions,
          employeeEnvelope,
        })
        if (available) {
          chosenLockRef = assignedLockRef
        }
      }
      if (!available) throw new Error('UNAVAILABLE')

      const sameLock = oldLockRef !== null && oldLockRef.path === chosenLockRef.path
      if (!sameLock) {
        if (
          oldLockRef &&
          oldLockSnap?.exists &&
          oldLockSnap.data()?.reservationId === input.reservationId
        ) {
          tx.delete(oldLockRef)
        }
        tx.set(chosenLockRef, {
          reservationId: input.reservationId,
          employeeId: chosenEmpId,
          startAt: newStartAt.toISOString(),
          endAt: newEndAt.toISOString(),
          createdAt: updatedAt,
        })
      } else {
        const existingLock = await tx.get(chosenLockRef)
        tx.set(chosenLockRef, {
          reservationId: input.reservationId,
          employeeId: chosenEmpId,
          startAt: newStartAt.toISOString(),
          endAt: newEndAt.toISOString(),
          createdAt: String(existingLock.data()?.createdAt ?? updatedAt),
        })
      }

      const nextStatus =
        freshStatus === 'PENDING' && input.confirmIfPending === true ? 'CONFIRMED' : freshStatus

      tx.update(reservationRef, {
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        email: input.email,
        serviceId: serviceIds[0],
        serviceIds,
        serviceName,
        durationMinutes,
        priceCents,
        employeeId: chosenEmpId,
        employeeName: chosenEmpName,
        startAt: newStartAt.toISOString(),
        endAt: newEndAt.toISOString(),
        status: nextStatus,
        internalNote: input.internalNote,
        updatedAt,
      })
    })
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'UNAVAILABLE') {
        return { ok: false, code: 'UNAVAILABLE', message: 'Timeslot is not available.' }
      }
      if (error.message === 'NOT_FOUND') {
        return { ok: false, code: 'NOT_FOUND', message: 'Reservation not found.' }
      }
      if (error.message === 'INACTIVE') {
        return { ok: false, code: 'INACTIVE', message: 'Reservation cannot be edited.' }
      }
    }
    throw error
  }

  const finalStatus =
    status === 'PENDING' && input.confirmIfPending === true
      ? 'CONFIRMED'
      : status === 'PENDING'
        ? 'PENDING'
        : 'CONFIRMED'

  return {
    ok: true,
    reservationId: input.reservationId,
    status: finalStatus,
    serviceName,
    durationMinutes,
  }
}

export async function previewAvailableSlots(input: {
  serviceId?: string
  serviceIds?: string[]
  employeeId?: string | null
  fromDateYmd: string
  toDateYmd: string
  now?: Date
  db?: Firestore
  salonId?: string
  context?: SalonContext
  enforceAdvanceRestrictions?: boolean
  /** Admin edit: ignore this reservation while using selected services’ duration. */
  excludeReservationId?: string
  /** Admin-only custom duration override (minutes). */
  durationMinutesOverride?: number | null
  /**
   * Moving an existing booking: use its stored duration (the service may have
   * changed or been deactivated since) and ignore its own time as busy.
   */
  reschedule?: {
    reservationId: string
    durationMinutes: number
    employeeId?: string | null
    serviceIds?: string[]
  }
}): Promise<{ startAt: string; endAt: string }[]> {
  const db = input.db ?? getFirestore()
  const context = input.context ?? (await loadSalonContext(db, input.salonId))
  const requestedIds =
    input.reschedule?.serviceIds && input.reschedule.serviceIds.length > 0
      ? input.reschedule.serviceIds
      : input.serviceIds && input.serviceIds.length > 0
        ? input.serviceIds
        : input.serviceId
          ? [input.serviceId]
          : []
  let durationMinutes: number
  let serviceAllowedEmployees: ReadonlyArray<readonly string[]> = []
  if (input.reschedule) {
    durationMinutes = input.reschedule.durationMinutes
    if (requestedIds.length > 0) {
      const snaps = await Promise.all(
        requestedIds.map((id) =>
          db.collection('salons').doc(context.salonId).collection('services').doc(id).get(),
        ),
      )
      serviceAllowedEmployees = snaps.map((snap) => {
        const data = snap.exists ? snap.data() : undefined
        return Array.isArray(data?.allowedEmployeeIds)
          ? data.allowedEmployeeIds.filter((item): item is string => typeof item === 'string')
          : []
      })
    }
  } else {
    const resolved = await loadActiveServicesForBooking(db, context.salonId, requestedIds)
    if (!resolved.ok) {
      return []
    }
    durationMinutes =
      parseDurationOverride(input.durationMinutesOverride) ?? resolved.durationMinutes
    serviceAllowedEmployees = resolved.serviceAllowedEmployees
  }
  const rangeStart = new Date(`${input.fromDateYmd}T00:00:00.000Z`)
  const rangeEnd = new Date(`${input.toDateYmd}T23:59:59.999Z`)
  const requestedEmployeeId =
    input.reschedule?.employeeId ??
    (typeof input.employeeId === 'string' && input.employeeId.trim()
      ? input.employeeId.trim()
      : null)
  const bookingTargets = await resolveBookingTargets(
    db,
    context.salonId,
    requestedIds,
    requestedEmployeeId,
    serviceAllowedEmployees,
  )
  if (!bookingTargets.ok) {
    return []
  }
  if (bookingTargets.featureEnabled && bookingTargets.employeeIds.length === 0) {
    return []
  }
  const envelopeCache = new Map<string, EmployeeAvailabilityEnvelope>()
  if (bookingTargets.featureEnabled) {
    await Promise.all(
      bookingTargets.employeeIds
        .filter((id): id is string => typeof id === 'string')
        .map((id) => loadEmployeeEnvelopeCached(db, context.salonId, id, envelopeCache)),
    )
  }

  const slotMap = new Map<string, { startAt: string; endAt: string }>()
  for (const empId of bookingTargets.employeeIds) {
    const busy = await loadBusyIntervals(
      db,
      context.salonId,
      rangeStart,
      rangeEnd,
      input.excludeReservationId ?? input.reschedule?.reservationId,
      empId,
    )
    const slots = listAvailableSlots({
      timeZone: context.timeZone,
      weekly: context.weekly,
      holidays: context.holidays,
      dayExceptions: context.dayExceptions,
      busy,
      durationMinutes,
      settings: context.settings,
      now: input.now ?? new Date(),
      fromDateYmd: input.fromDateYmd,
      toDateYmd: input.toDateYmd,
      enforceAdvanceRestrictions: input.enforceAdvanceRestrictions !== false,
      employeeEnvelope:
        bookingTargets.featureEnabled && empId ? envelopeCache.get(empId) : undefined,
    })
    for (const slot of slots) {
      const startIso = slot.startAt.toISOString()
      if (!slotMap.has(startIso)) {
        slotMap.set(startIso, { startAt: startIso, endAt: slot.endAt.toISOString() })
      }
    }
  }

  return Array.from(slotMap.values()).sort((a, b) => a.startAt.localeCompare(b.startAt))
}
