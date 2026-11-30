import { describe, expect, it } from 'vitest'

import { formatViennaDateTimeOrFallback, isValidDateString } from './dateFormat'

describe('dateFormat helpers', () => {
  it('validates ISO date strings and rejects null, empty, or invalid values', () => {
    expect(isValidDateString('2026-11-30T10:00:00.000Z')).toBe(true)
    expect(isValidDateString(null)).toBe(false)
    expect(isValidDateString(undefined)).toBe(false)
    expect(isValidDateString('')).toBe(false)
    expect(isValidDateString('   ')).toBe(false)
    expect(isValidDateString('not-a-date')).toBe(false)
  })

  it('formats valid timestamps and falls back cleanly for unscheduled/invalid values', () => {
    const formatted = formatViennaDateTimeOrFallback(
      '2026-11-30T10:00:00.000Z',
      'Datum noch offen',
      'de-AT',
    )
    expect(formatted).toContain('30.11.2026')
    expect(formatted).toContain('11:00')

    expect(formatViennaDateTimeOrFallback(null, 'Datum noch offen', 'de-AT')).toBe(
      'Datum noch offen',
    )
    expect(formatViennaDateTimeOrFallback('', 'Datum noch offen', 'de-AT')).toBe('Datum noch offen')
    expect(formatViennaDateTimeOrFallback('invalid', 'Datum noch offen', 'de-AT')).toBe(
      'Datum noch offen',
    )
  })
})
