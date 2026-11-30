import { describe, expect, it } from 'vitest'

import {
  clampDurationMinutes,
  MAX_MANUAL_DURATION_MINUTES,
  MIN_MANUAL_DURATION_MINUTES,
  parseDurationMinutes,
} from './manualBookingDuration'

describe('manualBookingDuration', () => {
  it('parses valid integer durations in [5, 600] including non-multiples of 5', () => {
    expect(parseDurationMinutes('5')).toBe(5)
    expect(parseDurationMinutes('37')).toBe(37)
    expect(parseDurationMinutes('45')).toBe(45)
    expect(parseDurationMinutes('120')).toBe(120)
    expect(parseDurationMinutes('600')).toBe(600)
  })

  it('returns null for empty, intermediate out-of-range, or non-digit drafts', () => {
    expect(parseDurationMinutes('')).toBeNull()
    expect(parseDurationMinutes('   ')).toBeNull()
    expect(parseDurationMinutes('0')).toBeNull()
    expect(parseDurationMinutes('4')).toBeNull()
    expect(parseDurationMinutes('601')).toBeNull()
    expect(parseDurationMinutes('45.5')).toBeNull()
    expect(parseDurationMinutes('-10')).toBeNull()
    expect(parseDurationMinutes('abc')).toBeNull()
  })

  it('clamps numeric drafts to [5, 600] on blur and returns null for empty drafts', () => {
    expect(clampDurationMinutes('')).toBeNull()
    expect(clampDurationMinutes('0')).toBe(MIN_MANUAL_DURATION_MINUTES)
    expect(clampDurationMinutes('3')).toBe(MIN_MANUAL_DURATION_MINUTES)
    expect(clampDurationMinutes('45')).toBe(45)
    expect(clampDurationMinutes('999')).toBe(MAX_MANUAL_DURATION_MINUTES)
  })
})
