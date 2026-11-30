import type * as React from 'react'
import { Suspense, useCallback } from 'react'
import { Outlet, createRootRoute, useNavigate, useRouterState } from '@tanstack/react-router'

import { useAuth } from '../auth/AuthProvider'
import { AppShell, type AdminNavItem } from '../components/AppShell'
import { PageLoadingFallback } from '../components/LoadingSkeletons'
import { getAppMode } from './appMode'
import { useAdminPendingReservations } from '../hooks/useAdminPendingReservations'
import { isConstrainedNetworkNow } from '../hooks/useNetworkStatus'
import { usePageViewLogger } from '../hooks/usePageViewLogger'
import { usePublicQueryPersistence } from '../hooks/usePublicQueryPersistence'
import { useSignOut } from '../hooks/useSignOut'
import { useSalon } from '../hooks/useSalon'
import { useUserProfile } from '../hooks/useUserProfile'
import { useLocale } from '../i18n'

const settingsPaths = [
  '/admin/settings',
  '/admin/services',
  '/admin/opening-hours',
  '/admin/holidays',
  '/admin/homepage',
  '/admin/employees',
  '/admin/activity-logs',
]

function activeAdminNavOf(pathname: string): AdminNavItem | null {
  if (pathname.startsWith('/employee') || settingsPaths.some((path) => pathname.startsWith(path))) {
    return 'settings'
  }
  if (pathname.startsWith('/admin/customers')) return 'customers'
  if (pathname.startsWith('/admin/pending')) return 'pending'
  if (pathname.startsWith('/admin')) return 'calendar'
  return null
}

const RootRoute: React.FunctionComponent = () => {
  usePublicQueryPersistence()
  const appMode = getAppMode()
  const { user, isOperator } = useAuth()
  const profile = useUserProfile(appMode !== 'customer' && !isOperator && user ? user.uid : null)
  const isStaff =
    appMode !== 'customer' &&
    user !== null &&
    (isOperator || profile.data?.role === 'admin' || profile.data?.role === 'employee')
  const isEmployee = !isOperator && profile.data?.role === 'employee'
  const pendingReservations = useAdminPendingReservations(isStaff)
  const staffEmail =
    appMode === 'customer'
      ? null
      : user
        ? (user.email ?? (isOperator ? 'Operator' : 'Admin'))
        : null
  const { t } = useLocale()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const salon = useSalon()

  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const isNavigating = useRouterState({ select: (state) => state.status === 'pending' })
  usePageViewLogger(pathname)

  const handleBookPrefetch = useCallback(() => {
    if (isConstrainedNetworkNow()) return
    void import('../pages/BookingWizardPage')
  }, [])

  return (
    <AppShell
      salon={salon.data ?? null}
      email={staffEmail}
      appMode={appMode}
      activeAdminNav={activeAdminNavOf(pathname)}
      pendingCount={pendingReservations.pending?.length ?? 0}
      isNavigating={isNavigating}
      onBookPrefetch={handleBookPrefetch}
      contentWidth={
        pathname === '/' || pathname === '/balayage'
          ? 'full'
          : pathname.startsWith('/admin') || pathname.startsWith('/employee')
            ? 'wide'
            : 'contained'
      }
      onHomeClick={() => {
        if (appMode === 'customer') {
          void navigate({ to: '/' })
          return
        }
        if (appMode === 'admin') {
          void navigate({ to: user ? '/admin' : '/login' })
          return
        }
        // Staff have no use for the customer home page; their start page is the calendar.
        void navigate({ to: user ? '/admin' : '/' })
      }}
      onBalayageClick={() => {
        void navigate({ to: '/balayage' })
      }}
      onBookClick={() => {
        void navigate({ to: '/book' })
      }}
      onLoginClick={() => {
        void navigate({ to: '/login', search: { redirect: '/admin' } })
      }}
      onPrivacyClick={() => {
        void navigate({ to: '/datenschutz' })
      }}
      onAdminClick={() => {
        void navigate({ to: '/admin' })
      }}
      onAdminPendingClick={() => {
        void navigate({ to: '/admin/pending' })
      }}
      onAdminCustomersClick={() => {
        void navigate({ to: '/admin/customers', search: { q: undefined } })
      }}
      onAdminSettingsClick={() => {
        void navigate({ to: isEmployee ? '/employee' : '/admin/settings' })
      }}
      onSignOutClick={() => {
        // Leave admin pages first (their auth guard would race us to /login), but not for
        // the home page: it still sees the admin session and would send us back to /admin.
        void navigate({ to: '/login' }).then(() => {
          signOut.mutate(undefined, {
            onSuccess: () => {
              void navigate({ to: appMode === 'admin' ? '/login' : '/', replace: true })
            },
          })
        })
      }}
    >
      <Suspense fallback={<PageLoadingFallback label={t('app.loading')} />}>
        <Outlet />
      </Suspense>
    </AppShell>
  )
}

export const rootRoute = createRootRoute({
  component: RootRoute,
})
