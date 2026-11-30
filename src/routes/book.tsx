import { lazy, useMemo } from 'react'
import { createRoute, redirect, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { getAppMode } from './appMode'
import { bookingFailureOf } from '../data/bookingApi'
import { addMonths, viennaTodayYmd, weekStartMondayYmd } from '../data/bookingCalendar'
import { optionalSearchParam } from '../data/schemas'
import { parseSelectedServiceIds, serializeServiceIds } from '../data/serviceSelection'
import { isRequestOnlySelection, localizedServiceName } from '../data/serviceForm'
import { useActiveServices } from '../hooks/useActiveServices'
import { isEmployeeManagementEnabled } from '../brands/employeeManagement'
import { useListBookableEmployees } from '../hooks/useListBookableEmployees'
import { useAvailableSlots } from '../hooks/useAvailableSlots'
import { useCreateReservation } from '../hooks/useCreateReservation'
import { useLocale } from '../i18n'
import { customerOnly } from './customerOnly'
import { rootRoute } from './root'

const BookingWizardPage = lazy(() =>
  import('../pages/BookingWizardPage').then((m) => ({ default: m.BookingWizardPage })),
)

const bookSearchSchema = v.object({
  serviceId: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  serviceIds: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  employeeId: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  step: optionalSearchParam(v.picklist(['1', '2'] as const)),
  date: optionalSearchParam(v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/))),
  startAt: optionalSearchParam(v.pipe(v.string(), v.minLength(1))),
  week: optionalSearchParam(v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/))),
  month: optionalSearchParam(v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/))),
})

export const bookRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/book',
  beforeLoad: () => {
    if (getAppMode() === 'admin') {
      throw redirect({ to: '/admin' })
    }
  },
  validateSearch: (search: Record<string, unknown>) => v.parse(bookSearchSchema, search),
  component: customerOnly(function BookWizardRoute() {
    const navigate = useNavigate()
    const search = bookRoute.useSearch()
    const { locale } = useLocale()
    const services = useActiveServices()
    const create = useCreateReservation()

    const today = viennaTodayYmd()
    const selectedServiceIds = parseSelectedServiceIds(search)
    const employeeManagementEnabled = isEmployeeManagementEnabled()
    const bookableEmployees = useListBookableEmployees(employeeManagementEnabled)
    const selectedServices = useMemo(
      () => services.data?.filter((item) => selectedServiceIds.includes(item.id)) ?? [],
      [services.data, selectedServiceIds],
    )
    const employees = useMemo(() => {
      if (!employeeManagementEnabled || !bookableEmployees.data) return undefined
      const eligible = bookableEmployees.data.filter((emp) => {
        const employeeOffersAll =
          emp.serviceIds.length === 0 ||
          selectedServiceIds.every((serviceId) => emp.serviceIds.includes(serviceId))
        if (!employeeOffersAll) return false
        return selectedServices.every(
          (service) =>
            !service.allowedEmployeeIds ||
            service.allowedEmployeeIds.length === 0 ||
            service.allowedEmployeeIds.includes(emp.id),
        )
      })
      return eligible.map((emp) => ({ id: emp.id, displayName: emp.displayName }))
    }, [bookableEmployees.data, employeeManagementEnabled, selectedServiceIds, selectedServices])
    const step: 1 | 2 =
      search.step === '2' || (!search.step && selectedServiceIds.length > 0) ? 2 : 1
    const weekAnchorYmd = search.week ?? weekStartMondayYmd(today)
    const monthAnchorYmd = search.month ?? `${today.slice(0, 8)}01`
    const rangeFrom = today
    const rangeTo = addMonths(today, 2)

    const selectedEmployeeId = search.employeeId ?? null
    const isRequestOnly = isRequestOnlySelection(selectedServices)

    const rangeSlots = useAvailableSlots({
      serviceIds: step === 2 && !isRequestOnly ? selectedServiceIds : [],
      employeeId: selectedEmployeeId,
      fromDateYmd: step === 2 && !isRequestOnly && selectedServiceIds.length > 0 ? rangeFrom : null,
      toDateYmd: step === 2 && !isRequestOnly && selectedServiceIds.length > 0 ? rangeTo : null,
    })

    const attemptKey = `${selectedServiceIds.join(',')}|${isRequestOnly ? 'request' : (search.startAt ?? '')}`
    const idempotencyKey = useMemo(() => {
      void attemptKey
      return typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `idemp-${Date.now()}-${Math.random().toString(36).slice(2)}`
    }, [attemptKey])

    return (
      <BookingWizardPage
        privacyHref="/datenschutz"
        services={services.data}
        servicesLoading={services.isLoading}
        servicesError={services.isError}
        step={step}
        selectedServiceIds={selectedServiceIds}
        employees={employees}
        selectedEmployeeId={selectedEmployeeId}
        onSelectEmployee={
          employeeManagementEnabled
            ? (employeeId) => {
                void navigate({
                  to: '/book',
                  search: {
                    ...search,
                    employeeId: employeeId ?? undefined,
                    startAt: undefined,
                  },
                  replace: true,
                  resetScroll: false,
                })
              }
            : undefined
        }
        selectedDate={search.date ?? null}
        selectedStartAt={search.startAt ?? null}
        rangeSlots={rangeSlots.data}
        rangeLoading={rangeSlots.isLoading}
        rangeError={rangeSlots.isError}
        isSubmitting={create.isPending}
        submitFailure={
          // Only for the slot/request that failed: picking another time clears the message.
          create.isError &&
          (isRequestOnly
            ? create.variables?.startAt === null
            : create.variables?.startAt === search.startAt)
            ? bookingFailureOf(create.error)
            : null
        }
        weekAnchorYmd={weekAnchorYmd}
        monthAnchorYmd={monthAnchorYmd}
        onToggleService={(serviceId) => {
          const exists = selectedServiceIds.includes(serviceId)
          const nextIds = exists
            ? selectedServiceIds.filter((id) => id !== serviceId)
            : [...selectedServiceIds, serviceId]
          void navigate({
            to: '/book',
            search: {
              serviceIds: serializeServiceIds(nextIds),
              employeeId: selectedEmployeeId ?? undefined,
              step: '1',
              date: undefined,
              startAt: undefined,
              week: weekAnchorYmd,
              month: monthAnchorYmd,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onContinueToDate={() => {
          if (selectedServiceIds.length === 0) return
          void navigate({
            to: '/book',
            search: {
              serviceIds: serializeServiceIds(selectedServiceIds),
              employeeId: selectedEmployeeId ?? undefined,
              step: '2',
              date: isRequestOnly ? undefined : search.date,
              startAt: undefined,
              week: weekAnchorYmd,
              month: monthAnchorYmd,
            },
            replace: true,
            resetScroll: true,
          })
        }}
        onBackToServices={() => {
          void navigate({
            to: '/book',
            search: {
              serviceIds: serializeServiceIds(selectedServiceIds),
              employeeId: selectedEmployeeId ?? undefined,
              step: '1',
              date: search.date,
              startAt: undefined,
              week: weekAnchorYmd,
              month: monthAnchorYmd,
            },
            replace: true,
            resetScroll: true,
          })
        }}
        onMonthAnchorChange={(anchorYmd) => {
          void navigate({
            to: '/book',
            search: {
              serviceIds: serializeServiceIds(selectedServiceIds),
              employeeId: selectedEmployeeId ?? undefined,
              step: '2',
              date: search.date,
              startAt: search.startAt,
              week: weekAnchorYmd,
              month: `${anchorYmd.slice(0, 8)}01`,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onSelectDate={(dateYmd) => {
          void navigate({
            to: '/book',
            search: {
              serviceIds: serializeServiceIds(selectedServiceIds),
              employeeId: selectedEmployeeId ?? undefined,
              step: '2',
              date: dateYmd,
              startAt: undefined,
              week: weekStartMondayYmd(dateYmd),
              month: `${dateYmd.slice(0, 8)}01`,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onSelectTime={(startAt) => {
          void navigate({
            to: '/book',
            search: {
              serviceIds: serializeServiceIds(selectedServiceIds),
              employeeId: selectedEmployeeId ?? undefined,
              step: '2',
              date: search.date,
              startAt,
              week: weekAnchorYmd,
              month: monthAnchorYmd,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onClearTime={() => {
          void navigate({
            to: '/book',
            search: {
              serviceIds: serializeServiceIds(selectedServiceIds),
              employeeId: selectedEmployeeId ?? undefined,
              step: '2',
              date: search.date,
              startAt: undefined,
              week: weekAnchorYmd,
              month: monthAnchorYmd,
            },
            replace: true,
            resetScroll: false,
          })
        }}
        onSubmit={(input) => {
          if (selectedServiceIds.length === 0) return
          if (!isRequestOnly && !search.startAt) return
          const submittedStartAt = isRequestOnly ? null : search.startAt!
          create.mutate(
            {
              serviceId: selectedServiceIds[0]!,
              serviceIds: selectedServiceIds,
              ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
              startAt: submittedStartAt,
              firstName: input.firstName,
              lastName: input.lastName,
              phone: input.phone,
              email: input.email,
              notes: input.notes,
              locale,
              privacyAccepted: true,
              idempotencyKey,
            },
            {
              onSuccess: (result) => {
                if (!result.managementToken) {
                  void navigate({ to: '/book' })
                  return
                }
                const combinedName = selectedServices
                  .map((service) => localizedServiceName(service, locale))
                  .join(' + ')
                void navigate({
                  to: '/booking/confirmed',
                  search: {
                    reservationId: result.reservationId,
                    token: result.managementToken,
                    status: result.status,
                    serviceName: combinedName,
                    startAt: submittedStartAt ?? '',
                  },
                })
              },
            },
          )
        }}
      />
    )
  }),
})
