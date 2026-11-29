import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

import { queryKeyOf } from './queryKeys'
import {
  hydratePublicQueryCache,
  isPersistablePublicQuery,
  savePublicQueryCache,
} from './usePublicQueryPersistence'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
}

describe('usePublicQueryPersistence', () => {
  it('only persists static public salon queries and never private or dynamic queries', () => {
    expect(isPersistablePublicQuery(queryKeyOf('salon', 'pilot'))).toBe(true)
    expect(isPersistablePublicQuery(queryKeyOf('services', 'pilot', 'active'))).toBe(true)
    expect(isPersistablePublicQuery(queryKeyOf('openingHours', 'pilot'))).toBe(true)
    expect(isPersistablePublicQuery(queryKeyOf('homepageConfig', 'pilot'))).toBe(true)

    expect(isPersistablePublicQuery(queryKeyOf('availableSlots', 'svc1'))).toBe(false)
    expect(isPersistablePublicQuery(queryKeyOf('managedReservation', 'tok'))).toBe(false)
    expect(isPersistablePublicQuery(queryKeyOf('adminReservations', 'pilot'))).toBe(false)
    expect(isPersistablePublicQuery(queryKeyOf('customers', 'pilot'))).toBe(false)
  })

  it('round-trips public queries and ignores private or expired entries', () => {
    const storage = createMemoryStorage()
    const now = 1_700_000_000_000

    const writer = new QueryClient()
    writer.setQueryData(queryKeyOf('salon', 'pilot'), { name: 'KIMM' }, { updatedAt: now })
    writer.setQueryData(queryKeyOf('adminReservations', 'pilot'), [{ id: 'secret' }], {
      updatedAt: now,
    })
    savePublicQueryCache(writer, storage, now)

    const reader = new QueryClient()
    const restored = hydratePublicQueryCache(reader, storage, now + 60_000)
    expect(restored).toBe(1)
    expect(reader.getQueryData(queryKeyOf('salon', 'pilot'))).toEqual({ name: 'KIMM' })
    expect(reader.getQueryData(queryKeyOf('adminReservations', 'pilot'))).toBeUndefined()

    const expiredReader = new QueryClient()
    const expiredRestored = hydratePublicQueryCache(
      expiredReader,
      storage,
      now + 25 * 60 * 60 * 1000,
    )
    expect(expiredRestored).toBe(0)
  })
})
