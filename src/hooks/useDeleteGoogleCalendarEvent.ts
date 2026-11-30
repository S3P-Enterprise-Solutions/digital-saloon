import { useMutation, useQueryClient } from '@tanstack/react-query'

import { deleteGoogleCalendarEvent } from '../data/blockedSlots'
import { queryKeyOf } from './queryKeys'

export function useDeleteGoogleCalendarEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (slotId: string) => deleteGoogleCalendarEvent(slotId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('blockedSlots') })
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('availableSlots') })
    },
  })
}
