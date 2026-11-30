import { createHash } from 'node:crypto'

import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'

import { assertStaff } from '../authz'
import { functionsRegion, getSalonId } from '../config'
import { isObject } from '../schemas'

export const MIN_PUSH_TOKEN_LENGTH = 10
export const MAX_PUSH_TOKEN_LENGTH = 4096

export function hashPushToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function validatePushToken(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpsError('invalid-argument', 'token is required.')
  }
  const trimmed = value.trim()
  if (trimmed.length < MIN_PUSH_TOKEN_LENGTH || trimmed.length > MAX_PUSH_TOKEN_LENGTH) {
    throw new HttpsError('invalid-argument', 'token is invalid.')
  }
  return trimmed
}

export function parsePushLocale(value: unknown): 'de' | 'it' {
  return value === 'it' ? 'it' : 'de'
}

export const registerPushToken = onCall({ region: functionsRegion }, async (request) => {
  const { uid, isAdmin } = await assertStaff(request)
  if (!isObject(request.data)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }

  const token = validatePushToken(request.data.token)
  const locale = parsePushLocale(request.data.locale)
  const tokenId = hashPushToken(token)
  const now = new Date().toISOString()

  const docRef = getFirestore()
    .collection('salons')
    .doc(getSalonId())
    .collection('pushTokens')
    .doc(tokenId)

  const existing = await docRef.get()
  const createdAt =
    existing.exists && typeof existing.data()?.createdAt === 'string'
      ? String(existing.data()?.createdAt)
      : now

  await docRef.set({
    uid,
    role: isAdmin ? 'admin' : 'employee',
    token,
    locale,
    createdAt,
    updatedAt: now,
  })

  return { ok: true as const }
})

export const unregisterPushToken = onCall({ region: functionsRegion }, async (request) => {
  const { uid } = await assertStaff(request)
  if (!isObject(request.data)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }

  const token = validatePushToken(request.data.token)
  const tokenId = hashPushToken(token)

  const docRef = getFirestore()
    .collection('salons')
    .doc(getSalonId())
    .collection('pushTokens')
    .doc(tokenId)

  const existing = await docRef.get()
  if (existing.exists && existing.data()?.uid === uid) {
    await docRef.delete()
  }

  return { ok: true as const }
})
