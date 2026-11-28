import { useQuery, type UseQueryResult } from '@tanstack/react-query'

import { listAllUserAccounts, type ManagedUserAccount } from '../data/adminAccessApi'
import { queryKeyOf } from './queryKeys'

export function useUserAccounts(enabled: boolean): UseQueryResult<ManagedUserAccount[]> {
  return useQuery({
    queryKey: queryKeyOf('userAccounts'),
    queryFn: listAllUserAccounts,
    enabled,
  })
}
