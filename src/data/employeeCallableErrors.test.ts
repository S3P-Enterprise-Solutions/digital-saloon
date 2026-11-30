import { describe, expect, it } from 'vitest'

import {
  employeeCallableFailureOf,
  normalizeCallableErrorMessage,
  translateEmployeeCallableError,
} from './employeeCallableErrors'

describe('employeeCallableErrors', () => {
  it('strips firebase status suffixes', () => {
    expect(normalizeCallableErrorMessage('displayName is invalid. [400]')).toBe(
      'displayName is invalid.',
    )
    expect(
      normalizeCallableErrorMessage('Valid email is required. (functions/invalid-argument)'),
    ).toBe('Valid email is required.')
  })

  it('maps displayName invalid messages', () => {
    expect(employeeCallableFailureOf(new Error('displayName is invalid. [400]'))).toBe(
      'displayNameInvalid',
    )
    expect(
      employeeCallableFailureOf(new Error('Display name is required (max 80 characters).')),
    ).toBe('displayNameInvalid')
  })

  it('maps email, password, and already-exists', () => {
    expect(employeeCallableFailureOf(new Error('Valid email is required.'))).toBe('emailInvalid')
    expect(employeeCallableFailureOf(new Error('Password must be at least 8 characters.'))).toBe(
      'passwordTooShort',
    )
    expect(
      employeeCallableFailureOf({
        code: 'functions/already-exists',
        message: 'email already exists',
      }),
    ).toBe('alreadyExists')
  })

  it('maps Firebase Auth client error codes for password reset', () => {
    expect(employeeCallableFailureOf({ code: 'auth/invalid-email', message: 'bad email' })).toBe(
      'emailInvalid',
    )
    expect(employeeCallableFailureOf({ code: 'auth/user-not-found', message: 'missing' })).toBe(
      'notFound',
    )
    expect(employeeCallableFailureOf({ code: 'auth/too-many-requests', message: 'quota' })).toBe(
      'tooManyRequests',
    )
  })

  it('translates via i18n key', () => {
    const t = (key: string) => (key === 'admin.employeesError.displayNameInvalid' ? 'DE' : key)
    expect(translateEmployeeCallableError(new Error('displayName is invalid. [400]'), t)).toBe('DE')
  })
})
