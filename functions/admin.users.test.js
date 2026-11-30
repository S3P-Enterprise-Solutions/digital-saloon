import assert from 'node:assert/strict'
import test from 'node:test'

import {
  assertEmployeeManagementFeatureEnabled,
  buildEmployeeSalonDocument,
  buildEmployeeUserDocument,
  buildStaffOverviewResponse,
  validateDeleteUserAccountUid,
  validateEmployeeAccountInput,
} from './lib/admin/users.js'

function withEnv(overrides, fn) {
  const previous = {}
  for (const key of Object.keys(overrides)) {
    previous[key] = process.env[key]
    const value = overrides[key]
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
  try {
    fn()
  } finally {
    for (const key of Object.keys(overrides)) {
      if (previous[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = previous[key]
      }
    }
  }
}

test('assertEmployeeManagementFeatureEnabled rejects when flag is off', () => {
  withEnv({ EMPLOYEE_MANAGEMENT_ENABLED: 'false', BRAND: 'kimm' }, () => {
    assert.throws(
      () => assertEmployeeManagementFeatureEnabled(),
      (error) => {
        assert.equal(error.code, 'failed-precondition')
        return true
      },
    )
  })
})

test('assertEmployeeManagementFeatureEnabled allows when flag is on', () => {
  withEnv({ EMPLOYEE_MANAGEMENT_ENABLED: 'true' }, () => {
    assert.doesNotThrow(() => assertEmployeeManagementFeatureEnabled())
  })
})

test('validateEmployeeAccountInput validates password mode with displayName', () => {
  const input = validateEmployeeAccountInput({
    email: 'stylist@example.com',
    password: 'password1',
    displayName: 'Jane',
    mode: 'password',
  })
  assert.equal(input.displayName, 'Jane')
  assert.equal(input.email, 'stylist@example.com')
  assert.equal(input.mode, 'password')
  assert.equal(input.password, 'password1')
})

test('validateEmployeeAccountInput allows invite mode without password and optional admin role', () => {
  const input = validateEmployeeAccountInput({
    email: 'Invite@Example.com',
    displayName: 'Eleonora',
    mode: 'invite',
    role: 'admin',
  })
  assert.equal(input.displayName, 'Eleonora')
  assert.equal(input.email, 'invite@example.com')
  assert.equal(input.mode, 'invite')
  assert.equal(input.role, 'admin')
  assert.equal(input.password, undefined)
})

test('validateEmployeeAccountInput rejects invalid role', () => {
  assert.throws(
    () =>
      validateEmployeeAccountInput({
        email: 'x@y.com',
        displayName: 'Eleonora',
        mode: 'invite',
        role: 'operator',
      }),
    (error) => {
      assert.equal(error.code, 'invalid-argument')
      return true
    },
  )
})

test('validateEmployeeAccountInput rejects missing displayName or invalid mode', () => {
  assert.throws(
    () =>
      validateEmployeeAccountInput({
        email: 'x@y.com',
        password: 'password1',
      }),
    (error) => {
      assert.equal(error.code, 'invalid-argument')
      return true
    },
  )
  assert.throws(
    () =>
      validateEmployeeAccountInput({
        email: 'x@y.com',
        displayName: 'Eleonora',
        mode: 'magic',
      }),
    (error) => {
      assert.equal(error.code, 'invalid-argument')
      return true
    },
  )
})

test('buildEmployeeUserDocument sets role employee without primary admin fields', () => {
  const createdAt = '2026-11-24T12:00:00.000Z'
  const doc = buildEmployeeUserDocument({
    email: 'stylist@example.com',
    displayName: 'Jane Doe',
    createdAt,
  })
  assert.deepEqual(doc, {
    email: 'stylist@example.com',
    displayName: 'Jane Doe',
    role: 'employee',
    createdAt,
  })
  assert.equal(doc.role, 'employee')
  assert.ok(!('isPrimaryAdmin' in doc))
})

test('buildEmployeeSalonDocument includes bookability and auth mirror defaults', () => {
  const createdAt = '2026-11-24T12:00:00.000Z'
  const doc = buildEmployeeSalonDocument({
    email: 'stylist@example.com',
    displayName: 'Jane',
    createdAt,
  })
  assert.equal(doc.displayName, 'Jane')
  assert.equal(doc.active, true)
  assert.equal(doc.authDisabled, false)
  assert.deepEqual(doc.serviceIds, [])
  assert.equal(doc.updatedAt, createdAt)
})

test('buildStaffOverviewResponse reports primary admin without mutating staff list', () => {
  const staff = [
    {
      uid: 'a1',
      email: 'owner@example.com',
      displayName: 'Owner',
      isPrimaryAdmin: true,
      createdAt: '2026-11-24T12:00:00.000Z',
    },
    {
      uid: 'a2',
      email: 'admin2@example.com',
      displayName: 'Admin Two',
      isPrimaryAdmin: false,
      createdAt: '2026-11-24T12:00:00.000Z',
    },
  ]
  const overview = buildStaffOverviewResponse(staff)
  assert.equal(overview.hasPrimaryAdmin, true)
  assert.deepEqual(overview.staff, staff)
})

test('buildStaffOverviewResponse handles no primary admin', () => {
  const overview = buildStaffOverviewResponse([
    {
      uid: 'a2',
      email: 'admin2@example.com',
      displayName: 'Admin Two',
      isPrimaryAdmin: false,
      createdAt: '2026-11-24T12:00:00.000Z',
    },
  ])
  assert.equal(overview.hasPrimaryAdmin, false)
})

test('admin role fixture stays admin when building employee docs separately', () => {
  const createdAt = '2026-11-24T12:00:00.000Z'
  const adminFixture = {
    email: 'owner@example.com',
    displayName: 'Owner',
    role: 'admin',
    isPrimaryAdmin: true,
    createdAt,
  }
  const employeeUser = buildEmployeeUserDocument({
    email: 'stylist@example.com',
    displayName: 'Jane Doe',
    createdAt,
  })
  assert.equal(adminFixture.role, 'admin')
  assert.equal(employeeUser.role, 'employee')
})

test('validateDeleteUserAccountUid accepts other uids and rejects self or empty uid', () => {
  assert.equal(validateDeleteUserAccountUid({ uid: ' target-123 ' }, 'op-1'), 'target-123')
  assert.throws(() => validateDeleteUserAccountUid({ uid: 'op-1' }, 'op-1'))
  assert.throws(() => validateDeleteUserAccountUid({ uid: '   ' }, 'op-1'))
  assert.throws(() => validateDeleteUserAccountUid({}, 'op-1'))
})
