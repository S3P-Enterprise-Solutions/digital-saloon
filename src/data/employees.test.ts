import { describe, expect, it } from 'vitest'

import { employeeFromFirestoreDoc, sortEmployeesByDisplayName } from './employees'

describe('employees', () => {
  it('normalizes legacy employee docs missing displayName using firstName/lastName', () => {
    const legacy = employeeFromFirestoreDoc('legacy-1', {
      firstName: 'Anna',
      lastName: 'Muster',
      email: 'anna@example.com',
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    expect(legacy.id).toBe('legacy-1')
    expect(legacy.displayName).toBe('Anna Muster')
    expect(legacy.email).toBe('anna@example.com')
    expect(legacy.active).toBe(true)
    expect(legacy.authDisabled).toBe(false)
    expect(legacy.serviceIds).toEqual([])
  })

  it('sorts employees alphabetically by displayName without mutating input', () => {
    const first = employeeFromFirestoreDoc('emp-2', {
      displayName: 'Zoe',
      email: 'zoe@example.com',
      active: true,
      authDisabled: false,
      serviceIds: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    const second = employeeFromFirestoreDoc('emp-1', {
      firstName: 'Anna',
      lastName: 'Muster',
      email: 'anna@example.com',
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    const original = [first, second]
    const sorted = sortEmployeesByDisplayName(original)

    expect(sorted.map((e) => e.id)).toEqual(['emp-1', 'emp-2'])
    expect(original.map((e) => e.id)).toEqual(['emp-2', 'emp-1'])
  })
})
