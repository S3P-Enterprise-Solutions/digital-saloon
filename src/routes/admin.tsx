import type * as React from 'react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Alert, CircularProgress } from '@mui/material'
import { Outlet, createRoute, redirect, useNavigate, useRouterState } from '@tanstack/react-router'
import * as v from 'valibot'

import { isEmployeeManagementEnabled } from '../brands/employeeManagement'
import { useAuth } from '../auth/AuthProvider'
import { PageLoadingFallback } from '../components/LoadingSkeletons'
import { PushNotificationsControl } from '../components/PushNotificationsControl'
import { getAppMode } from './appMode'
import { listRange, startOfWeekYmd } from '../data/calendarRange'
import { addCalendarDays, todayYmdInTimeZone } from '../data/calendarMath'
import { monthSlotQueryPlan, viennaTodayYmd } from '../data/bookingCalendar'
import { isValidDateString } from '../data/dateFormat'
import { optionalSearchParam } from '../data/schemas'
import { uploadHomepageImage } from '../data/homepageConfig'
import { parseSelectedServiceIds, serializeServiceIds } from '../data/serviceSelection'
import { reservationQueryRange, upcomingAbsences } from '../data/openingHoursForm'
import { defaultWeekStartYmd, isoWeekNumber, planWeek, weekQueryRange } from '../data/weekPlanner'
import { useActivityLogs } from '../hooks/useActivityLogs'
import { useAdminOps } from '../hooks/useAdminOps'
import { useAdminPendingReservations } from '../hooks/useAdminPendingReservations'
import { useAdminReservation } from '../hooks/useAdminReservation'
import { useAdminReservationActions, useAdminReservations } from '../hooks/useAdminReservations'
import { useAllServices } from '../hooks/useAllServices'
import { useAvailableSlots } from '../hooks/useAvailableSlots'
import { useBlockedSlots } from '../hooks/useBlockedSlots'
import { useArchiveCustomer } from '../hooks/useArchiveCustomer'
import { useCustomerContext } from '../hooks/useCustomerContext'
import { useCustomerDetail } from '../hooks/useCustomerDetail'
import { useCustomers } from '../hooks/useCustomers'
import { useSaveCustomer } from '../hooks/useSaveCustomer'
import { useAdminEmployees } from '../hooks/useAdminEmployees'
import { useActiveEmployees } from '../hooks/useEmployees'
import { useCreateEmployeeProfileForAdmin } from '../hooks/useCreateEmployeeProfileForAdmin'
import { useSetEmployeeAuthDisabled } from '../hooks/useSetEmployeeAuthDisabled'
import { useSetEmployeeBookable } from '../hooks/useSetEmployeeBookable'
import { useSetEmployeePassword } from '../hooks/useSetEmployeePassword'
import { useSetEmployeeRole } from '../hooks/useSetEmployeeRole'
import { useSendEmployeePasswordReset } from '../hooks/useSendEmployeePasswordReset'
import { useDeleteEmployeeDayException } from '../hooks/useDeleteEmployeeDayException'
import { useSaveEmployeeDayException } from '../hooks/useSaveEmployeeDayException'
import { useEmployeeDayExceptions } from '../hooks/useEmployeeDayExceptions'
import { useEmployeeWorkingHours } from '../hooks/useEmployeeWorkingHours'
import { useSaveEmployeeWeeklyWorkingHours } from '../hooks/useSaveEmployeeWeeklyWorkingHours'
import { useSoftRemoveEmployee } from '../hooks/useSoftRemoveEmployee'
import { useDeleteUserAccount } from '../hooks/useDeleteUserAccount'
import { useUpdateEmployeeProfile } from '../hooks/useUpdateEmployeeProfile'
import { useUserAccounts } from '../hooks/useUserAccounts'
import { useGoogleCalendarActions, useGoogleCalendarStatus } from '../hooks/useGoogleCalendar'
import { useDeleteGoogleCalendarEvent } from '../hooks/useDeleteGoogleCalendarEvent'
import { useSetBlockedSlotPrivacy } from '../hooks/useSetBlockedSlotPrivacy'
import { useClosures } from '../hooks/useClosures'
import { useDemoModeStatus, useSetDemoMode } from '../hooks/useDemoMode'
import { useHomepageConfig } from '../hooks/useHomepageConfig'
import { useSaveHomepageConfig } from '../hooks/useSaveHomepageConfig'
import { useBookingSettings } from '../hooks/useBookingSettings'
import { useOpeningHours } from '../hooks/useOpeningHours'
import { useOpeningHoursAdmin } from '../hooks/useOpeningHoursAdmin'
import { useSalon } from '../hooks/useSalon'
import { useSaveBookingSettings } from '../hooks/useSaveBookingSettings'
import { useSaveSalonDetails } from '../hooks/useSaveSalonDetails'
import { useMoveService } from '../hooks/useMoveService'
import { useSaveService } from '../hooks/useSaveService'
import {
  useCreateEmployeeAccount,
  useCreateFirstSalonAdmin,
  useStaffOverview,
} from '../hooks/useStaffOverview'
import { useUserProfile } from '../hooks/useUserProfile'
import { useLocale } from '../i18n'
import { AdminPlaceholderPage } from '../pages/admin/AdminPlaceholderPage'
import { rootRoute } from './root'

const AdminActivityLogsPage = lazy(() =>
  import('../pages/admin/AdminActivityLogsPage').then((m) => ({
    default: m.AdminActivityLogsPage,
  })),
)
const AdminCustomerDetailPage = lazy(() =>
  import('../pages/admin/AdminCustomerDetailPage').then((m) => ({
    default: m.AdminCustomerDetailPage,
  })),
)
const AdminCustomersPage = lazy(() =>
  import('../pages/admin/AdminCustomersPage').then((m) => ({ default: m.AdminCustomersPage })),
)
const AdminEmployeesPage = lazy(() =>
  import('../pages/admin/AdminEmployeesPage').then((m) => ({ default: m.AdminEmployeesPage })),
)
const AdminHomePage = lazy(() =>
  import('../pages/admin/AdminHomePage').then((m) => ({ default: m.AdminHomePage })),
)
const AdminHomepagePage = lazy(() =>
  import('../pages/admin/AdminHomepagePage').then((m) => ({ default: m.AdminHomepagePage })),
)
const AdminManualBookingPage = lazy(() =>
  import('../pages/admin/AdminManualBookingPage').then((m) => ({
    default: m.AdminManualBookingPage,
  })),
)
const AdminPendingPage = lazy(() =>
  import('../pages/admin/AdminPendingPage').then((m) => ({ default: m.AdminPendingPage })),
)
const AdminOpeningHoursPage = lazy(() =>
  import('../pages/admin/AdminOpeningHoursPage').then((m) => ({
    default: m.AdminOpeningHoursPage,
  })),
)
const AdminReservationDetailPage = lazy(() =>
  import('../pages/admin/AdminReservationDetailPage').then((m) => ({
    default: m.AdminReservationDetailPage,
  })),
)
const AdminReservationsPage = lazy(() =>
  import('../pages/admin/AdminReservationsPage').then((m) => ({
    default: m.AdminReservationsPage,
  })),
)
const AdminServicesPage = lazy(() =>
  import('../pages/admin/AdminServicesPage').then((m) => ({ default: m.AdminServicesPage })),
)
const AdminSettingsPage = lazy(() =>
  import('../pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })),
)

const ADMIN_ONLY_PATHS = [
  '/admin/settings',
  '/admin/services',
  '/admin/opening-hours',
  '/admin/holidays',
  '/admin/homepage',
  '/admin/employees',
  '/admin/activity-logs',
]

const AdminLayoutRoute: React.FunctionComponent = () => {
  const { user, isOperator, isLoading: authLoading } = useAuth()
  const profile = useUserProfile(!isOperator && user ? user.uid : null)
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const role = profile.data?.role
  const isStaff = isOperator || role === 'admin' || role === 'employee'
  const isEmployee = !isOperator && role === 'employee'
  const isAdminOnlyPath = ADMIN_ONLY_PATHS.some((path) => pathname.startsWith(path))

  useEffect(() => {
    if (!authLoading && user === null) {
      void navigate({ to: '/login', search: { redirect: '/admin' } })
    }
  }, [authLoading, user, navigate])

  useEffect(() => {
    if (isEmployee && pathname === '/admin/settings') {
      void navigate({ to: '/employee', replace: true })
    }
  }, [isEmployee, pathname, navigate])

  const { t } = useLocale()

  if (authLoading || (!isOperator && user !== null && profile.isLoading)) {
    return <AdminPlaceholderPage title={t('admin.title')} description={t('admin.loading')} />
  }

  if (!user) {
    return <AdminPlaceholderPage title={t('admin.title')} description={t('admin.signInRequired')} />
  }

  if (isEmployee && pathname === '/admin/settings') {
    return <AdminPlaceholderPage title={t('admin.title')} description={t('admin.loading')} />
  }

  if (!isStaff || (isEmployee && isAdminOnlyPath)) {
    return <AdminPlaceholderPage title={t('admin.title')} description={t('admin.forbidden')} />
  }

  return (
    <>
      <PushNotificationsControl
        enabled
        onOpenBookingsClick={() => {
          void navigate({ to: '/admin' })
        }}
      />
      <Suspense fallback={<PageLoadingFallback label={t('admin.loading')} />}>
        <Outlet />
      </Suspense>
    </>
  )
}

export const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  beforeLoad: () => {
    if (getAppMode() === 'customer') {
      throw redirect({ to: '/' })
    }
  },
  component: AdminLayoutRoute,
})

const ymdSearchParam = optionalSearchParam(v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/)))

const adminWeekSearchSchema = v.object({
  week: ymdSearchParam,
  employee: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
})

const adminDetailSearchSchema = v.object({
  week: ymdSearchParam,
  from: optionalSearchParam(v.literal('pending')),
})

function googleCalendarDeleteErrorMessage(
  isError: boolean,
  error: unknown,
  fallback: string,
): string | null {
  if (!isError) return null
  return error instanceof Error && error.message ? error.message : fallback
}

const AdminIndexRoute: React.FunctionComponent = () => {
  const salon = useSalon()
  const navigate = useNavigate()
  const search = adminIndexRoute.useSearch()
  const employees = useActiveEmployees()
  const selectedEmployeeId = search.employee ?? null
  const openingHours = useOpeningHours(true)
  const closures = useClosures(true)
  const { t, intlLocale } = useLocale()
  const timeZone = salon.data?.timezone ?? 'Europe/Vienna'
  const now = new Date()
  const today = todayYmdInTimeZone(timeZone, now)
  const weekFromSearch = search.week ? startOfWeekYmd(search.week) : null
  // Wait for opening hours before choosing the default week to avoid a first-paint flip.
  const weekReady = weekFromSearch != null || !openingHours.isLoading
  const currentWeekStart = defaultWeekStartYmd(today, openingHours.data)
  const weekStart = weekFromSearch ?? currentWeekStart

  // Keep the visible week in the URL so reload and browser-back restore it.
  useEffect(() => {
    if (!weekReady) return
    if (search.week === weekStart) return
    void navigate({
      to: '/admin',
      search: { week: weekStart, employee: selectedEmployeeId ?? undefined },
      replace: true,
    })
  }, [navigate, search.week, selectedEmployeeId, weekReady, weekStart])

  const weekRange = weekQueryRange(weekStart)
  const weekReservations = useAdminReservations(weekRange.startIso, weekRange.endIso, weekReady)
  const weekBlockedSlots = useBlockedSlots(weekRange.startIso, weekRange.endIso, weekReady)
  const reservationActions = useAdminReservationActions()
  const setSlotPrivacy = useSetBlockedSlotPrivacy()
  const deleteGoogleEvent = useDeleteGoogleCalendarEvent()
  const plan =
    weekReady &&
    weekReservations.data &&
    !weekBlockedSlots.isLoading &&
    !openingHours.isLoading &&
    !closures.isLoading
      ? planWeek({
          reservations: weekReservations.data,
          blockedSlots: weekBlockedSlots.data,
          employeeId: selectedEmployeeId,
          weekStartYmd: weekStart,
          openingHours: openingHours.data,
          closures: closures.data,
          timeZone,
          now,
        })
      : undefined

  const weekRangeLabel = new Intl.DateTimeFormat(intlLocale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(
    new Date(`${weekStart}T12:00:00.000Z`),
    new Date(`${addCalendarDays(weekStart, 6)}T12:00:00.000Z`),
  )

  const goToWeek = (weekStartYmd: string) => {
    void navigate({
      to: '/admin',
      search: { week: startOfWeekYmd(weekStartYmd), employee: selectedEmployeeId ?? undefined },
    })
  }

  const weekSearch = { week: weekStart }

  return (
    <AdminHomePage
      weekTitle={t('admin.weekNumber', { week: isoWeekNumber(weekStart) })}
      weekRangeLabel={weekRangeLabel}
      isCurrentWeek={weekStart === currentWeekStart}
      plan={plan}
      planLoading={
        !weekReady ||
        weekReservations.isLoading ||
        weekReservations.isPlaceholderData ||
        weekBlockedSlots.isLoading ||
        weekBlockedSlots.isPlaceholderData ||
        openingHours.isLoading ||
        closures.isLoading
      }
      planError={weekReservations.isError || weekBlockedSlots.isError}
      onPrevWeekClick={() => {
        goToWeek(addCalendarDays(weekStart, -7))
      }}
      onNextWeekClick={() => {
        goToWeek(addCalendarDays(weekStart, 7))
      }}
      onThisWeekClick={() => {
        goToWeek(currentWeekStart)
      }}
      onOpenReservationDetails={(reservationId) => {
        void navigate({
          to: '/admin/reservations/$reservationId',
          params: { reservationId },
          search: weekSearch,
        })
      }}
      onEditReservation={(reservationId) => {
        void navigate({
          to: '/admin/manual',
          search: { reservationId, ...weekSearch },
        })
      }}
      onDeleteReservation={async (reservationId) => {
        await reservationActions.remove.mutateAsync(reservationId)
      }}
      deleteBusy={reservationActions.remove.isPending}
      deleteError={reservationActions.remove.isError ? t('admin.deleteFailed') : null}
      onClearDeleteError={() => {
        reservationActions.remove.reset()
      }}
      employees={employees.data}
      selectedEmployeeId={selectedEmployeeId}
      onSelectEmployee={(empId) => {
        void navigate({
          to: '/admin',
          search: {
            week: weekStart,
            employee: empId ?? undefined,
          },
        })
      }}
      onAddReservationClick={() => {
        void navigate({
          to: '/admin/manual',
          search: {
            ...weekSearch,
            ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
          },
        })
      }}
      onListViewClick={() => {
        void navigate({ to: '/admin/reservations', search: weekSearch })
      }}
      privacyToggleBusy={setSlotPrivacy.isPending}
      privacyToggleError={
        setSlotPrivacy.error instanceof Error ? setSlotPrivacy.error.message : null
      }
      onToggleBlockedSlotPrivacy={(slotId, isPrivate) => {
        setSlotPrivacy.mutate({ slotId, isPrivate })
      }}
      onDeleteBlockedSlot={async (slotId) => {
        await deleteGoogleEvent.mutateAsync(slotId)
      }}
      deleteBlockedSlotBusy={deleteGoogleEvent.isPending}
      deleteBlockedSlotError={googleCalendarDeleteErrorMessage(
        deleteGoogleEvent.isError,
        deleteGoogleEvent.error,
        t('admin.googleCalendarDeleteFailed'),
      )}
      onClearDeleteBlockedSlotError={() => {
        deleteGoogleEvent.reset()
      }}
    />
  )
}

export const adminIndexRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/',
  validateSearch: (search: Record<string, unknown>) => v.parse(adminWeekSearchSchema, search),
  component: AdminIndexRoute,
})

export const adminPendingRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/pending',
  component: function AdminPendingRoute() {
    const navigate = useNavigate()
    const actions = useAdminReservationActions()
    const pendingQuery = useAdminPendingReservations(true)

    return (
      <AdminPendingPage
        pending={pendingQuery.pending}
        isLoading={pendingQuery.isLoading}
        isError={pendingQuery.isError}
        confirmingReservationId={
          actions.confirm.isPending ? (actions.confirm.variables ?? null) : null
        }
        confirmError={actions.confirm.error instanceof Error ? actions.confirm.error.message : null}
        onConfirmReservation={(reservationId) => {
          actions.confirm.mutate(reservationId)
        }}
        onScheduleReservation={(reservationId) => {
          void navigate({
            to: '/admin/manual',
            search: { reservationId, from: 'pending' },
          })
        }}
        onOpenReservationDetails={(reservationId) => {
          void navigate({
            to: '/admin/reservations/$reservationId',
            params: { reservationId },
            search: { from: 'pending' },
          })
        }}
      />
    )
  },
})

const calendarSearchSchema = v.object({
  view: optionalSearchParam(v.string()),
  date: ymdSearchParam,
})

/** The week planner on `/admin` replaced the separate calendar; keep old links working. */
export const adminCalendarRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/calendar',
  validateSearch: (search: Record<string, unknown>) => v.parse(calendarSearchSchema, search),
  beforeLoad: ({ search }) => {
    throw redirect({
      to: '/admin',
      search: { week: search.date ? startOfWeekYmd(search.date) : undefined },
    })
  },
})

export const adminReservationsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/reservations',
  validateSearch: (search: Record<string, unknown>) => v.parse(adminWeekSearchSchema, search),
  component: function AdminReservationsRoute() {
    const navigate = useNavigate()
    const { t } = useLocale()
    const search = adminReservationsRoute.useSearch()
    const returnWeek = search.week ? startOfWeekYmd(search.week) : undefined
    const salon = useSalon()
    const today = todayYmdInTimeZone(salon.data?.timezone ?? 'Europe/Vienna')
    const range = listRange(today)
    const reservations = useAdminReservations(range.startIso, range.endIso, true)
    const blockedSlots = useBlockedSlots(range.startIso, range.endIso, true)
    const setSlotPrivacy = useSetBlockedSlotPrivacy()
    const deleteGoogleEvent = useDeleteGoogleCalendarEvent()

    return (
      <AdminReservationsPage
        reservations={reservations.data}
        blockedSlots={blockedSlots.data}
        isLoading={reservations.isLoading || blockedSlots.isLoading}
        isError={reservations.isError || blockedSlots.isError}
        privacyToggleBusy={setSlotPrivacy.isPending}
        privacyToggleError={
          setSlotPrivacy.error instanceof Error ? setSlotPrivacy.error.message : null
        }
        onToggleBlockedSlotPrivacy={(slotId, isPrivate) => {
          setSlotPrivacy.mutate({ slotId, isPrivate })
        }}
        onDeleteBlockedSlot={async (slotId) => {
          await deleteGoogleEvent.mutateAsync(slotId)
        }}
        deleteBlockedSlotBusy={deleteGoogleEvent.isPending}
        deleteBlockedSlotError={googleCalendarDeleteErrorMessage(
          deleteGoogleEvent.isError,
          deleteGoogleEvent.error,
          t('admin.googleCalendarDeleteFailed'),
        )}
        onClearDeleteBlockedSlotError={() => {
          deleteGoogleEvent.reset()
        }}
        onSelectReservation={(reservationId) => {
          void navigate({
            to: '/admin/reservations/$reservationId',
            params: { reservationId },
            search: returnWeek ? { week: returnWeek } : {},
          })
        }}
        onCalendarClick={() => {
          void navigate({
            to: '/admin',
            search: returnWeek ? { week: returnWeek } : {},
          })
        }}
      />
    )
  },
})

export const adminReservationDetailRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/reservations/$reservationId',
  validateSearch: (search: Record<string, unknown>) => v.parse(adminDetailSearchSchema, search),
  component: function AdminReservationDetailRoute() {
    const navigate = useNavigate()
    const { t } = useLocale()
    const { reservationId } = adminReservationDetailRoute.useParams()
    const search = adminReservationDetailRoute.useSearch()
    const returnWeek = search.week ? startOfWeekYmd(search.week) : undefined
    const fromPending = search.from === 'pending'
    const reservation = useAdminReservation(reservationId)
    const customerContext = useCustomerContext(
      {
        customerId: reservation.data?.customerId ?? null,
        firstName: reservation.data?.firstName ?? '',
        lastName: reservation.data?.lastName ?? '',
        email: reservation.data?.email ?? null,
        excludeReservationId: reservationId,
      },
      Boolean(reservation.data),
    )
    const actions = useAdminReservationActions()

    const failed =
      actions.confirm.error ??
      actions.decline.error ??
      actions.cancel.error ??
      actions.complete.error
    const actionError =
      failed instanceof Error ? failed.message : failed ? 'Aktion fehlgeschlagen' : null

    return (
      <AdminReservationDetailPage
        reservation={reservation.data ?? undefined}
        customerContext={customerContext.data}
        customerContextLoading={customerContext.isLoading}
        isLoading={reservation.isLoading}
        actionError={actionError}
        busy={
          actions.confirm.isPending ||
          actions.decline.isPending ||
          actions.cancel.isPending ||
          actions.complete.isPending
        }
        backLabel={fromPending ? t('admin.backToPending') : t('admin.backToCalendar')}
        onBackClick={() => {
          if (fromPending) {
            void navigate({ to: '/admin/pending' })
            return
          }
          void navigate({
            to: '/admin',
            search: returnWeek ? { week: returnWeek } : {},
          })
        }}
        onConfirm={() => {
          actions.confirm.mutate(reservationId)
        }}
        onDecline={() => {
          actions.decline.mutate(reservationId)
        }}
        onCancel={() => {
          actions.cancel.mutate(reservationId)
        }}
        onComplete={() => {
          actions.complete.mutate(reservationId)
        }}
        onEditClick={() => {
          void navigate({
            to: '/admin/manual',
            search: {
              reservationId,
              week: returnWeek,
              from: fromPending ? 'pending' : undefined,
            },
          })
        }}
        onOpenCustomer={(customerId) => {
          void navigate({
            to: '/admin/customers/$customerId',
            params: { customerId },
          })
        }}
      />
    )
  },
})

const manualSearchSchema = v.object({
  reservationId: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  customerId: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  serviceId: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  serviceIds: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  employeeId: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  step: optionalSearchParam(v.picklist(['1', '2'] as const)),
  date: ymdSearchParam,
  month: ymdSearchParam,
  time: optionalSearchParam(v.pipe(v.string(), v.regex(/^\d{2}:\d{2}$/))),
  week: ymdSearchParam,
  from: optionalSearchParam(v.literal('pending')),
})

const viennaYmdOfIso = (iso: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Vienna',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))

export const adminManualRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/manual',
  validateSearch: (search: Record<string, unknown>) => v.parse(manualSearchSchema, search),
  component: function AdminManualRoute() {
    const navigate = useNavigate()
    const { t } = useLocale()
    const search = adminManualRoute.useSearch()
    const editingReservationId = search.reservationId ?? null
    const prefillCustomerId = editingReservationId ? null : (search.customerId ?? null)
    const editing = useAdminReservation(editingReservationId)
    const prefillCustomer = useCustomerDetail(prefillCustomerId, prefillCustomerId !== null)
    const customers = useCustomers('', true)
    const services = useAllServices(true)
    const employees = useActiveEmployees()
    const selectedEmployeeId = search.employeeId ?? null
    const actions = useAdminReservationActions()
    const hydratedEditId = useRef<string | null>(null)
    const [durationOverrideState, setDurationOverrideState] = useState<number | null | undefined>(
      undefined,
    )
    const durationOverride =
      durationOverrideState !== undefined
        ? durationOverrideState
        : editingReservationId && editing.data
          ? editing.data.durationMinutes
          : null
    const [customerLookup, setCustomerLookup] = useState<{
      customerId?: string | null
      firstName: string
      lastName: string
      email: string | null
    } | null>(null)
    const [debouncedLookup, setDebouncedLookup] = useState<{
      customerId?: string | null
      firstName: string
      lastName: string
      email: string | null
    } | null>(null)

    useEffect(() => {
      const effectiveLookup =
        customerLookup ??
        (editing.data
          ? {
              customerId: editing.data.customerId ?? null,
              firstName: editing.data.firstName,
              lastName: editing.data.lastName,
              email: editing.data.email ?? null,
            }
          : prefillCustomer.data?.customer
            ? {
                customerId: prefillCustomer.data.customer.id,
                firstName: prefillCustomer.data.customer.firstName,
                lastName: prefillCustomer.data.customer.lastName,
                email: prefillCustomer.data.customer.email ?? null,
              }
            : null)
      const timer = window.setTimeout(() => {
        setDebouncedLookup(effectiveLookup)
      }, 300)
      return () => {
        window.clearTimeout(timer)
      }
    }, [customerLookup, editing.data, prefillCustomer.data])

    const customerContext = useCustomerContext(
      {
        customerId: debouncedLookup?.customerId ?? null,
        firstName: debouncedLookup?.firstName ?? '',
        lastName: debouncedLookup?.lastName ?? '',
        email: debouncedLookup?.email ?? null,
        excludeReservationId: editingReservationId,
      },
      debouncedLookup !== null,
    )

    useEffect(() => {
      if (!editingReservationId) {
        hydratedEditId.current = null
        return
      }
      if (!editing.data) return
      if (hydratedEditId.current === editingReservationId) return
      hydratedEditId.current = editingReservationId
      const reservation = editing.data
      const serviceIds =
        reservation.serviceIds && reservation.serviceIds.length > 0
          ? reservation.serviceIds
          : [reservation.serviceId]
      const validStartAt = isValidDateString(reservation.startAt) ? reservation.startAt : null
      const date = validStartAt ? viennaYmdOfIso(validStartAt) : undefined
      const time = validStartAt
        ? new Intl.DateTimeFormat('de-AT', {
            timeZone: 'Europe/Vienna',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(validStartAt))
        : undefined
      void navigate({
        to: '/admin/manual',
        search: {
          reservationId: editingReservationId,
          serviceIds: serializeServiceIds(serviceIds),
          employeeId: reservation.employeeId ?? undefined,
          date,
          month: date ? `${date.slice(0, 8)}01` : `${viennaTodayYmd().slice(0, 8)}01`,
          time,
          week: search.week ? startOfWeekYmd(search.week) : undefined,
          from: search.from === 'pending' ? 'pending' : undefined,
        },
        replace: true,
        resetScroll: false,
      })
    }, [editingReservationId, editing.data, navigate, search.week, search.from])

    const todayYmd = viennaTodayYmd()
    const isEdit = editingReservationId !== null
    const selectedServiceIds = parseSelectedServiceIds(search)
    const step: 1 | 2 = isEdit ? 2 : search.step === '2' && selectedServiceIds.length > 0 ? 2 : 1
    const shouldQuerySlots = isEdit || step === 2
    const selectedDate = search.date ?? null
    const monthAnchorYmd =
      search.month ?? (selectedDate ? `${selectedDate.slice(0, 8)}01` : `${todayYmd.slice(0, 8)}01`)
    const returnWeek = search.week ? startOfWeekYmd(search.week) : undefined
    const fromPending = search.from === 'pending'
    const { monthQueryFrom, monthQueryTo, selectedDateInVisibleMonth } = monthSlotQueryPlan(
      monthAnchorYmd,
      todayYmd,
      selectedDate,
    )
    const monthSlots = useAvailableSlots({
      serviceIds: shouldQuerySlots ? selectedServiceIds : [],
      employeeId: selectedEmployeeId,
      fromDateYmd: shouldQuerySlots ? monthQueryFrom : null,
      toDateYmd: shouldQuerySlots ? monthQueryTo : null,
      enforceAdvanceRestrictions: false,
      excludeReservationId: editingReservationId ?? undefined,
      durationMinutesOverride: durationOverride,
    })
    // Fallback for deep links where `date` and `month` point to different months so the
    // time list still loads for `selectedDate` without forcing a second query in the normal case.
    const fallbackDaySlots = useAvailableSlots({
      serviceIds: shouldQuerySlots && !selectedDateInVisibleMonth ? selectedServiceIds : [],
      employeeId: selectedEmployeeId,
      fromDateYmd: shouldQuerySlots && !selectedDateInVisibleMonth ? selectedDate : null,
      toDateYmd: shouldQuerySlots && !selectedDateInVisibleMonth ? selectedDate : null,
      enforceAdvanceRestrictions: false,
      excludeReservationId: editingReservationId ?? undefined,
      durationMinutesOverride: durationOverride,
    })
    const selectedDaySlots =
      selectedDate === null
        ? undefined
        : selectedDateInVisibleMonth
          ? monthSlots.data?.filter((slot) => viennaYmdOfIso(slot.startAt) === selectedDate)
          : fallbackDaySlots.data
    const selectedDaySlotsLoading =
      selectedDate !== null &&
      (selectedDateInVisibleMonth ? monthSlots.isLoading : fallbackDaySlots.isLoading)

    const isSchedulingRequest =
      isEdit && editing.data?.status === 'PENDING' && editing.data?.startAt === null
    const editReady =
      (!isEdit || editing.data != null) &&
      (prefillCustomerId === null || !prefillCustomer.isLoading)
    const submitPending = isEdit ? actions.updateManual.isPending : actions.createManual.isPending
    const submitError = isEdit
      ? actions.updateManual.isError
        ? actions.updateManual.error instanceof Error
          ? actions.updateManual.error.message
          : 'Speichern fehlgeschlagen'
        : null
      : actions.createManual.isError
        ? actions.createManual.error instanceof Error
          ? actions.createManual.error.message
          : 'Speichern fehlgeschlagen'
        : null

    const manualSearchBase = {
      reservationId: editingReservationId ?? undefined,
      customerId: prefillCustomerId ?? undefined,
      week: returnWeek,
      from: fromPending ? ('pending' as const) : undefined,
    }

    if (isEdit && editing.isLoading) {
      return (
        <CircularProgress aria-label={t('admin.detailLoading')} sx={{ display: 'block', m: 4 }} />
      )
    }
    if (isEdit && (editing.isError || !editing.data)) {
      return (
        <Alert severity="error" sx={{ m: 3 }}>
          {t('admin.notFound')}
        </Alert>
      )
    }

    return editReady ? (
      <AdminManualBookingPage
        key={editingReservationId ?? prefillCustomerId ?? 'create'}
        mode={isEdit ? 'edit' : 'create'}
        step={step}
        isSchedulingRequest={isSchedulingRequest}
        customerNotes={editing.data?.notes ?? null}
        services={services.data?.filter((service) => service.active)}
        customers={customers.data}
        customerContext={customerContext.data}
        customerContextLoading={customerContext.isLoading}
        durationMinutesOverride={durationOverride}
        onDurationOverrideChange={setDurationOverrideState}
        onCustomerLookupChange={setCustomerLookup}
        onOpenCustomer={(customerId) => {
          void navigate({
            to: '/admin/customers/$customerId',
            params: { customerId },
          })
        }}
        employees={employees.data}
        selectedEmployeeId={selectedEmployeeId}
        onEmployeeChange={(employeeId) => {
          void navigate({
            to: '/admin/manual',
            search: {
              ...manualSearchBase,
              serviceIds: serializeServiceIds(selectedServiceIds),
              serviceId: undefined,
              employeeId: employeeId ?? undefined,
              step: isEdit ? undefined : step === 2 ? '2' : '1',
              date: isEdit ? (selectedDate ?? undefined) : undefined,
              month: isEdit ? search.month : undefined,
              time: undefined,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        monthAnchorYmd={monthAnchorYmd}
        monthSlots={monthSlots.data}
        monthSlotsLoading={monthSlots.isLoading}
        monthSlotsError={monthSlots.isError}
        selectedServiceIds={selectedServiceIds}
        selectedDate={selectedDate}
        preferredTime={search.time ?? null}
        preferredStartAt={editing.data?.startAt ?? null}
        initialCustomer={
          editing.data
            ? {
                customerId: editing.data.customerId ?? null,
                firstName: editing.data.firstName,
                lastName: editing.data.lastName,
                phone: editing.data.phone,
                email: editing.data.email ?? '',
                internalNote: editing.data.internalNote ?? '',
              }
            : prefillCustomer.data?.customer
              ? {
                  customerId: prefillCustomer.data.customer.id,
                  firstName: prefillCustomer.data.customer.firstName,
                  lastName: prefillCustomer.data.customer.lastName,
                  phone: prefillCustomer.data.customer.phone ?? '',
                  email: prefillCustomer.data.customer.email ?? '',
                  internalNote: '',
                }
              : null
        }
        slots={selectedDaySlots}
        slotsLoading={selectedDaySlotsLoading}
        isSubmitting={submitPending}
        submitError={submitError}
        onBackClick={() => {
          if (fromPending) {
            void navigate({ to: '/admin/pending' })
            return
          }
          void navigate({
            to: '/admin',
            search: returnWeek ? { week: returnWeek } : {},
          })
        }}
        onContinueToDate={() => {
          if (selectedServiceIds.length === 0) return
          void navigate({
            to: '/admin/manual',
            search: {
              ...manualSearchBase,
              serviceIds: serializeServiceIds(selectedServiceIds),
              serviceId: undefined,
              employeeId: selectedEmployeeId ?? undefined,
              step: '2',
              date: undefined,
              month: undefined,
              time: undefined,
            },
            replace: true,
            resetScroll: true,
          })
        }}
        onBackToServices={() => {
          void navigate({
            to: '/admin/manual',
            search: {
              ...manualSearchBase,
              serviceIds: serializeServiceIds(selectedServiceIds),
              serviceId: undefined,
              employeeId: selectedEmployeeId ?? undefined,
              step: '1',
              date: undefined,
              month: undefined,
              time: undefined,
            },
            replace: true,
            resetScroll: true,
          })
        }}
        onToggleService={(serviceId) => {
          const exists = selectedServiceIds.includes(serviceId)
          const nextIds = exists
            ? selectedServiceIds.filter((id) => id !== serviceId)
            : [...selectedServiceIds, serviceId]
          void navigate({
            to: '/admin/manual',
            search: {
              ...manualSearchBase,
              serviceIds: serializeServiceIds(nextIds),
              serviceId: undefined,
              employeeId: selectedEmployeeId ?? undefined,
              step: isEdit ? undefined : nextIds.length > 0 ? (step === 2 ? '2' : '1') : '1',
              date: isEdit ? (selectedDate ?? undefined) : undefined,
              month: isEdit ? search.month : undefined,
              time: undefined,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onSetServices={(nextIds) => {
          void navigate({
            to: '/admin/manual',
            search: {
              ...manualSearchBase,
              serviceIds: serializeServiceIds(nextIds),
              serviceId: undefined,
              employeeId: selectedEmployeeId ?? undefined,
              step: isEdit ? undefined : nextIds.length > 0 ? (step === 2 ? '2' : '1') : '1',
              date: isEdit ? (selectedDate ?? undefined) : undefined,
              month: isEdit ? search.month : undefined,
              time: undefined,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onMonthAnchorChange={(anchorYmd) => {
          void navigate({
            to: '/admin/manual',
            search: {
              ...manualSearchBase,
              serviceIds: serializeServiceIds(selectedServiceIds),
              serviceId: undefined,
              employeeId: selectedEmployeeId ?? undefined,
              step: isEdit ? undefined : '2',
              date: undefined,
              month: `${anchorYmd.slice(0, 8)}01`,
              time: undefined,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onDateChange={(dateYmd) => {
          void navigate({
            to: '/admin/manual',
            search: {
              ...manualSearchBase,
              serviceIds: serializeServiceIds(selectedServiceIds),
              serviceId: undefined,
              employeeId: selectedEmployeeId ?? undefined,
              step: isEdit ? undefined : '2',
              date: dateYmd,
              month: `${dateYmd.slice(0, 8)}01`,
              time: undefined,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onSubmit={(input) => {
          if (isEdit && editingReservationId) {
            actions.updateManual.mutate(
              {
                reservationId: editingReservationId,
                ...input,
                ...(isSchedulingRequest ? { confirm: true } : {}),
              },
              {
                onSuccess: (reservation) => {
                  void navigate({
                    to: '/admin/reservations/$reservationId',
                    params: { reservationId: reservation.reservationId },
                    search: {
                      week: returnWeek,
                      from: fromPending ? 'pending' : undefined,
                    },
                  })
                },
              },
            )
            return
          }
          actions.createManual.mutate(
            {
              ...input,
              idempotencyKey:
                typeof crypto !== 'undefined' && 'randomUUID' in crypto
                  ? crypto.randomUUID()
                  : `manual-${Date.now()}`,
            },
            {
              onSuccess: (result) => {
                void navigate({
                  to: '/admin/reservations/$reservationId',
                  params: { reservationId: result.reservationId },
                  search: {
                    week: returnWeek,
                    from: fromPending ? 'pending' : undefined,
                  },
                })
              },
            },
          )
        }}
      />
    ) : null
  },
})

export const adminServicesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/services',
  component: function AdminServicesRoute() {
    const navigate = useNavigate()
    const services = useAllServices(true)
    const employeeManagementEnabled = isEmployeeManagementEnabled()
    const employees = useActiveEmployees(employeeManagementEnabled)
    const saveService = useSaveService()
    const moveServiceMutation = useMoveService()
    return (
      <AdminServicesPage
        services={services.data}
        employees={
          employeeManagementEnabled
            ? employees.data?.map((emp) => ({
                id: emp.id,
                displayName: emp.displayName,
                serviceIds: emp.serviceIds,
              }))
            : undefined
        }
        isLoading={services.isLoading}
        isError={services.isError}
        saving={saveService.isPending}
        moving={moveServiceMutation.isPending}
        onSave={(serviceId, draft) => saveService.mutateAsync({ serviceId, draft })}
        onMove={(serviceId, direction) => moveServiceMutation.mutateAsync({ serviceId, direction })}
        onBackClick={() => {
          void navigate({ to: '/admin/settings' })
        }}
      />
    )
  },
})

const AdminOpeningHoursRoute: React.FunctionComponent = () => {
  const navigate = useNavigate()
  const salon = useSalon()
  const timeZone = salon.data?.timezone ?? 'Europe/Vienna'
  const todayYmd = todayYmdInTimeZone(timeZone)
  const hours = useOpeningHours(true)
  const closures = useClosures(true)
  const { saveWeekly, addAbsence, removeAbsence } = useOpeningHoursAdmin()
  const [draftRange, setDraftRange] = useState<{ startYmd: string; endYmd: string } | null>(null)
  const draftQuery = draftRange
    ? reservationQueryRange(draftRange.startYmd, draftRange.endYmd)
    : null
  const draftReservations = useAdminReservations(
    draftQuery?.startIso ?? '',
    draftQuery?.endIso ?? '',
    draftQuery !== null,
  )
  const onDraftDatesChange = useCallback((range: { startYmd: string; endYmd: string } | null) => {
    setDraftRange((current) =>
      current?.startYmd === range?.startYmd && current?.endYmd === range?.endYmd ? current : range,
    )
  }, [])

  return (
    <AdminOpeningHoursPage
      todayYmd={todayYmd}
      timeZone={timeZone}
      weekly={hours.data}
      weeklyLoading={hours.isLoading}
      weeklyError={hours.isError}
      weeklySave={{
        saving: saveWeekly.isPending,
        saved: saveWeekly.isSuccess,
        error: saveWeekly.error instanceof Error ? saveWeekly.error.message : null,
      }}
      onSaveWeekly={(draft) => {
        saveWeekly.mutate(draft)
      }}
      absences={closures.data ? upcomingAbsences(closures.data, todayYmd) : undefined}
      absencesLoading={closures.isLoading}
      absencesError={closures.isError}
      deletingAbsenceId={removeAbsence.isPending ? (removeAbsence.variables?.id ?? null) : null}
      onDeleteAbsence={(absence) => {
        removeAbsence.mutate(absence)
      }}
      draftReservations={draftQuery ? draftReservations.data : undefined}
      onDraftDatesChange={onDraftDatesChange}
      onAddAbsence={(absence) => addAbsence.mutateAsync(absence)}
      onBackClick={() => {
        void navigate({ to: '/admin/settings' })
      }}
    />
  )
}

export const adminOpeningHoursRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/opening-hours',
  component: AdminOpeningHoursRoute,
})

/** Holidays are managed together with opening hours; keep old links working. */
export const adminHolidaysRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/holidays',
  beforeLoad: () => {
    throw redirect({ to: '/admin/opening-hours' })
  },
})

const adminSettingsSearchSchema = v.object({
  gcalEmployee: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
})

export const adminSettingsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/settings',
  validateSearch: (search) => v.parse(adminSettingsSearchSchema, search),
  component: function AdminSettingsRoute() {
    const settingsSearch = adminSettingsRoute.useSearch()
    const navigate = useNavigate()
    const { user, isOperator } = useAuth()
    const profile = useUserProfile(!isOperator && user ? user.uid : null)
    const isPrimaryAdmin = !isOperator && profile.data?.isPrimaryAdmin === true
    const settings = useBookingSettings(true)
    const salon = useSalon()
    const saveSettings = useSaveBookingSettings()
    const saveSalon = useSaveSalonDetails()
    const demoStatus = useDemoModeStatus(isOperator)
    const setDemoMode = useSetDemoMode()
    const staffOverview = useStaffOverview(isOperator || isPrimaryAdmin)
    const userAccounts = useUserAccounts(isOperator)
    const deleteUserAccountMutation = useDeleteUserAccount()
    const createFirstAdmin = useCreateFirstSalonAdmin()
    const createEmployee = useCreateEmployeeAccount()
    const employeeManagementEnabled = isEmployeeManagementEnabled()
    const ops = useAdminOps()
    const employees = useActiveEmployees()
    const gcalEmployeeId = settingsSearch.gcalEmployee ?? null
    const setGcalEmployeeId = (empId: string | null) => {
      void navigate({
        to: '/admin/settings',
        search: { gcalEmployee: empId ?? undefined },
        replace: true,
      })
    }
    const gcalStatus = useGoogleCalendarStatus(true, gcalEmployeeId)
    const gcalActions = useGoogleCalendarActions(gcalEmployeeId)
    const { t } = useLocale()
    const errorText = (error: unknown): string | null =>
      error instanceof Error ? error.message : error ? String(error) : null

    return (
      <AdminSettingsPage
        settings={settings.data}
        settingsLoading={settings.isLoading}
        settingsError={settings.isError}
        settingsSave={{
          saving: saveSettings.isPending,
          saved: saveSettings.isSuccess,
          error: errorText(saveSettings.error),
        }}
        onSaveSettings={(next) => {
          saveSettings.mutate(next)
        }}
        salon={salon.data}
        salonLoading={salon.isLoading}
        salonSave={{
          saving: saveSalon.isPending,
          saved: saveSalon.isSuccess,
          error: errorText(saveSalon.error),
        }}
        onSaveSalon={(details) => {
          saveSalon.mutate(details)
        }}
        googleCalendar={{
          employees: employees.data,
          selectedEmployeeId: gcalEmployeeId,
          onSelectEmployee: setGcalEmployeeId,
          status: gcalStatus.data,
          loading: gcalStatus.isLoading,
          error: errorText(gcalStatus.error),
          connecting: gcalActions.connect.isPending,
          connectedJustNow: gcalActions.connect.isSuccess,
          syncing: gcalActions.sync.isPending,
          importingHistory: gcalActions.importHistory.isPending,
          disconnecting: gcalActions.disconnect.isPending,
          actionError:
            errorText(gcalActions.connect.error) ??
            errorText(gcalActions.sync.error) ??
            errorText(gcalActions.importHistory.error) ??
            errorText(gcalActions.disconnect.error),
          syncMessage: gcalActions.sync.data
            ? t('admin.googleCalendarSyncResult', {
                blocked: gcalActions.sync.data.syncedBlockedSlots,
                pushed: gcalActions.sync.data.pushedReservations,
              })
            : null,
          historyImportMessage: gcalActions.importHistory.data
            ? t('admin.googleCalendarHistoryResult', {
                imported: gcalActions.importHistory.data.importedEvents,
                written: gcalActions.importHistory.data.writtenEvents,
              })
            : null,
          onConnect: (calendarId) => {
            gcalActions.connect.mutate(calendarId)
          },
          onSyncNow: () => {
            gcalActions.sync.mutate()
          },
          onImportHistory: () => {
            gcalActions.importHistory.mutate()
          },
          onDisconnect: () => {
            gcalActions.disconnect.mutate()
          },
        }}
        isOperator={isOperator}
        isPrimaryAdmin={isPrimaryAdmin}
        demoMode={{
          enabled: demoStatus.data?.enabled ?? false,
          loading: demoStatus.isLoading,
          saving: setDemoMode.isPending,
          error: errorText(setDemoMode.error),
          onToggle: (enabled) => {
            setDemoMode.mutate(enabled)
          },
        }}
        staffOverview={staffOverview.data}
        userAccounts={
          isOperator
            ? {
                accounts: userAccounts.data,
                loading: userAccounts.isLoading,
                error: errorText(userAccounts.error),
                deletingUid: deleteUserAccountMutation.isPending
                  ? (deleteUserAccountMutation.variables ?? null)
                  : null,
                deleteError: errorText(deleteUserAccountMutation.error),
                onDelete: async (uid) => {
                  await deleteUserAccountMutation.mutateAsync(uid)
                },
              }
            : undefined
        }
        onCreateFirstAdmin={async (input) => {
          await createFirstAdmin.mutateAsync(input)
        }}
        onCreateEmployee={
          employeeManagementEnabled
            ? undefined
            : async (input) => {
                await createEmployee.mutateAsync(input)
              }
        }
        employeeManagementEnabled={employeeManagementEnabled}
        onEmployeesClick={
          employeeManagementEnabled
            ? () => {
                void navigate({ to: '/admin/employees' })
              }
            : undefined
        }
        onHomepageClick={() => {
          void navigate({ to: '/admin/homepage' })
        }}
        onServicesClick={() => {
          void navigate({ to: '/admin/services' })
        }}
        onOpeningHoursClick={() => {
          void navigate({ to: '/admin/opening-hours' })
        }}
        onActivityLogsClick={() => {
          void navigate({ to: '/admin/activity-logs' })
        }}
        expireBusy={ops.processPending.isPending}
        expireMessage={
          ops.processPending.isSuccess && ops.processPending.data
            ? t('admin.expireResult', {
                expired: ops.processPending.data.expired,
                scanned: ops.processPending.data.scanned,
              })
            : null
        }
        expireError={errorText(ops.processPending.error)}
        onExpirePendingClick={() => {
          ops.processPending.mutate()
        }}
      />
    )
  },
})

export const adminEmployeesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/employees',
  beforeLoad: () => {
    if (!isEmployeeManagementEnabled()) {
      throw redirect({ to: '/admin/settings' })
    }
  },
  component: function AdminEmployeesRoute() {
    const navigate = useNavigate()
    const { user, isOperator } = useAuth()
    const salon = useSalon()
    const salonTimezone = salon.data?.timezone ?? 'Europe/Vienna'
    const profile = useUserProfile(!isOperator && user ? user.uid : null)
    const canManageAccounts = isOperator || profile.data?.role === 'admin'
    const employeesQuery = useAdminEmployees(true)
    const staffOverview = useStaffOverview(true)
    const services = useAllServices(true)
    const createAccount = useCreateEmployeeAccount()
    const linkProfile = useCreateEmployeeProfileForAdmin()
    const updateProfile = useUpdateEmployeeProfile()
    const setBookable = useSetEmployeeBookable()
    const setAuthDisabled = useSetEmployeeAuthDisabled()
    const setPassword = useSetEmployeePassword()
    const setRole = useSetEmployeeRole()
    const sendPasswordReset = useSendEmployeePasswordReset()
    const softRemove = useSoftRemoveEmployee()
    const saveWeeklyWorkingHours = useSaveEmployeeWeeklyWorkingHours()
    const saveDayException = useSaveEmployeeDayException()
    const deleteDayException = useDeleteEmployeeDayException()
    const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null)
    const employeeHours = useEmployeeWorkingHours(selectedEmployeeId, selectedEmployeeId !== null)
    const employeeExceptions = useEmployeeDayExceptions(
      selectedEmployeeId,
      selectedEmployeeId !== null,
    )
    const errorText = (error: unknown): string | null =>
      error instanceof Error ? error.message : error ? String(error) : null

    const employeeIds = new Set(employeesQuery.data?.map((emp) => emp.id) ?? [])
    const allStaff = staffOverview.data?.staff ?? []
    const linkableAdmins = allStaff.filter((member) => !employeeIds.has(member.uid))

    return (
      <AdminEmployeesPage
        employees={employeesQuery.data}
        isLoading={employeesQuery.isLoading}
        isError={employeesQuery.isError}
        staffMembers={allStaff}
        linkableAdmins={linkableAdmins}
        services={services.data}
        servicesLoading={services.isLoading}
        canManageAccounts={canManageAccounts}
        currentUserUid={user?.uid ?? null}
        selectedEmployeeId={selectedEmployeeId}
        onSelectEmployee={setSelectedEmployeeId}
        onBackClick={() => {
          void navigate({ to: '/admin/settings' })
        }}
        onCreateEmployeeAccount={async (input) => createAccount.mutateAsync(input)}
        onLinkAdminProfile={async (input) => {
          await linkProfile.mutateAsync(input)
        }}
        onSaveProfile={async (input) => {
          await updateProfile.mutateAsync(input)
        }}
        onSetBookable={async (employeeUid, active) => {
          await setBookable.mutateAsync({ employeeUid, active })
        }}
        onSetAuthDisabled={async (employeeUid, disabled) => {
          await setAuthDisabled.mutateAsync({ employeeUid, disabled })
        }}
        onSetPassword={async (employeeUid, password) => {
          await setPassword.mutateAsync({ employeeUid, password })
        }}
        onSetRole={async (employeeUid, role) => {
          await setRole.mutateAsync({ employeeUid, role })
        }}
        onSendPasswordReset={async (email) => {
          await sendPasswordReset.mutateAsync(email)
        }}
        onSoftRemove={async (employeeUid) => {
          await softRemove.mutateAsync({ employeeUid })
        }}
        employeeWeekly={employeeHours.data}
        employeeWeeklyLoading={employeeHours.isLoading}
        employeeWeeklyError={employeeHours.isError}
        weeklyHoursSave={{
          saving: saveWeeklyWorkingHours.isPending,
          saved: saveWeeklyWorkingHours.isSuccess,
          error: errorText(saveWeeklyWorkingHours.error),
        }}
        onSaveWeeklyHours={(draft) => {
          if (!selectedEmployeeId) return
          saveWeeklyWorkingHours.mutate({ employeeUid: selectedEmployeeId, draft })
        }}
        employeeDayExceptions={employeeExceptions.data}
        employeeDayExceptionsLoading={employeeExceptions.isLoading}
        employeeDayExceptionsError={employeeExceptions.isError}
        onSaveDayException={async (input) => {
          await saveDayException.mutateAsync(input)
        }}
        onDeleteDayException={async (input) => {
          await deleteDayException.mutateAsync(input)
        }}
        todayYmd={todayYmdInTimeZone(salonTimezone)}
        bookableBusy={setBookable.isPending}
        authBusy={setAuthDisabled.isPending}
        profileBusy={updateProfile.isPending}
        createBusy={createAccount.isPending}
        linkBusy={linkProfile.isPending}
        removeBusy={softRemove.isPending}
        passwordBusy={setPassword.isPending}
        roleBusy={setRole.isPending}
        passwordResetBusy={sendPasswordReset.isPending}
        dayExceptionBusy={saveDayException.isPending || deleteDayException.isPending}
      />
    )
  },
})

export const adminHomepageRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/homepage',
  component: function AdminHomepageRoute() {
    const navigate = useNavigate()
    const config = useHomepageConfig()
    const saveConfig = useSaveHomepageConfig()
    const errorText = (error: unknown): string | null =>
      error instanceof Error ? error.message : error ? String(error) : null

    return (
      <AdminHomepagePage
        config={config.data}
        isLoading={config.isLoading}
        isError={config.isError}
        save={{
          saving: saveConfig.isPending,
          saved: saveConfig.isSuccess,
          error: errorText(saveConfig.error),
        }}
        onSave={(next) => {
          saveConfig.mutate(next)
        }}
        onUploadImage={uploadHomepageImage}
        onBackClick={() => {
          void navigate({ to: '/admin' })
        }}
      />
    )
  },
})

export const adminActivityLogsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/activity-logs',
  component: function AdminActivityLogsRoute() {
    const navigate = useNavigate()
    const logs = useActivityLogs(200)

    return (
      <AdminActivityLogsPage
        logs={logs.data?.logs ?? []}
        skippedCount={logs.data?.skippedCount ?? 0}
        loading={logs.isLoading}
        refreshing={logs.isFetching}
        error={logs.isError}
        onRefresh={() => {
          void logs.refetch()
        }}
        onBackClick={() => {
          void navigate({ to: '/admin/settings' })
        }}
      />
    )
  },
})

const customersSearchSchema = v.object({
  q: optionalSearchParam(v.string()),
})

export const adminCustomersRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/customers',
  validateSearch: (search: Record<string, unknown>) => v.parse(customersSearchSchema, search),
  component: function AdminCustomersRoute() {
    const navigate = useNavigate()
    const search = adminCustomersRoute.useSearch()
    const q = search.q ?? ''
    const customers = useCustomers(q, true)
    const saveCustomer = useSaveCustomer()

    return (
      <AdminCustomersPage
        customers={customers.data}
        searchQuery={q}
        onSearchChange={(next) => {
          void navigate({
            to: '/admin/customers',
            search: { q: next || undefined },
            replace: true,
          })
        }}
        isLoading={customers.isLoading}
        isError={customers.isError}
        saving={saveCustomer.isPending}
        saveError={saveCustomer.error instanceof Error ? saveCustomer.error.message : null}
        onSelectCustomer={(customerId) => {
          void navigate({
            to: '/admin/customers/$customerId',
            params: { customerId },
          })
        }}
        onCreateCustomer={async (input) => {
          const created = await saveCustomer.mutateAsync(input)
          void navigate({
            to: '/admin/customers/$customerId',
            params: { customerId: created.id },
          })
        }}
      />
    )
  },
})

export const adminCustomerDetailRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/customers/$customerId',
  component: function AdminCustomerDetailRoute() {
    const navigate = useNavigate()
    const { customerId } = adminCustomerDetailRoute.useParams()
    const detail = useCustomerDetail(customerId, true)
    const saveCustomer = useSaveCustomer()
    const archiveCustomer = useArchiveCustomer()

    return (
      <AdminCustomerDetailPage
        detail={detail.data}
        isLoading={detail.isLoading}
        isError={detail.isError}
        saving={saveCustomer.isPending}
        saved={saveCustomer.isSuccess}
        saveError={saveCustomer.error instanceof Error ? saveCustomer.error.message : null}
        archiving={archiveCustomer.isPending}
        archiveError={archiveCustomer.error instanceof Error ? archiveCustomer.error.message : null}
        onBackClick={() => {
          void navigate({ to: '/admin/customers', search: { q: undefined } })
        }}
        onBookForCustomer={(customer) => {
          void navigate({
            to: '/admin/manual',
            search: { customerId: customer.id },
          })
        }}
        onOpenReservation={(reservationId) => {
          void navigate({
            to: '/admin/reservations/$reservationId',
            params: { reservationId },
          })
        }}
        onSave={(input) => {
          saveCustomer.mutate(input)
        }}
        onArchive={() => {
          archiveCustomer.mutate(customerId, {
            onSuccess: () => {
              void navigate({ to: '/admin/customers', search: { q: undefined } })
            },
          })
        }}
      />
    )
  },
})
