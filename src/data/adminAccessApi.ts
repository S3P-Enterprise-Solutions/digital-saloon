import { sendPasswordResetEmail } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'

import { firebaseAuth, firebaseFunctions } from '../firebase'

export type StaffMember = {
  uid: string
  email: string
  displayName: string
  role?: StaffAccountRole
  isPrimaryAdmin: boolean
  createdAt: string
}

export type StaffOverview = {
  hasPrimaryAdmin: boolean
  staff: StaffMember[]
}

export type ManagedUserAccount = {
  uid: string
  email: string
  displayName: string
  role: 'admin' | 'employee' | 'user' | 'unknown'
  isPrimaryAdmin: boolean
  createdAt: string
}

export type NewAccountInput = {
  email: string
  password: string
  displayName: string
}

export type EmployeeAccountMode = 'invite' | 'password'
export type StaffAccountRole = 'employee' | 'admin'

export type EmployeeAccountInput =
  | {
      mode: 'invite'
      email: string
      displayName: string
      role?: StaffAccountRole
    }
  | {
      mode: 'password'
      email: string
      displayName: string
      password: string
      role?: StaffAccountRole
    }

export type CreateEmployeeAccountResult = {
  member: StaffMember
  inviteEmailSent: boolean
}

export async function callOperatorLogin(email: string, password: string): Promise<string> {
  const fn = httpsCallable<{ email: string; password: string }, { token: string }>(
    firebaseFunctions,
    'operatorLogin',
  )
  const result = await fn({ email, password })
  return result.data.token
}

export async function fetchDemoModeStatus(): Promise<{ enabled: boolean }> {
  const fn = httpsCallable<undefined, { enabled: boolean }>(firebaseFunctions, 'getDemoModeStatus')
  const result = await fn(undefined)
  return result.data
}

export async function saveDemoMode(enabled: boolean): Promise<{ enabled: boolean }> {
  const fn = httpsCallable<{ enabled: boolean }, { enabled: boolean }>(
    firebaseFunctions,
    'setDemoMode',
  )
  const result = await fn({ enabled })
  return result.data
}

export async function fetchStaffOverview(): Promise<StaffOverview> {
  const fn = httpsCallable<undefined, StaffOverview>(firebaseFunctions, 'getStaffOverview')
  const result = await fn(undefined)
  return result.data
}

export async function createFirstSalonAdmin(input: NewAccountInput): Promise<StaffMember> {
  const fn = httpsCallable<NewAccountInput, StaffMember>(firebaseFunctions, 'createFirstSalonAdmin')
  const result = await fn(input)
  return result.data
}

export async function sendEmployeePasswordEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(firebaseAuth, email.trim().toLowerCase())
}

export async function createEmployeeAccount(
  input: EmployeeAccountInput,
): Promise<CreateEmployeeAccountResult> {
  const fn = httpsCallable<EmployeeAccountInput, StaffMember>(
    firebaseFunctions,
    'createEmployeeAccount',
  )
  const result = await fn(input)
  if (input.mode === 'invite') {
    // Firebase Admin SDK cannot send emails directly; trigger Firebase Auth's built-in
    // password-reset email from the client SDK so no third-party SMTP provider is needed.
    try {
      await sendEmployeePasswordEmail(result.data.email || input.email)
      return { member: result.data, inviteEmailSent: true }
    } catch (error: unknown) {
      console.error('Failed to send employee invite password email:', error)
      return { member: result.data, inviteEmailSent: false }
    }
  }
  return { member: result.data, inviteEmailSent: false }
}

export async function listAllUserAccounts(): Promise<ManagedUserAccount[]> {
  const fn = httpsCallable<undefined, { accounts: ManagedUserAccount[] }>(
    firebaseFunctions,
    'listAllUserAccounts',
  )
  const result = await fn(undefined)
  return result.data.accounts
}

export async function deleteUserAccount(uid: string): Promise<{ ok: true; uid: string }> {
  const fn = httpsCallable<{ uid: string }, { ok: true; uid: string }>(
    firebaseFunctions,
    'deleteUserAccount',
  )
  const result = await fn({ uid })
  return result.data
}
