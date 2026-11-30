import { describe, expect, it } from 'vitest'

import type { CustomerHistoryItem } from './customersApi'
import { matchServicesForHistoryItem, rankCustomerHistoryByService } from './serviceSimilarity'

describe('rankCustomerHistoryByService', () => {
  const history: CustomerHistoryItem[] = [
    {
      kind: 'reservation',
      id: 'res:1',
      reservationId: '1',
      startAt: '2026-09-10T09:00:00.000Z',
      endAt: '2026-09-10T09:45:00.000Z',
      durationMinutes: 45,
      serviceName: 'Damenschnitt',
      status: 'COMPLETED',
      employeeName: 'Anna',
      notes: null,
      internalNote: null,
    },
    {
      kind: 'googleCalendar',
      id: 'gcal:1',
      startAt: '2026-07-05T08:00:00.000Z',
      endAt: '2026-07-05T11:15:00.000Z',
      durationMinutes: 195,
      title: 'Maria Rossi — Balayage + Glossing',
      description: 'Dickes Haar, 3h 15m',
      employeeId: 'emp-1',
    },
    {
      kind: 'reservation',
      id: 'res:cancelled',
      reservationId: 'cancelled',
      startAt: '2026-10-01T09:00:00.000Z',
      endAt: '2026-10-01T11:00:00.000Z',
      durationMinutes: 120,
      serviceName: 'Balayage',
      status: 'CANCELLED',
      employeeName: 'Anna',
      notes: null,
      internalNote: null,
    },
  ]

  it('ranks matching Balayage Google Calendar appointment first and recommends its duration', () => {
    const result = rankCustomerHistoryByService(history, ['Balayage'])
    expect(result.items.map((entry) => entry.item.id)).toEqual(['gcal:1', 'res:1'])
    expect(result.items[0].matchQuality).toBe('exact')
    expect(result.recommendedMatch?.item.id).toBe('gcal:1')
    expect(result.recommendedMatch?.item.durationMinutes).toBe(195)
  })

  it('matches cross-language DE/IT categories (Colore -> Glossing/Färben, Taglio -> Damenschnitt)', () => {
    const cutResult = rankCustomerHistoryByService(history, ['Taglio donna'])
    expect(cutResult.recommendedMatch?.item.id).toBe('res:1')
    expect(cutResult.recommendedMatch?.matchQuality).toBe('similar')

    const colorResult = rankCustomerHistoryByService(history, ['Colore completo'])
    expect(colorResult.recommendedMatch?.item.id).toBe('gcal:1')
    expect(colorResult.recommendedMatch?.matchQuality).toBe('similar')
  })

  it('returns null recommendation when no service is selected yet', () => {
    const result = rankCustomerHistoryByService(history, [])
    expect(result.recommendedMatch).toBeNull()
    expect(result.items.map((entry) => entry.item.id)).toEqual(['res:1', 'gcal:1'])
  })
})

describe('matchServicesForHistoryItem', () => {
  const catalog = [
    { id: 'svc-balayage', nameDe: 'Balayage', nameIt: 'Balayage' },
    { id: 'svc-color', nameDe: 'Ansatzfarbe', nameIt: 'Colore ricrescita' },
    { id: 'svc-cut', nameDe: 'Damenschnitt', nameIt: 'Taglio donna' },
    { id: 'svc-highlights', nameDe: 'Strähnen', nameIt: 'Colpi di sole' },
  ]

  it('uses exact serviceIds for past SalonFlow reservations when active', () => {
    const ids = matchServicesForHistoryItem(
      {
        kind: 'reservation',
        id: 'res:1',
        reservationId: '1',
        startAt: '2026-09-10T09:00:00.000Z',
        endAt: '2026-09-10T11:00:00.000Z',
        durationMinutes: 120,
        serviceIds: ['svc-color', 'svc-cut'],
        serviceName: 'Ansatzfarbe + Damenschnitt',
        status: 'COMPLETED',
        employeeName: null,
        phone: null,
        email: null,
        notes: null,
        internalNote: null,
      },
      catalog,
    )
    expect(ids).toEqual(['svc-color', 'svc-cut'])
  })

  it('matches multiple services from messy Google Calendar titles (DE & IT)', () => {
    const deIds = matchServicesForHistoryItem(
      {
        kind: 'googleCalendar',
        id: 'gcal:1',
        startAt: '2026-07-05T08:00:00.000Z',
        endAt: '2026-07-05T10:15:00.000Z',
        durationMinutes: 135,
        title: 'Anna Gruber - Färben + Schnitt',
        description: 'Standardformel 6.0/6.3',
        employeeId: null,
      },
      catalog,
    )
    expect(deIds).toEqual(['svc-color', 'svc-cut'])

    const itIds = matchServicesForHistoryItem(
      {
        kind: 'googleCalendar',
        id: 'gcal:2',
        startAt: '2026-06-12T09:30:00.000Z',
        endAt: '2026-06-12T12:15:00.000Z',
        durationMinutes: 165,
        title: 'Bianchi Giulia (Colpi di sole + Taglio)',
        description: null,
        employeeId: null,
      },
      catalog,
    )
    expect(itIds).toEqual(['svc-highlights', 'svc-cut'])
  })

  it('keeps active exact IDs and falls back to serviceName matching when a service was retired', () => {
    const ids = matchServicesForHistoryItem(
      {
        kind: 'reservation',
        id: 'res:2',
        reservationId: '2',
        startAt: '2026-09-10T09:00:00.000Z',
        endAt: '2026-09-10T11:00:00.000Z',
        durationMinutes: 120,
        serviceIds: ['svc-color', 'svc-old-retired-cut'],
        serviceName: 'Ansatzfarbe + Schnitt',
        status: 'COMPLETED',
        employeeName: null,
        phone: null,
        email: null,
        notes: null,
        internalNote: null,
      },
      catalog,
    )
    expect(ids).toEqual(['svc-color', 'svc-cut'])
  })

  it('ranks unscheduled reservations with null or empty startAt after scheduled items', () => {
    const result = rankCustomerHistoryByService(
      [
        {
          kind: 'reservation',
          id: 'res:unscheduled',
          reservationId: 'unscheduled',
          startAt: null,
          endAt: null,
          durationMinutes: 60,
          serviceName: 'Damenschnitt',
          status: 'PENDING',
          employeeName: null,
          notes: null,
          internalNote: null,
        },
        {
          kind: 'reservation',
          id: 'res:scheduled',
          reservationId: 'scheduled',
          startAt: '2026-09-10T09:00:00.000Z',
          endAt: '2026-09-10T10:00:00.000Z',
          durationMinutes: 60,
          serviceName: 'Damenschnitt',
          status: 'COMPLETED',
          employeeName: null,
          notes: null,
          internalNote: null,
        },
      ],
      ['Damenschnitt'],
    )
    expect(result.items.map((entry) => entry.item.id)).toEqual(['res:scheduled', 'res:unscheduled'])
  })
})
