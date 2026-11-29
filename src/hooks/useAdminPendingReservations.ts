import { useQuery } from '@tanstack/react-query'

import { summarizeDashboard } from '../data/adminDashboard'
import { todayYmdInTimeZone } from '../data/calendarMath'
import { fetchPendingReservations, type ReservationWithId } from '../data/reservations'
import { getSalonId } from '../data/salonConfig'
import { queryKeyOf } from './queryKeys'
import { useSalon } from './useSalon'

export type UseAdminPendingReservationsResult = {
  pending: ReservationWithId[] | undefined
  isLoading: boolean
  isError: boolean
}

/**
 * Upcoming and unscheduled (request-only) PENDING reservations for the staff “Anfragen” queue.
 */
export function useAdminPendingReservations(enabled: boolean): UseAdminPendingReservationsResult {
  const salon = useSalon()
  const timeZone = salon.data?.timezone ?? 'Europe/Vienna'
  const today = todayYmdInTimeZone(timeZone)
  const pendingQuery = useQuery({
    queryKey: queryKeyOf('adminReservations', getSalonId(), 'pending'),
    queryFn: fetchPendingReservations,
    enabled,
    refetchOnWindowFocus: true,
  })
  const pending = pendingQuery.data
    ? summarizeDashboard(pendingQuery.data, today, timeZone).pending
    : undefined

  return {
    pending,
    isLoading: pendingQuery.isLoading,
    isError: pendingQuery.isError,
  }
}
