import { useMutation, useQueryClient } from '@tanstack/react-query'
import { signOut } from 'firebase/auth'

import { logClientActivity } from '../data/activityLogApi'
import { unregisterStoredPushToken } from '../data/pushNotificationsApi'
import { firebaseAuth } from '../firebase'
import { clearPrivateQueries } from './queryKeys'

export function useSignOut() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      // Log and unregister push token before signing out so request.auth still identifies the user.
      await Promise.race([
        Promise.allSettled([
          logClientActivity({ action: 'admin_logout', path: '/admin' }),
          unregisterStoredPushToken(),
        ]),
        new Promise<void>((resolve) => setTimeout(resolve, 1000)),
      ])
      await signOut(firebaseAuth)
    },
    onSuccess: () => {
      clearPrivateQueries(queryClient)
    },
  })
}
