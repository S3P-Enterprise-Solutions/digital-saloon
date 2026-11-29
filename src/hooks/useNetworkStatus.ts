import { useSyncExternalStore } from 'react'

import { isConstrainedNetwork } from '../data/networkHints'

function subscribeOnline(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => {
    window.removeEventListener('online', callback)
    window.removeEventListener('offline', callback)
  }
}

function getOnlineSnapshot(): boolean {
  if (typeof navigator === 'undefined') return true
  return navigator.onLine
}

/** Tracks browser online/offline status reactively. */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeOnline, getOnlineSnapshot, () => true)
}

/** Non-hook helper for one-shot prefetch guards. */
export function isConstrainedNetworkNow(): boolean {
  return isConstrainedNetwork()
}
