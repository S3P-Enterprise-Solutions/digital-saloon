import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { getMessaging, type Message } from 'firebase-admin/messaging'

import { getSalonId } from '../config'

export type StaffPushKind = 'created' | 'request' | 'cancelled' | 'rescheduled'

export type StaffPushInput = {
  kind: StaffPushKind
  reservationId: string
  firstName: string
  lastName: string
  serviceName: string
  startAt: Date | null
  employeeId: string | null
  employeeName?: string | null
  timeZone: string
  salonName?: string
}

export type StaffPushTarget = {
  tokenDocId: string
  uid: string
  role: 'admin' | 'employee'
  token: string
  locale: 'de' | 'it'
}

export type StaffPushMessageContent = {
  title: string
  body: string
  link: string
}

export type PushBatchResponseItem = {
  success: boolean
  error?: { code?: string }
}

export type PushBatchSender = (
  messages: Message[],
) => Promise<{ responses: PushBatchResponseItem[] }>

export const PUSH_WAIT_TIMEOUT_MS = 2500

export const STALE_TOKEN_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
])

export function resolveRecipientUids(
  adminUids: readonly string[],
  employeeId: string | null,
): string[] {
  const unique = new Set<string>()
  for (const uid of adminUids) {
    const trimmed = uid.trim()
    if (trimmed) unique.add(trimmed)
  }
  if (employeeId) {
    const trimmed = employeeId.trim()
    if (trimmed) unique.add(trimmed)
  }
  return Array.from(unique)
}

export function buildStaffPushMessage(
  input: StaffPushInput,
  target: Pick<StaffPushTarget, 'role' | 'locale'>,
): StaffPushMessageContent {
  const isIt = target.locale === 'it'
  const intlLocale = isIt ? 'it-IT' : 'de-AT'
  const timeZone = input.timeZone || 'Europe/Vienna'

  const title =
    input.kind === 'request'
      ? isIt
        ? 'Nuova richiesta di appuntamento'
        : 'Neue Terminanfrage'
      : input.kind === 'cancelled'
        ? isIt
          ? 'Appuntamento annullato'
          : 'Termin storniert'
        : input.kind === 'rescheduled'
          ? isIt
            ? 'Appuntamento spostato'
            : 'Termin umgebucht'
          : isIt
            ? 'Nuovo appuntamento'
            : 'Neuer Termin'

  const whenFormatted =
    input.startAt && !Number.isNaN(input.startAt.getTime())
      ? new Intl.DateTimeFormat(intlLocale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          timeZone,
        }).format(input.startAt)
      : null

  const whenLabel = whenFormatted
    ? input.kind === 'rescheduled'
      ? isIt
        ? `Nuovo: ${whenFormatted}`
        : `Neu: ${whenFormatted}`
      : whenFormatted
    : isIt
      ? 'Su richiesta'
      : 'Auf Anfrage'

  const customerName = `${input.firstName} ${input.lastName}`.trim()
  const employeeSuffix =
    target.role === 'admin' && input.employeeName && input.employeeName.trim().length > 0
      ? input.employeeName.trim()
      : null

  const body = [customerName, input.serviceName.trim(), whenLabel, employeeSuffix]
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' · ')

  const link = target.role === 'admin' ? '/admin' : '/employee/bookings'

  return { title, body, link }
}

export function extractStaleTokenDocIds(
  targets: readonly StaffPushTarget[],
  responses: readonly PushBatchResponseItem[],
): string[] {
  const stale: string[] = []
  for (let i = 0; i < Math.min(targets.length, responses.length); i += 1) {
    const response = responses[i]
    const code = response.error?.code
    if (!response.success && code && STALE_TOKEN_ERROR_CODES.has(code)) {
      stale.push(targets[i].tokenDocId)
    }
  }
  return stale
}

export function isEmulatorEnvironment(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.FUNCTIONS_EMULATOR === 'true'
}

export function dedupePushTargets(targets: readonly StaffPushTarget[]): StaffPushTarget[] {
  const byDocId = new Map<string, StaffPushTarget>()
  for (const target of targets) {
    if (!byDocId.has(target.tokenDocId)) {
      byDocId.set(target.tokenDocId, target)
    }
  }
  return Array.from(byDocId.values())
}

/**
 * FCM `webpush.fcmOptions.link` requires an absolute HTTPS URL.
 * Returns null when `PUBLIC_APP_URL` is unset or non-HTTPS; the service worker still
 * resolves relative `data.link` against `self.location.origin` on notification click.
 */
/** Keep in sync with `defaultFaviconByBrand` / `defaultSalonIdByBrand` in `src/brands/brandKey.ts`. */
const NOTIFICATION_ICON_BY_SALON_ID: Record<string, string> = {
  salon1500: '/favicon-salon1500.svg',
  hairboutique: '/favicon-hairboutique.svg',
}

export function resolveNotificationIcon(salonId: string): string {
  return NOTIFICATION_ICON_BY_SALON_ID[salonId] ?? '/favicon.svg'
}

export function resolveWebPushFcmLink(
  publicBaseUrl: string | undefined,
  relativeLink: string,
): string | null {
  const trimmed = publicBaseUrl?.trim().replace(/\/+$/, '') ?? ''
  if (!trimmed.startsWith('https://')) return null
  return `${trimmed}${relativeLink}`
}

function toPushTarget(id: string, data: Record<string, unknown>): StaffPushTarget | null {
  const token = typeof data.token === 'string' ? data.token.trim() : ''
  const uid = typeof data.uid === 'string' ? data.uid.trim() : ''
  if (!token || !uid) return null
  return {
    tokenDocId: id,
    uid,
    role: data.role === 'admin' ? 'admin' : 'employee',
    token,
    locale: data.locale === 'it' ? 'it' : 'de',
  }
}

async function loadRecipientTargets(
  db: Firestore,
  salonId: string,
  employeeId: string | null,
): Promise<StaffPushTarget[]> {
  const pushTokensCol = db.collection('salons').doc(salonId).collection('pushTokens')
  const trimmedEmployeeId = employeeId?.trim() ?? ''

  // Query admin tokens directly by role so both Firestore admins and operator-claim admins receive pushes.
  const queries = [pushTokensCol.where('role', '==', 'admin').get()]
  if (trimmedEmployeeId) {
    queries.push(pushTokensCol.where('uid', '==', trimmedEmployeeId).get())
  }

  const snapshots = await Promise.all(queries)
  const rawTargets: StaffPushTarget[] = []
  for (const snap of snapshots) {
    for (const doc of snap.docs) {
      const target = toPushTarget(doc.id, doc.data())
      if (target) rawTargets.push(target)
    }
  }
  return dedupePushTargets(rawTargets)
}

export async function sendStaffPushNotifications(
  input: StaffPushInput,
  options?: {
    db?: Firestore
    salonId?: string
    env?: Record<string, string | undefined>
    sendBatch?: PushBatchSender
  },
): Promise<{ attempted: number; sent: number; pruned: number; simulated: boolean }> {
  const db = options?.db ?? getFirestore()
  const salonId = options?.salonId ?? getSalonId()
  const env = options?.env ?? process.env

  const targets = await loadRecipientTargets(db, salonId, input.employeeId)
  if (targets.length === 0) {
    return { attempted: 0, sent: 0, pruned: 0, simulated: false }
  }

  const icon = resolveNotificationIcon(salonId)

  const built = targets.map((target) => {
    const content = buildStaffPushMessage(input, target)
    const fcmLink = resolveWebPushFcmLink(env.PUBLIC_APP_URL, content.link)
    const message: Message = {
      token: target.token,
      notification: {
        title: content.title,
        body: content.body,
      },
      data: {
        kind: input.kind,
        reservationId: input.reservationId,
        title: content.title,
        body: content.body,
        link: content.link,
        icon,
      },
      ...(fcmLink
        ? {
            webpush: {
              fcmOptions: {
                link: fcmLink,
              },
            },
          }
        : {}),
    }
    return { target, content, message }
  })

  if (!options?.sendBatch && isEmulatorEnvironment(env)) {
    console.info(
      '[push] Emulator mode — skipping live FCM delivery:',
      JSON.stringify(
        built.map((item) => ({
          uid: item.target.uid,
          role: item.target.role,
          title: item.content.title,
          body: item.content.body,
          link: item.content.link,
        })),
      ),
    )
    return { attempted: targets.length, sent: 0, pruned: 0, simulated: true }
  }

  const sender: PushBatchSender =
    options?.sendBatch ?? ((messages) => getMessaging().sendEach(messages))
  const batchResult = await sender(built.map((item) => item.message))
  const sent = batchResult.responses.filter((item) => item.success).length
  const staleDocIds = extractStaleTokenDocIds(targets, batchResult.responses)

  if (staleDocIds.length > 0) {
    const pushTokensCol = db.collection('salons').doc(salonId).collection('pushTokens')
    await Promise.allSettled(staleDocIds.map((docId) => pushTokensCol.doc(docId).delete()))
  }

  return {
    attempted: targets.length,
    sent,
    pruned: staleDocIds.length,
    simulated: false,
  }
}

/** Caps wait and attaches a rejection handler directly so late failures after timeout are never unhandled. */
export async function notifyStaffPushWithBudget(
  input: StaffPushInput,
  options?: {
    db?: Firestore
    salonId?: string
    env?: Record<string, string | undefined>
    sendBatch?: PushBatchSender
  },
): Promise<void> {
  const sendPromise = sendStaffPushNotifications(input, options).catch((error) => {
    console.error('[push] Failed to send staff push notification:', error)
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PUSH_WAIT_TIMEOUT_MS)
  })
  try {
    await Promise.race([sendPromise, timeoutPromise])
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer)
    }
  }
}
