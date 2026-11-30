import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'

import { assertAdmin, assertStaff } from '../authz'
import { functionsRegion, getSalonId } from '../config'
import { extractCustomerNameFromCalendarTitle } from '../customers/matching'
import { isObject } from '../schemas'
import {
  deleteEvent,
  getServiceAccountAccessToken,
  getServiceAccountEmail,
  GoogleApiError,
  isWritableAccessRole,
  stopChannel,
  subscribeToCalendar,
} from './client'
import {
  redactBlockedSlotForViewer,
  resolveEffectivePrivacy,
  type StoredBlockedSlot,
} from './mapping'
import {
  deleteAllSyncedBlockedSlots,
  ensureWatchChannel,
  getValidAccessToken,
  importGoogleCalendarHistory as runHistoryImport,
  integrationDocRef,
  normalizeEmployeeId,
  syncGoogleCalendarForSalon,
  type GoogleCalendarIntegrationDoc,
} from './sync'

export type GoogleCalendarStatusResponse = {
  employeeId: string | null
  configured: boolean
  serviceAccountEmail: string | null
  connected: boolean
  calendarId: string | null
  calendarSummary: string | null
  accessRole: string | null
  lastSyncAt: string | null
  lastSyncStatus: 'OK' | 'ERROR' | null
  lastSyncError: string | null
  lastHistoryImportAt: string | null
  lastHistoryImportCount: number | null
}

function readEmployeeId(data: unknown): string | null {
  if (!isObject(data)) return null
  return normalizeEmployeeId(typeof data.employeeId === 'string' ? data.employeeId : null)
}

function toStatusResponse(
  employeeId: string | null,
  serviceAccountEmail: string | null,
  data: Partial<GoogleCalendarIntegrationDoc> | undefined,
): GoogleCalendarStatusResponse {
  return {
    employeeId,
    configured: serviceAccountEmail !== null,
    serviceAccountEmail,
    connected: Boolean(data?.connected),
    calendarId: data?.calendarId ?? null,
    calendarSummary: data?.calendarSummary ?? null,
    accessRole: data?.accessRole ?? null,
    lastSyncAt: data?.lastSyncAt ?? null,
    lastSyncStatus:
      data?.lastSyncStatus === 'OK' || data?.lastSyncStatus === 'ERROR'
        ? data.lastSyncStatus
        : null,
    lastSyncError: data?.lastSyncError ?? null,
    lastHistoryImportAt: data?.lastHistoryImportAt ?? null,
    lastHistoryImportCount:
      typeof data?.lastHistoryImportCount === 'number' ? data.lastHistoryImportCount : null,
  }
}

export const getGoogleCalendarStatus = onCall({ region: functionsRegion }, async (request) => {
  await assertAdmin(request)
  const employeeId = readEmployeeId(request.data)
  const db = getFirestore()
  const salonId = getSalonId()
  const [serviceAccountEmail, snap] = await Promise.all([
    getServiceAccountEmail(),
    integrationDocRef(db, salonId, employeeId).get(),
  ])
  const data = snap.exists ? (snap.data() as Partial<GoogleCalendarIntegrationDoc>) : undefined
  return toStatusResponse(employeeId, serviceAccountEmail, data)
})

export const connectGoogleCalendar = onCall({ region: functionsRegion }, async (request) => {
  await assertAdmin(request)
  if (!isObject(request.data) || typeof request.data.calendarId !== 'string') {
    throw new HttpsError('invalid-argument', 'calendarId is required.')
  }
  const calendarId = request.data.calendarId.trim()
  if (!calendarId) {
    throw new HttpsError('invalid-argument', 'calendarId is required.')
  }
  const employeeId = readEmployeeId(request.data)

  const token = await getServiceAccountAccessToken()
  if (!token) {
    throw new HttpsError(
      'failed-precondition',
      'Google Calendar service account is not configured on the server.',
    )
  }

  let calendar: { id: string; summary: string; accessRole?: string }
  try {
    calendar = await subscribeToCalendar(token.accessToken, calendarId)
  } catch (err) {
    if (err instanceof GoogleApiError && (err.status === 404 || err.status === 403)) {
      throw new HttpsError(
        'failed-precondition',
        `Calendar "${calendarId}" could not be accessed. Make sure it is shared with ${token.serviceAccountEmail} and the Google Calendar API is enabled.`,
      )
    }
    throw err
  }

  const db = getFirestore()
  const salonId = getSalonId()
  const ref = integrationDocRef(db, salonId, employeeId)
  const prevSnap = await ref.get()
  const prev = prevSnap.exists
    ? (prevSnap.data() as Partial<GoogleCalendarIntegrationDoc>)
    : undefined

  if (prev?.calendarId && prev.calendarId !== calendar.id) {
    await deleteAllSyncedBlockedSlots(db, salonId, employeeId)
  }

  const nowIso = new Date().toISOString()
  await ref.set({
    employeeId,
    connected: true,
    calendarId: calendar.id,
    calendarSummary: calendar.summary,
    accessRole: calendar.accessRole ?? null,
    lastSyncAt: prev?.lastSyncAt ?? null,
    lastSyncStatus: prev?.lastSyncStatus ?? null,
    lastSyncError: null,
    watchChannelId: prev?.watchChannelId ?? null,
    watchResourceId: prev?.watchResourceId ?? null,
    watchChannelToken: prev?.watchChannelToken ?? null,
    watchExpiration: prev?.watchExpiration ?? null,
    updatedAt: nowIso,
  } satisfies GoogleCalendarIntegrationDoc)

  try {
    await ensureWatchChannel(db, salonId, token.accessToken, calendar.id, employeeId, prev)
  } catch (err) {
    console.warn('[googleCalendar] watch registration skipped', err)
  }

  try {
    await syncGoogleCalendarForSalon(db, salonId, employeeId)
  } catch (err) {
    // The calendar is already persisted as connected and syncGoogleCalendarForSalon recorded
    // lastSyncStatus: 'ERROR' + lastSyncError; return the updated status so the UI shows
    // connected state with the sync warning instead of reporting that connect failed.
    console.warn('[googleCalendar] initial sync failed after connect', err)
  }

  try {
    await runHistoryImport(db, salonId, employeeId)
  } catch (err) {
    // Best-effort 2-year historical import on initial connect; can be retried from settings.
    console.warn('[googleCalendar] initial history import failed after connect', err)
  }

  const after = await ref.get()
  return toStatusResponse(
    employeeId,
    token.serviceAccountEmail,
    after.data() as Partial<GoogleCalendarIntegrationDoc> | undefined,
  )
})

export const syncGoogleCalendar = onCall({ region: functionsRegion }, async (request) => {
  await assertAdmin(request)
  const employeeId = readEmployeeId(request.data)
  const db = getFirestore()
  const salonId = getSalonId()
  const result = await syncGoogleCalendarForSalon(db, salonId, employeeId)
  const [serviceAccountEmail, after] = await Promise.all([
    getServiceAccountEmail(),
    integrationDocRef(db, salonId, employeeId).get(),
  ])
  return {
    ...result,
    status: toStatusResponse(
      employeeId,
      serviceAccountEmail,
      after.data() as Partial<GoogleCalendarIntegrationDoc> | undefined,
    ),
  }
})

export const importGoogleCalendarHistory = onCall({ region: functionsRegion }, async (request) => {
  await assertAdmin(request)
  const employeeId = readEmployeeId(request.data)
  const db = getFirestore()
  const salonId = getSalonId()
  const result = await runHistoryImport(db, salonId, employeeId)
  const [serviceAccountEmail, after] = await Promise.all([
    getServiceAccountEmail(),
    integrationDocRef(db, salonId, employeeId).get(),
  ])
  return {
    ...result,
    status: toStatusResponse(
      employeeId,
      serviceAccountEmail,
      after.data() as Partial<GoogleCalendarIntegrationDoc> | undefined,
    ),
  }
})

export const listBlockedSlotsInRange = onCall({ region: functionsRegion }, async (request) => {
  const viewer = await assertStaff(request)
  if (!isObject(request.data)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }
  const rangeStartIso =
    typeof request.data.rangeStartIso === 'string' ? request.data.rangeStartIso.trim() : ''
  const rangeEndIso =
    typeof request.data.rangeEndIso === 'string' ? request.data.rangeEndIso.trim() : ''
  const rangeStartMs = new Date(rangeStartIso).getTime()
  const rangeEndMs = new Date(rangeEndIso).getTime()
  if (
    !Number.isFinite(rangeStartMs) ||
    !Number.isFinite(rangeEndMs) ||
    rangeEndMs <= rangeStartMs
  ) {
    throw new HttpsError('invalid-argument', 'Valid rangeStartIso and rangeEndIso are required.')
  }

  const db = getFirestore()
  const salonId = getSalonId()
  // Bound the lower startAt to 14 days before rangeStart so multi-day/all-day events
  // still overlap without scanning 2 years of historical calendar imports.
  const lowerBoundIso = new Date(rangeStartMs - 14 * 24 * 60 * 60_000).toISOString()
  const snap = await db
    .collection('salons')
    .doc(salonId)
    .collection('blockedSlots')
    .where('startAt', '>=', lowerBoundIso)
    .where('startAt', '<', rangeEndIso)
    .orderBy('startAt', 'asc')
    .get()

  const slots = snap.docs
    .map((doc) => ({
      id: doc.id,
      ...(doc.data() as Omit<StoredBlockedSlot, 'id'>),
    }))
    .filter((slot) => new Date(slot.endAt).getTime() > rangeStartMs)
    .map((slot) => redactBlockedSlotForViewer(slot, viewer))

  return { slots }
})

export const setBlockedSlotPrivacy = onCall({ region: functionsRegion }, async (request) => {
  const viewer = await assertStaff(request)
  if (!isObject(request.data)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }
  const slotId = typeof request.data.slotId === 'string' ? request.data.slotId.trim() : ''
  if (!slotId) {
    throw new HttpsError('invalid-argument', 'slotId is required.')
  }
  if (typeof request.data.isPrivate !== 'boolean') {
    throw new HttpsError('invalid-argument', 'isPrivate boolean is required.')
  }

  const db = getFirestore()
  const salonId = getSalonId()
  const ref = db.collection('salons').doc(salonId).collection('blockedSlots').doc(slotId)
  const snap = await ref.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Calendar event not found.')
  }

  const data = snap.data() as Omit<StoredBlockedSlot, 'id'>
  if (data.source !== 'GOOGLE_CALENDAR') {
    throw new HttpsError(
      'failed-precondition',
      'Only Google Calendar events support privacy toggle.',
    )
  }

  const empId = normalizeEmployeeId(typeof data.employeeId === 'string' ? data.employeeId : null)
  const isOwner = empId !== null ? viewer.uid === empId : viewer.isAdmin
  if (!isOwner) {
    throw new HttpsError(
      'permission-denied',
      'Only the owning stylist can change privacy for this event.',
    )
  }

  const privateOverride = request.data.isPrivate
  const isPrivate = resolveEffectivePrivacy(data.visibility, privateOverride)
  const customerNameKey =
    !isPrivate && !data.allDay && typeof data.title === 'string'
      ? (extractCustomerNameFromCalendarTitle(data.title)?.orderInsensitiveKey ?? null)
      : null
  const updatedAt = new Date().toISOString()

  await ref.update({
    privateOverride,
    isPrivate,
    customerNameKey,
    updatedAt,
  })

  const updated: StoredBlockedSlot = {
    id: snap.id,
    ...data,
    privateOverride,
    isPrivate,
    updatedAt,
  }
  return { slot: redactBlockedSlotForViewer(updated, viewer) }
})

export type DeleteGoogleCalendarEventDeps = {
  getSlot: (
    slotId: string,
  ) => Promise<{
    exists: boolean
    data?: Omit<StoredBlockedSlot, 'id'>
    deleteDoc: () => Promise<void>
  }>
  getAccessToken: (
    employeeId: string | null,
  ) => Promise<{ accessToken: string; integration: GoogleCalendarIntegrationDoc } | null>
  deleteRemoteEvent: (accessToken: string, calendarId: string, eventId: string) => Promise<void>
}

export async function performDeleteGoogleCalendarEvent(
  viewer: { uid: string; isAdmin: boolean },
  rawData: unknown,
  deps: DeleteGoogleCalendarEventDeps,
): Promise<{ deleted: true; slotId: string }> {
  if (!isObject(rawData)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }
  if (rawData.confirmed !== true) {
    throw new HttpsError('invalid-argument', 'Deletion must be confirmed.')
  }
  const slotId = typeof rawData.slotId === 'string' ? rawData.slotId.trim() : ''
  if (!slotId) {
    throw new HttpsError('invalid-argument', 'slotId is required.')
  }

  const slot = await deps.getSlot(slotId)
  if (!slot.exists || !slot.data) {
    throw new HttpsError('not-found', 'Calendar event not found.')
  }

  const data = slot.data
  const googleEventId = typeof data.googleEventId === 'string' ? data.googleEventId.trim() : ''
  if (data.source !== 'GOOGLE_CALENDAR' || !googleEventId) {
    throw new HttpsError(
      'failed-precondition',
      'Only synced Google Calendar events can be deleted here.',
    )
  }

  const empId = normalizeEmployeeId(typeof data.employeeId === 'string' ? data.employeeId : null)
  const isPrivate =
    resolveEffectivePrivacy(data.visibility, data.privateOverride) || Boolean(data.isPrivate)
  const isOwner = empId !== null ? viewer.uid === empId : viewer.isAdmin
  if (!(isOwner || (!isPrivate && viewer.isAdmin))) {
    throw new HttpsError(
      'permission-denied',
      'You do not have permission to delete this calendar event.',
    )
  }

  const auth = await deps.getAccessToken(empId)
  if (!auth || !auth.integration.calendarId) {
    throw new HttpsError('failed-precondition', 'Google Calendar is not connected.')
  }
  if (!isWritableAccessRole(auth.integration.accessRole)) {
    throw new HttpsError(
      'failed-precondition',
      'Google Calendar is connected read-only. Grant write access to delete events.',
    )
  }

  // Delete in Google Calendar first: if Firestore cleanup fails afterward, retrying is
  // idempotent because `deleteEvent` treats 404/410 as already deleted.
  try {
    await deps.deleteRemoteEvent(auth.accessToken, auth.integration.calendarId, googleEventId)
  } catch (err) {
    if (err instanceof GoogleApiError) {
      if (err.status === 403) {
        throw new HttpsError(
          'permission-denied',
          'Google Calendar denied deleting this event. Check calendar write permissions.',
        )
      }
      if (err.status === 401) {
        throw new HttpsError(
          'unauthenticated',
          'Google Calendar authentication failed. Please retry or check calendar credentials.',
        )
      }
      throw new HttpsError(
        'unavailable',
        'Google Calendar is temporarily unavailable. Please try again.',
      )
    }
    throw new HttpsError(
      'unavailable',
      'Could not reach Google Calendar to delete this event. Please try again.',
    )
  }

  try {
    await slot.deleteDoc()
  } catch {
    throw new HttpsError(
      'internal',
      'The event was removed from Google Calendar, but updating the local calendar failed. Please refresh or sync.',
    )
  }

  return { deleted: true as const, slotId }
}

export const deleteGoogleCalendarEvent = onCall({ region: functionsRegion }, async (request) => {
  const viewer = await assertStaff(request)
  const db = getFirestore()
  const salonId = getSalonId()

  return performDeleteGoogleCalendarEvent(viewer, request.data, {
    getSlot: async (slotId) => {
      const ref = db.collection('salons').doc(salonId).collection('blockedSlots').doc(slotId)
      const snap = await ref.get()
      return {
        exists: snap.exists,
        data: snap.exists ? (snap.data() as Omit<StoredBlockedSlot, 'id'>) : undefined,
        deleteDoc: async () => {
          await ref.delete()
        },
      }
    },
    getAccessToken: (empId) => getValidAccessToken(db, salonId, empId),
    deleteRemoteEvent: (accessToken, calendarId, eventId) =>
      deleteEvent(accessToken, calendarId, eventId),
  })
})

export const disconnectGoogleCalendar = onCall({ region: functionsRegion }, async (request) => {
  await assertAdmin(request)
  const employeeId = readEmployeeId(request.data)
  const db = getFirestore()
  const salonId = getSalonId()
  const ref = integrationDocRef(db, salonId, employeeId)
  const auth = await getValidAccessToken(db, salonId, employeeId).catch(() => null)

  if (auth?.integration.watchChannelId && auth?.integration.watchResourceId) {
    try {
      await stopChannel(auth.accessToken, {
        channelId: auth.integration.watchChannelId,
        resourceId: auth.integration.watchResourceId,
      })
    } catch {
      // Best-effort channel stop.
    }
  }

  await deleteAllSyncedBlockedSlots(db, salonId, employeeId)
  await ref.delete()

  const serviceAccountEmail = await getServiceAccountEmail()
  return toStatusResponse(employeeId, serviceAccountEmail, undefined)
})

export const googleCalendarWebhook = onRequest({ region: functionsRegion }, async (req, res) => {
  const channelId = req.header('x-goog-channel-id') ?? ''
  const channelToken = req.header('x-goog-channel-token') ?? ''
  if (!channelId || !channelToken) {
    res.status(400).send('Missing channel headers.')
    return
  }

  const db = getFirestore()
  const salonId = getSalonId()
  const snap = await db
    .collection('salons')
    .doc(salonId)
    .collection('integrations')
    .where('watchChannelId', '==', channelId)
    .limit(1)
    .get()

  if (snap.empty) {
    res.status(200).send('OK')
    return
  }

  const doc = snap.docs[0]
  const data = doc.data() as Partial<GoogleCalendarIntegrationDoc>
  if (!data.connected || data.watchChannelToken !== channelToken) {
    res.status(403).send('Invalid channel.')
    return
  }

  const employeeId = normalizeEmployeeId(data.employeeId)
  const resourceState = req.header('x-goog-resource-state') ?? ''
  if (resourceState !== 'sync') {
    try {
      await syncGoogleCalendarForSalon(db, salonId, employeeId)
    } catch (error) {
      console.error('[googleCalendar] webhook sync failed', error)
    }
  }

  res.status(200).send('OK')
})

export const syncGoogleCalendarSchedule = onSchedule(
  { region: functionsRegion, schedule: 'every 10 minutes' },
  async () => {
    const db = getFirestore()
    const salonId = getSalonId()
    const integrationsSnap = await db
      .collection('salons')
      .doc(salonId)
      .collection('integrations')
      .where('connected', '==', true)
      .get()

    for (const doc of integrationsSnap.docs) {
      const data = doc.data() as Partial<GoogleCalendarIntegrationDoc>
      const employeeId = normalizeEmployeeId(
        data.employeeId ??
          (doc.id.startsWith('googleCalendar_') ? doc.id.slice('googleCalendar_'.length) : null),
      )
      const auth = await getValidAccessToken(db, salonId, employeeId).catch(() => null)
      if (!auth || !auth.integration.calendarId) continue

      const expMs = auth.integration.watchExpiration
        ? new Date(auth.integration.watchExpiration).getTime()
        : 0
      if (!expMs || expMs < Date.now() + 12 * 60 * 60_000) {
        try {
          await ensureWatchChannel(
            db,
            salonId,
            auth.accessToken,
            auth.integration.calendarId,
            employeeId,
            auth.integration,
          )
        } catch (err) {
          console.warn('[googleCalendar] scheduled watch renewal skipped', err)
        }
      }

      await syncGoogleCalendarForSalon(db, salonId, employeeId).catch((err) => {
        console.error('[googleCalendar] scheduled sync failed', { employeeId, err })
      })
    }
  },
)
