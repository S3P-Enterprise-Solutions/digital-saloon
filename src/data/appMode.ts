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
 * Infers `'admin'` when served from an admin subdomain/host such as
 * `admin.example.com` or `admin-salon-1500.web.app`.
 */
export function isAdminHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase()
  return normalized.startsWith('admin.') || normalized.startsWith('admin-')
}

export function resolveAppMode(envValue: unknown, hostname: string | null): AppMode {
  const fromEnv = parseAppMode(envValue)
  if (fromEnv) return fromEnv
  if (hostname && isAdminHostname(hostname)) return 'admin'
  return 'all'
}
