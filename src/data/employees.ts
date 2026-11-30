import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import * as v from 'valibot'

import { firestore } from '../firebase'
import { getSalonId } from './salonConfig'
import { employeesCollectionPath } from './salonPaths'
import { employeeSchema, type Employee } from './schemas'

export type EmployeeWithId = Employee & { id: string }

export function employeeFromFirestoreDoc(
  id: string,
  data: Record<string, unknown>,
): EmployeeWithId {
  const parsed = v.safeParse(employeeSchema, data)
  if (parsed.success) {
    return { id, ...parsed.output }
  }

  const legacyFullName = [data.firstName, data.lastName]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim())
    .join(' ')
  const displayName =
    typeof data.displayName === 'string' && data.displayName.trim()
      ? data.displayName.trim()
      : legacyFullName || 'Admin'
  const createdAt = typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString()
  const updatedAt = typeof data.updatedAt === 'string' ? data.updatedAt : createdAt

  return {
    id,
    displayName,
    email: typeof data.email === 'string' ? data.email : '',
    photoUrl: data.photoUrl === null || typeof data.photoUrl === 'string' ? data.photoUrl : null,
    active: data.active === true,
    authDisabled: data.authDisabled === true,
    serviceIds: Array.isArray(data.serviceIds)
      ? data.serviceIds.filter((item): item is string => typeof item === 'string')
      : [],
    createdAt,
    updatedAt,
    removedAt:
      data.removedAt === null || typeof data.removedAt === 'string' ? data.removedAt : undefined,
  }
}

export async function fetchEmployeeByUid(employeeUid: string): Promise<EmployeeWithId | null> {
  const salonId = getSalonId()
  const snapshot = await getDoc(doc(firestore, employeesCollectionPath(salonId), employeeUid))
  if (!snapshot.exists()) return null
  return employeeFromFirestoreDoc(snapshot.id, snapshot.data())
}

export function sortEmployeesByDisplayName(employees: EmployeeWithId[]): EmployeeWithId[] {
  return [...employees].sort((a, b) => a.displayName.localeCompare(b.displayName))
}

/** Bookable roster for admin calendars/manual booking (aligns with backend eligibility). */
export async function fetchActiveEmployees(): Promise<EmployeeWithId[]> {
  const salonId = getSalonId()
  // Sort client-side instead of Firestore `orderBy('displayName')` so legacy docs
  // without a `displayName` field (e.g. only `firstName`/`lastName`) are not dropped.
  const snap = await getDocs(
    query(collection(firestore, employeesCollectionPath(salonId)), where('active', '==', true)),
  )

  return sortEmployeesByDisplayName(
    snap.docs
      .map((docSnap) => employeeFromFirestoreDoc(docSnap.id, docSnap.data()))
      .filter((employee) => employee.active && !employee.authDisabled && !employee.removedAt),
  )
}

/** Full employee list for admin UI (includes inactive and removed). */
export async function fetchEmployees(): Promise<EmployeeWithId[]> {
  const salonId = getSalonId()
  // Avoid Firestore `orderBy('displayName')` so legacy docs missing `displayName` are included.
  const snap = await getDocs(collection(firestore, employeesCollectionPath(salonId)))

  return sortEmployeesByDisplayName(
    snap.docs.map((docSnap) => employeeFromFirestoreDoc(docSnap.id, docSnap.data())),
  )
}
