import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query'

import { callSetEmployeeRole, type SetEmployeeRoleInput } from '../data/employeeAdminApi'
import { queryKeyOf } from './queryKeys'

export function useSetEmployeeRole(): UseMutationResult<void, Error, SetEmployeeRoleInput> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: callSetEmployeeRole,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('staffOverview') })
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('employees') })
    },
  })
}
