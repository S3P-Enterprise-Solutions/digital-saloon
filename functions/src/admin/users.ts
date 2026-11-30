import { randomBytes } from 'node:crypto'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'

import { assertAdmin, assertOperator } from '../authz'
import { functionsRegion, getSalonId, isEmployeeManagementEnabled } from '../config'
import { recordActivityLog } from '../logging/activityLog'
import { isObject } from '../schemas'

export function assertEmployeeManagementFeatureEnabled(): void {
  if (!isEmployeeManagementEnabled()) {
    throw new HttpsError(
      'failed-precondition',
      'Employee management is not enabled for this salon.',
    )
  }
}

export type EmployeeAccountMode = 'invite' | 'password'
export type StaffAccountRole = 'employee' | 'admin'

export function validateEmployeeAccountInput(data: unknown): {
  email: string
  displayName: string
  mode: EmployeeAccountMode
  role: StaffAccountRole
  password?: string
} {
  if (!isObject(data)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  const displayName = typeof data.displayName === 'string' ? data.displayName.trim() : ''
  const rawMode = data.mode
  const rawRole = data.role

  if (rawMode !== undefined && rawMode !== 'invite' && rawMode !== 'password') {
    throw new HttpsError('invalid-argument', 'mode must be invite or password.')
  }
  const mode: EmployeeAccountMode = rawMode ?? 'password'

  if (rawRole !== undefined && rawRole !== 'employee' && rawRole !== 'admin') {
    throw new HttpsError('invalid-argument', 'role must be employee or admin.')
  }
  const role: StaffAccountRole = rawRole ?? 'employee'

  if (!email || !email.includes('@')) {
    throw new HttpsError('invalid-argument', 'Valid email is required.')
  }
  if (!displayName || displayName.length > 80) {
    throw new HttpsError('invalid-argument', 'Display name is required (max 80 characters).')
  }

  if (mode === 'invite') {
    return { email, displayName, mode, role }
  }

  const password = typeof data.password === 'string' ? data.password : ''
  if (password.length < 8) {
    throw new HttpsError('invalid-argument', 'Password must be at least 8 characters.')
  }

  return { email, displayName, mode, role, password }
}

export function buildEmployeeUserDocument(input: {
  email: string
  displayName: string
  createdAt: string
  role?: StaffAccountRole
}): {
  email: string
  displayName: string
  role: StaffAccountRole
  createdAt: string
} {
  return {
    email: input.email,
    displayName: input.displayName,
    role: input.role ?? 'employee',
    createdAt: input.createdAt,
  }
}

export function buildEmployeeSalonDocument(input: {
  email: string
  displayName: string
  createdAt: string
}): {
  displayName: string
  email: string
  active: true
  authDisabled: false
  serviceIds: []
  createdAt: string
  updatedAt: string
} {
  return {
    displayName: input.displayName,
    email: input.email,
    active: true,
    authDisabled: false,
    serviceIds: [],
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
  }
}

function validateNewAccountInput(data: unknown): {
  email: string
  password: string
  displayName: string
} {
  if (!isObject(data)) {
    throw new HttpsError('invalid-argument', 'Invalid payload.')
  }
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  const password = typeof data.password === 'string' ? data.password : ''
  const displayName = typeof data.displayName === 'string' ? data.displayName.trim() : ''

  if (!email || !email.includes('@')) {
    throw new HttpsError('invalid-argument', 'Valid email is required.')
  }
  if (password.length < 8) {
    throw new HttpsError('invalid-argument', 'Password must be at least 8 characters.')
  }
  if (!displayName || displayName.length > 80) {
    throw new HttpsError('invalid-argument', 'Display name is required (max 80 characters).')
  }
  return { email, password, displayName }
}

export type StaffOverviewMember = {
  uid: string
  email: string
  displayName: string
  role?: StaffAccountRole
  isPrimaryAdmin: boolean
  createdAt: string
}

export function buildStaffOverviewResponse(staff: StaffOverviewMember[]): {
  hasPrimaryAdmin: boolean
  staff: StaffOverviewMember[]
} {
  return {
    hasPrimaryAdmin: staff.some((member) => member.isPrimaryAdmin),
    staff,
  }
}

export const getStaffOverview = onCall({ region: functionsRegion }, async (request) => {
  await assertAdmin(request)
  const snap = await getFirestore()
    .collection('users')
    .where('role', 'in', ['admin', 'employee'])
    .get()
  const staff: StaffOverviewMember[] = snap.docs.map((docSnap) => {
    const d = docSnap.data()
    return {
      uid: docSnap.id,
      email: String(d.email ?? ''),
      displayName: String(d.displayName ?? ''),
      role: d.role === 'employee' ? 'employee' : 'admin',
      isPrimaryAdmin: d.isPrimaryAdmin === true,
      createdAt: String(d.createdAt ?? ''),
    }
  })
  return buildStaffOverviewResponse(staff)
})

export const createFirstSalonAdmin = onCall({ region: functionsRegion }, async (request) => {
  await assertOperator(request)
  const { email, password, displayName } = validateNewAccountInput(request.data)
  const db = getFirestore()

  const lockRef = db.collection('system').doc('primaryAdmin')
  const [lockSnap, existingPrimary] = await Promise.all([
    lockRef.get(),
    db
      .collection('users')
      .where('role', '==', 'admin')
      .where('isPrimaryAdmin', '==', true)
      .limit(1)
      .get(),
  ])

  if (lockSnap.exists || !existingPrimary.empty) {
    throw new HttpsError('failed-precondition', 'Primary salon admin already exists.')
  }

  let uid: string
  try {
    const userRecord = await getAuth().createUser({
      email,
      password,
      displayName,
    })
    uid = userRecord.uid
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create user.'
    throw new HttpsError('already-exists', message)
  }

  const createdAt = new Date().toISOString()
  try {
    await db.runTransaction(async (tx) => {
      const currentLock = await tx.get(lockRef)
      if (currentLock.exists) {
        throw new HttpsError('failed-precondition', 'Primary salon admin already exists.')
      }
      tx.set(lockRef, { uid, createdAt })
      tx.set(db.collection('users').doc(uid), {
        email,
        displayName,
        role: 'admin',
        isPrimaryAdmin: true,
        createdAt,
      })
      tx.set(db.collection('salons').doc(getSalonId()).collection('employees').doc(uid), {
        displayName,
        active: true,
        createdAt,
      })
    })
  } catch (error: unknown) {
    await getAuth()
      .deleteUser(uid)
      .catch(() => undefined)
    throw error
  }

  await recordActivityLog({
    request,
    action: 'admin_staff_created',
    source: 'server',
    path: '/admin/settings',
    details: { targetRole: 'primary_admin', targetEmail: email },
    db,
  })

  return { uid, email, displayName, isPrimaryAdmin: true, createdAt }
})

export const createEmployeeAccount = onCall({ region: functionsRegion }, async (request) => {
  await assertAdmin(request)
  assertEmployeeManagementFeatureEnabled()
  const { email, displayName, mode, role, password } = validateEmployeeAccountInput(request.data)
  const db = getFirestore()
  // Invite mode uses an unknown random initial password so the email/password provider is active;
  // Firebase Admin SDK cannot send emails directly, so the client triggers Firebase Auth's built-in
  // `sendPasswordResetEmail` right after this callable succeeds.
  const effectivePassword =
    mode === 'invite' ? randomBytes(32).toString('base64url') : (password ?? '')

  let uid: string
  try {
    const userRecord = await getAuth().createUser({
      email,
      password: effectivePassword,
      displayName,
    })
    uid = userRecord.uid
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create user.'
    throw new HttpsError('already-exists', message)
  }

  const createdAt = new Date().toISOString()
  const userDoc = buildEmployeeUserDocument({ email, displayName, createdAt, role })
  const employeeDoc = buildEmployeeSalonDocument({
    email,
    displayName,
    createdAt,
  })

  try {
    await db.runTransaction(async (tx) => {
      tx.set(db.collection('users').doc(uid), userDoc)
      tx.set(
        db.collection('salons').doc(getSalonId()).collection('employees').doc(uid),
        employeeDoc,
      )
    })
  } catch (error: unknown) {
    await getAuth()
      .deleteUser(uid)
      .catch(() => undefined)
    throw error
  }

  await recordActivityLog({
    request,
    action: 'admin_staff_created',
    source: 'server',
    path: '/admin/employees',
    details: { targetRole: role, targetEmail: email, mode },
    db,
  })

  return { uid, email, displayName, role, createdAt }
})

export type ManagedUserAccount = {
  uid: string
  email: string
  displayName: string
  role: 'admin' | 'employee' | 'user' | 'unknown'
  isPrimaryAdmin: boolean
  createdAt: string
}

export function validateDeleteUserAccountUid(data: unknown, operatorUid: string): string {
  if (!isObject(data) || typeof data.uid !== 'string') {
    throw new HttpsError('invalid-argument', 'uid is required.')
  }
  const uid = data.uid.trim()
  if (!uid) {
    throw new HttpsError('invalid-argument', 'uid is required.')
  }
  if (uid === operatorUid) {
    throw new HttpsError('failed-precondition', 'Cannot delete your own operator account.')
  }
  return uid
}

function authErrorCodeOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : ''
}

async function listAllAuthUsers(): Promise<
  Array<{
    uid: string
    email?: string
    displayName?: string
    customClaims?: Record<string, unknown>
    metadata: { creationTime?: string }
  }>
> {
  const all: Array<{
    uid: string
    email?: string
    displayName?: string
    customClaims?: Record<string, unknown>
    metadata: { creationTime?: string }
  }> = []
  let pageToken: string | undefined
  do {
    const page = await getAuth().listUsers(1000, pageToken)
    all.push(...page.users)
    pageToken = page.pageToken
  } while (pageToken)
  return all
}

export const listAllUserAccounts = onCall({ region: functionsRegion }, async (request) => {
  const operatorUid = await assertOperator(request)
  const db = getFirestore()
  const [usersSnap, authUsers] = await Promise.all([
    db.collection('users').get(),
    listAllAuthUsers(),
  ])

  const byUid = new Map<string, ManagedUserAccount>()
  for (const docSnap of usersSnap.docs) {
    if (docSnap.id === operatorUid) continue
    const d = docSnap.data()
    const role =
      d.role === 'admin' || d.role === 'employee' || d.role === 'user' ? d.role : 'unknown'
    byUid.set(docSnap.id, {
      uid: docSnap.id,
      email: String(d.email ?? ''),
      displayName: String(d.displayName ?? ''),
      role,
      isPrimaryAdmin: d.isPrimaryAdmin === true,
      createdAt: String(d.createdAt ?? ''),
    })
  }

  for (const authUser of authUsers) {
    if (authUser.uid === operatorUid) continue
    if (authUser.customClaims?.operator === true) continue
    if (!byUid.has(authUser.uid)) {
      byUid.set(authUser.uid, {
        uid: authUser.uid,
        email: authUser.email ?? '',
        displayName: authUser.displayName ?? '',
        role: 'unknown',
        isPrimaryAdmin: false,
        createdAt: authUser.metadata.creationTime ?? '',
      })
    }
  }

  const accounts = Array.from(byUid.values()).sort((a, b) =>
    (a.email || a.displayName).localeCompare(b.email || b.displayName),
  )
  return { accounts }
})

export const deleteUserAccount = onCall({ region: functionsRegion }, async (request) => {
  const operatorUid = await assertOperator(request)
  const targetUid = validateDeleteUserAccountUid(request.data, operatorUid)

  // Fail closed: only allow skipping the operator claim check when Auth confirms user-not-found.
  let authUserExists = false
  try {
    const targetAuth = await getAuth().getUser(targetUid)
    authUserExists = true
    if (targetAuth.customClaims?.operator === true) {
      throw new HttpsError('failed-precondition', 'Cannot delete an operator account.')
    }
  } catch (error: unknown) {
    if (error instanceof HttpsError) throw error
    if (authErrorCodeOf(error) !== 'auth/user-not-found') {
      throw error
    }
  }

  // Delete from Firebase Auth BEFORE removing Firestore docs so a transient Auth failure
  // never leaves a signed-in user with deleted Firestore profile data.
  if (authUserExists) {
    try {
      await getAuth().deleteUser(targetUid)
    } catch (error: unknown) {
      if (authErrorCodeOf(error) !== 'auth/user-not-found') {
        throw error
      }
    }
  }

  const db = getFirestore()
  const salonId = getSalonId()
  const userRef = db.collection('users').doc(targetUid)
  const employeeRef = db.collection('salons').doc(salonId).collection('employees').doc(targetUid)
  const lockRef = db.collection('system').doc('primaryAdmin')
  const gcalIntegrationRef = db
    .collection('salons')
    .doc(salonId)
    .collection('integrations')
    .doc(`googleCalendar_${targetUid}`)

  const [userSnap, lockSnap, workingHoursSnap, exceptionsSnap] = await Promise.all([
    userRef.get(),
    lockRef.get(),
    employeeRef.collection('workingHours').get(),
    employeeRef.collection('dayExceptions').get(),
  ])

  const batch = db.batch()
  batch.delete(userRef)
  batch.delete(employeeRef)
  batch.delete(gcalIntegrationRef)
  for (const doc of workingHoursSnap.docs) batch.delete(doc.ref)
  for (const doc of exceptionsSnap.docs) batch.delete(doc.ref)
  if (
    (lockSnap.exists && lockSnap.data()?.uid === targetUid) ||
    userSnap.data()?.isPrimaryAdmin === true
  ) {
    batch.delete(lockRef)
  }
  await batch.commit()

  return { ok: true as const, uid: targetUid }
})
