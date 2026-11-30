import { useMutation, type UseMutationResult } from '@tanstack/react-query'

import { sendEmployeePasswordEmail } from '../data/adminAccessApi'

export function useSendEmployeePasswordReset(): UseMutationResult<void, Error, string> {
  return useMutation({
    mutationFn: sendEmployeePasswordEmail,
  })
}
