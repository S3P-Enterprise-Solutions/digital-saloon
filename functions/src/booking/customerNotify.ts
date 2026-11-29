import type { SalonContext } from './salonContext'
import {
  customerEmailOf,
  isReservationScheduleChange,
  sendBookingLifecycleEmail,
  serviceIdsOf,
  type BookingEmailInput,
} from './sendBookingEmail'

type ReservationFields = Record<string, unknown>

function localeOf(data: ReservationFields): 'de' | 'it' {
  return data.locale === 'it' ? 'it' : 'de'
}

function baseInput(
  reservationId: string,
  data: ReservationFields,
  to: string,
  salon: Pick<SalonContext, 'salonName' | 'salonAddress' | 'salonPhone' | 'timeZone'>,
  extras: Partial<BookingEmailInput> = {},
): BookingEmailInput {
  const status = data.status === 'PENDING' ? 'PENDING' : 'CONFIRMED'
  const startAt =
    typeof data.startAt === 'string' && data.startAt.trim().length > 0
      ? new Date(data.startAt)
      : null
  return {
    kind: 'confirmation',
    reservationId,
    to,
    firstName: String(data.firstName ?? ''),
    lastName: String(data.lastName ?? ''),
    serviceName: String(data.serviceName ?? ''),
    durationMinutes: Number(data.durationMinutes ?? 0),
    startAt: startAt && !Number.isNaN(startAt.getTime()) ? startAt : null,
    status,
    managementToken: null,
    notes: data.notes == null || data.notes === '' ? null : String(data.notes),
    locale: localeOf(data),
    timeZone: salon.timeZone,
    salonName: salon.salonName,
    salonAddress: salon.salonAddress,
    salonPhone: salon.salonPhone,
    ...extras,
  }
}

/** Confirmation mail when an unscheduled request is assigned a time and confirmed by staff. */
export async function notifyCustomerConfirmed(input: {
  reservationId: string
  data: ReservationFields
  salon: Pick<SalonContext, 'salonName' | 'salonAddress' | 'salonPhone' | 'timeZone'>
  managementToken?: string | null
}): Promise<void> {
  const to = customerEmailOf(input.data)
  if (!to) return
  await sendBookingLifecycleEmail(
    baseInput(input.reservationId, input.data, to, input.salon, {
      kind: 'confirmation',
      status: 'CONFIRMED',
      managementToken: input.managementToken ?? null,
    }),
  )
}

/** Cancel mail only when a customer email is present. Awaited fully so delivery is not raced. */
export async function notifyCustomerCancelled(input: {
  reservationId: string
  data: ReservationFields
  salon: Pick<SalonContext, 'salonName' | 'salonAddress' | 'salonPhone' | 'timeZone'>
  managementToken?: string | null
}): Promise<void> {
  const to = customerEmailOf(input.data)
  if (!to) return
  await sendBookingLifecycleEmail(
    baseInput(input.reservationId, input.data, to, input.salon, {
      kind: 'cancelled',
      status: input.data.status === 'PENDING' ? 'PENDING' : 'CONFIRMED',
      managementToken: input.managementToken ?? null,
    }),
  )
}

/**
 * Reschedule mail only when the current reservation still has an email and
 * start/services/duration changed. Does not fall back to a removed address.
 */
export async function notifyCustomerRescheduled(input: {
  reservationId: string
  before: ReservationFields
  after: ReservationFields
  salon: Pick<SalonContext, 'salonName' | 'salonAddress' | 'salonPhone' | 'timeZone'>
  managementToken?: string | null
}): Promise<boolean> {
  if (typeof input.before.startAt !== 'string' || input.before.startAt.trim().length === 0) {
    return false
  }
  const changed = isReservationScheduleChange(
    {
      startAt: String(input.before.startAt ?? ''),
      durationMinutes: Number(input.before.durationMinutes ?? 0),
      serviceIds: serviceIdsOf(input.before),
    },
    {
      startAt: String(input.after.startAt ?? ''),
      durationMinutes: Number(input.after.durationMinutes ?? 0),
      serviceIds: serviceIdsOf(input.after),
    },
  )
  if (!changed) return false

  const to = customerEmailOf(input.after)
  if (!to) return true

  await sendBookingLifecycleEmail(
    baseInput(input.reservationId, input.after, to, input.salon, {
      kind: 'rescheduled',
      managementToken: input.managementToken ?? null,
    }),
  )
  return true
}
