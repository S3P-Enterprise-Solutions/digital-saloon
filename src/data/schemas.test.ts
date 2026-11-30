import { describe, expect, it } from 'vitest'
import * as v from 'valibot'

import { formatYearMonth } from './dateFormat'
import {
  bookingSettingsSchema,
  customerSchema,
  employeeSchema,
  optionalSearchParam,
  reservationSchema,
  salonSchema,
  serviceSchema,
  userProfileSchema,
} from './schemas'

describe('schemas', () => {
  it('accepts a valid user profile', () => {
    const profile = v.parse(userProfileSchema, {
      email: 'demo@example.com',
      displayName: 'Demo User',
      role: 'user',
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    expect(profile.role).toBe('user')
  })

  it('accepts user profile with employee role', () => {
    const profile = v.parse(userProfileSchema, {
      email: 'stylist@example.com',
      displayName: 'Stylist One',
      role: 'employee',
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    expect(profile.role).toBe('employee')
  })

  it('accepts a valid employee document', () => {
    const employee = v.parse(employeeSchema, {
      displayName: 'Anna',
      email: 'anna@salon.local',
      active: true,
      authDisabled: false,
      serviceIds: ['svc-haircut'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })

    expect(employee.displayName).toBe('Anna')
    expect(employee.active).toBe(true)
    expect(employee.authDisabled).toBe(false)
    expect(employee.serviceIds).toEqual(['svc-haircut'])
  })

  it('rejects employee document missing bookability and auth fields', () => {
    const base = {
      displayName: 'Anna',
      email: 'anna@salon.local',
      serviceIds: ['svc-haircut'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    }

    expect(() => v.parse(employeeSchema, { ...base, authDisabled: false })).toThrow()
    expect(() =>
      v.parse(employeeSchema, {
        ...base,
        active: true,
        authDisabled: false,
        serviceIds: undefined,
      }),
    ).toThrow()
    expect(() => v.parse(employeeSchema, { ...base, active: true })).toThrow()
  })

  it('falls back missing optional search params', () => {
    const schema = v.object({
      redirect: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
    })

    expect(v.parse(schema, {})).toEqual({ redirect: undefined })
    expect(v.parse(schema, { redirect: '/home' })).toEqual({ redirect: '/home' })
  })

  it('accepts a valid salon document', () => {
    const salon = v.parse(salonSchema, {
      name: 'SalonFlow Pilot',
      address: 'Hauptstraße 1, 1010 Wien',
      phone: '+43 1 234567',
      email: 'hello@salonflow.local',
      timezone: 'Europe/Vienna',
    })

    expect(salon.timezone).toBe('Europe/Vienna')
  })

  it('accepts booking settings with advance restrictions', () => {
    const settings = v.parse(bookingSettingsSchema, {
      confirmationMode: 'AUTOMATIC',
      slotIntervalMinutes: 15,
      minAdvanceBookingMinutes: 60,
      maxAdvanceBookingDays: 60,
      pendingExpirationHours: 24,
    })

    expect(settings.minAdvanceBookingMinutes).toBe(60)
    expect(settings.maxAdvanceBookingDays).toBe(60)
  })

  it('accepts EXPIRED reservation status', () => {
    const reservation = v.parse(reservationSchema, {
      firstName: 'Alt',
      lastName: 'Anfrage',
      phone: '+43 660 1',
      email: 'a@example.com',
      serviceId: 'svc1',
      serviceName: 'Haircut',
      durationMinutes: 30,
      priceCents: 2500,
      startAt: '2026-03-10T09:00:00.000Z',
      endAt: '2026-03-10T09:30:00.000Z',
      status: 'EXPIRED',
      source: 'ONLINE',
      managementTokenHash: 'abc',
      internalNote: null,
      idempotencyKey: null,
      createdAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    expect(reservation.status).toBe('EXPIRED')
  })

  it('rejects invalid reservation status', () => {
    expect(() =>
      v.parse(reservationSchema, {
        firstName: 'Anna',
        lastName: 'Muster',
        phone: '+43 660 1234567',
        email: null,
        serviceId: 'svc1',
        serviceName: 'Haircut',
        durationMinutes: 30,
        priceCents: 2500,
        startAt: '2026-03-10T09:00:00.000Z',
        endAt: '2026-03-10T09:30:00.000Z',
        status: 'UNKNOWN',
        source: 'ONLINE',
        managementTokenHash: 'abc',
        internalNote: null,
        idempotencyKey: null,
        createdAt: '2026-03-01T00:00:00.000Z',
        updatedAt: '2026-03-01T00:00:00.000Z',
      }),
    ).toThrow()
  })

  it('accepts a valid service with price in cents', () => {
    const service = v.parse(serviceSchema, {
      nameDe: 'Haircut',
      nameIt: 'Taglio',
      descriptionDe: 'Classic cut',
      descriptionIt: 'Taglio classico',
      durationMinutes: 30,
      priceCents: 2500,
      active: true,
      sortOrder: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })

    expect(service.priceCents).toBe(2500)
    expect(service.sortOrder).toBe(0)
  })

  it('accepts customer master data with YYYY-MM lastVisitMonth and rejects day precision', () => {
    const base = {
      id: 'cust-1',
      firstName: 'Maria',
      lastName: 'Rossi',
      normalizedFullName: 'maria rossi',
      nameKey: 'maria rossi',
      email: 'maria@example.com',
      phone: '+43 660 123',
      stylistNotes: null,
      source: 'ONLINE',
      visitCount: 2,
      lastVisitMonth: '2026-06',
      archived: false,
    }

    const parsed = v.parse(customerSchema, base)
    expect(parsed.lastVisitMonth).toBe('2026-06')
    expect(v.parse(customerSchema, { ...base, lastVisitMonth: null }).lastVisitMonth).toBeNull()
    expect(() => v.parse(customerSchema, { ...base, lastVisitMonth: '2026-06-20' })).toThrow()
    expect(() =>
      v.parse(customerSchema, { ...base, lastVisitMonth: '2026-06-20T14:00:00.000Z' }),
    ).toThrow()

    expect(formatYearMonth('2026-06', 'de-AT')).toBe('Juni 2026')
    expect(formatYearMonth('2026-06', 'it-IT')).toBe('giugno 2026')
  })
})
