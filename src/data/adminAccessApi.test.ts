import { beforeEach, describe, expect, it, vi } from 'vitest'

const { sendPasswordResetEmailMock, httpsCallableMock, callableFnMock } = vi.hoisted(() => {
  const callableFn = vi.fn()
  return {
    sendPasswordResetEmailMock: vi.fn(),
    httpsCallableMock: vi.fn(() => callableFn),
    callableFnMock: callableFn,
  }
})

vi.mock('firebase/auth', () => ({
  sendPasswordResetEmail: sendPasswordResetEmailMock,
}))

vi.mock('firebase/functions', () => ({
  httpsCallable: httpsCallableMock,
}))

vi.mock('../firebase', () => ({
  firebaseAuth: { app: 'mock-auth' },
  firebaseFunctions: { app: 'mock-functions' },
}))

import { createEmployeeAccount } from './adminAccessApi'

const createdMember = {
  uid: 'emp-1',
  email: 'eleonora@salon.local',
  displayName: 'Eleonora',
  isPrimaryAdmin: false,
  createdAt: '2026-11-30T08:00:00.000Z',
}

describe('createEmployeeAccount', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    callableFnMock.mockResolvedValue({ data: createdMember })
  })

  it('sends a Firebase Auth password reset email in invite mode', async () => {
    sendPasswordResetEmailMock.mockResolvedValueOnce(undefined)

    const result = await createEmployeeAccount({
      mode: 'invite',
      email: 'Eleonora@Salon.Local',
      displayName: 'Eleonora',
    })

    expect(httpsCallableMock).toHaveBeenCalledWith(
      { app: 'mock-functions' },
      'createEmployeeAccount',
    )
    expect(sendPasswordResetEmailMock).toHaveBeenCalledWith(
      { app: 'mock-auth' },
      'eleonora@salon.local',
    )
    expect(result).toEqual({ member: createdMember, inviteEmailSent: true })
  })

  it('logs and returns inviteEmailSent=false when invite email delivery fails', async () => {
    const error = new Error('network failed')
    sendPasswordResetEmailMock.mockRejectedValueOnce(error)
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const result = await createEmployeeAccount({
      mode: 'invite',
      email: 'eleonora@salon.local',
      displayName: 'Eleonora',
    })

    expect(result).toEqual({ member: createdMember, inviteEmailSent: false })
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'Failed to send employee invite password email:',
      error,
    )
    consoleErrorSpy.mockRestore()
  })

  it('skips sending reset email in password mode', async () => {
    const result = await createEmployeeAccount({
      mode: 'password',
      email: 'eleonora@salon.local',
      displayName: 'Eleonora',
      password: 'Password!123',
    })

    expect(sendPasswordResetEmailMock).not.toHaveBeenCalled()
    expect(result).toEqual({ member: createdMember, inviteEmailSent: false })
  })
})
