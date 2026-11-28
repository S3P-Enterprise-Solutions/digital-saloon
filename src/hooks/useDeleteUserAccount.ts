import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query'

import { deleteUserAccount } from '../data/adminAccessApi'
import { queryKeyOf } from './queryKeys'

export function useDeleteUserAccount(): UseMutationResult<
  { ok: true; uid: string },
  Error,
  string
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteUserAccount,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('userAccounts') })
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('staffOverview') })
      void queryClient.invalidateQueries({ queryKey: queryKeyOf('employees') })
    },
  })
}
