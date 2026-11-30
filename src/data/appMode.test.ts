import { describe, expect, it } from 'vitest'

import { isAdminHostname, parseAppMode, resolveAppMode } from './appMode'

describe('appMode', () => {
  it('parses valid explicit app modes case-insensitively', () => {
    expect(parseAppMode('customer')).toBe('customer')
    expect(parseAppMode(' ADMIN ')).toBe('admin')
    expect(parseAppMode('All')).toBe('all')
    expect(parseAppMode('unknown')).toBeNull()
    expect(parseAppMode('')).toBeNull()
    expect(parseAppMode(undefined)).toBeNull()
  })

  it('detects admin hostnames for dot subdomains and Firebase admin-* sites only', () => {
    expect(isAdminHostname('admin.salon-1500.at')).toBe(true)
    expect(isAdminHostname('admin-salon-1500.web.app')).toBe(true)
    expect(isAdminHostname('ADMIN-KIMM-HAIR.web.app')).toBe(true)
    expect(isAdminHostname('admin-salon-1500.firebaseapp.com')).toBe(true)
    expect(isAdminHostname('admin-blog.example.com')).toBe(false)
    expect(isAdminHostname('salon-1500.web.app')).toBe(false)
    expect(isAdminHostname('127.0.0.1')).toBe(false)
    expect(isAdminHostname('localhost')).toBe(false)
  })

  it('prefers explicit env var over hostname and falls back to all locally', () => {
    expect(resolveAppMode('customer', 'admin-salon-1500.web.app')).toBe('customer')
    expect(resolveAppMode('admin', 'salon-1500.web.app')).toBe('admin')
    expect(resolveAppMode(undefined, 'admin-salon-1500.web.app')).toBe('admin')
    expect(resolveAppMode(undefined, 'admin.salon-1500.at')).toBe('admin')
    expect(resolveAppMode(undefined, 'salon-1500.web.app')).toBe('all')
    expect(resolveAppMode(undefined, '127.0.0.1')).toBe('all')
    expect(resolveAppMode(undefined, null)).toBe('all')
  })
})
