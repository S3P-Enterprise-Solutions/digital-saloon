import { getFirestore, type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore'

import { getSalonId } from '../config'
import { hashManagementToken } from './tokens'

export async function findReservationByManagementToken(
  token: string,
  db: Firestore = getFirestore(),
  salonId: string = getSalonId(),
): Promise<QueryDocumentSnapshot | null> {
  const hash = hashManagementToken(token)
  const snap = await db
    .collection('salons')
    .doc(salonId)
    .collection('reservations')
    .where('managementTokenHash', '==', hash)
    .limit(1)
    .get()

  if (snap.empty) return null
  return snap.docs[0]
}

export type PublicReservationView = {
  reservationId: string
  firstName: string
  lastName: string
  phone: string
  email: string | null
  serviceId: string
  serviceName: string
  durationMinutes: number
  priceCents: number
  startAt: string | null
  endAt: string | null
  status: string
  source: string
  notes: string | null
}

export function toPublicReservationView(doc: {
  id: string
  data: () => Record<string, unknown> | undefined
}): PublicReservationView {
  const data = doc.data() ?? {}
  return {
    reservationId: doc.id,
    firstName: String(data.firstName ?? ''),
    lastName: String(data.lastName ?? ''),
    phone: String(data.phone ?? ''),
    email: data.email == null ? null : String(data.email),
    serviceId: String(data.serviceId ?? ''),
    serviceName: String(data.serviceName ?? ''),
    durationMinutes: Number(data.durationMinutes ?? 0),
    priceCents: Number(data.priceCents ?? 0),
    startAt: typeof data.startAt === 'string' && data.startAt.trim() ? data.startAt : null,
    endAt: typeof data.endAt === 'string' && data.endAt.trim() ? data.endAt : null,
    status: String(data.status ?? ''),
    source: String(data.source ?? ''),
    notes: typeof data.notes === 'string' && data.notes.trim() ? data.notes : null,
  }
}
