export type AppMode = 'customer' | 'admin' | 'all'

export function parseAppMode(raw: unknown): AppMode | null {
  if (typeof raw !== 'string') return null
  const normalized = raw.trim().toLowerCase()
  if (normalized === 'customer' || normalized === 'admin' || normalized === 'all') {
    return normalized
  }
  return null
}

/**
 * Infers `'admin'` when served from an admin subdomain (`admin.example.com`) or a
 * Firebase Hosting admin site (`admin-<project>.web.app` / `admin-<project>.firebaseapp.com`).
 */
export function isAdminHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase()
  if (normalized.startsWith('admin.')) return true
  if (
    normalized.startsWith('admin-') &&
    (normalized.endsWith('.web.app') || normalized.endsWith('.firebaseapp.com'))
  ) {
    return true
  }
  return false
}

export function resolveAppMode(envValue: unknown, hostname: string | null): AppMode {
  const fromEnv = parseAppMode(envValue)
  if (fromEnv) return fromEnv
  if (hostname && isAdminHostname(hostname)) return 'admin'
  return 'all'
}
