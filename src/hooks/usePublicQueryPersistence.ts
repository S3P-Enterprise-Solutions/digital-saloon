import { useEffect } from 'react'
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'

import { isPublicQueryRoot } from './queryKeys'

const STORAGE_KEY = 'salonflow:public-cache:v1'
const MAX_AGE_MS = 24 * 60 * 60 * 1000 // 24 hours
const WRITE_DEBOUNCE_MS = 500

/** Public roots that are safe and valuable to persist across reloads (excludes dynamic slots/tokens). */
const PERSISTABLE_ROOTS = new Set<string>(['salon', 'homepageConfig', 'services', 'openingHours'])

type PersistedEntry = {
  queryKey: QueryKey
  data: unknown
  updatedAt: number
}

type PersistedPayload = {
  version: 1
  entries: PersistedEntry[]
}

const hydratedClients = new WeakSet<QueryClient>()

export function isPersistablePublicQuery(queryKey: QueryKey): boolean {
  const root = queryKey[0]
  return typeof root === 'string' && isPublicQueryRoot(root) && PERSISTABLE_ROOTS.has(root)
}

export function hydratePublicQueryCache(
  queryClient: QueryClient,
  storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined'
    ? window.localStorage
    : null,
  now = Date.now(),
): number {
  if (!storage || hydratedClients.has(queryClient)) return 0
  hydratedClients.add(queryClient)

  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return 0
    const parsed = JSON.parse(raw) as Partial<PersistedPayload>
    if (parsed.version !== 1 || !Array.isArray(parsed.entries)) return 0

    let restored = 0
    for (const entry of parsed.entries) {
      if (
        !entry ||
        !Array.isArray(entry.queryKey) ||
        typeof entry.updatedAt !== 'number' ||
        now - entry.updatedAt > MAX_AGE_MS ||
        !isPersistablePublicQuery(entry.queryKey)
      ) {
        continue
      }
      if (queryClient.getQueryData(entry.queryKey) === undefined && entry.data !== undefined) {
        queryClient.setQueryData(entry.queryKey, entry.data, { updatedAt: entry.updatedAt })
        restored += 1
      }
    }
    return restored
  } catch {
    return 0
  }
}

export function savePublicQueryCache(
  queryClient: QueryClient,
  storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined'
    ? window.localStorage
    : null,
  now = Date.now(),
): void {
  if (!storage) return
  try {
    const entries: PersistedEntry[] = []
    for (const query of queryClient.getQueryCache().getAll()) {
      if (
        query.state.status === 'success' &&
        query.state.data !== undefined &&
        now - query.state.dataUpdatedAt <= MAX_AGE_MS &&
        isPersistablePublicQuery(query.queryKey)
      ) {
        entries.push({
          queryKey: query.queryKey,
          data: query.state.data,
          updatedAt: query.state.dataUpdatedAt,
        })
      }
    }
    const payload: PersistedPayload = { version: 1, entries }
    storage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore quota / private-browsing storage errors.
  }
}

/**
 * Hydrates cached public salon data synchronously on first render and keeps
 * `localStorage` updated in the background for instant repeat visits on slow networks.
 */
export function usePublicQueryPersistence(): void {
  const queryClient = useQueryClient()

  // Hydrate synchronously before child queries subscribe so cached data renders on frame 1.
  hydratePublicQueryCache(queryClient)

  useEffect(() => {
    let timer: number | undefined
    const scheduleSave = (): void => {
      if (timer !== undefined) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        savePublicQueryCache(queryClient)
      }, WRITE_DEBOUNCE_MS)
    }

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && isPersistablePublicQuery(event.query.queryKey)) {
        scheduleSave()
      }
    })

    return () => {
      unsubscribe()
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [queryClient])
}
