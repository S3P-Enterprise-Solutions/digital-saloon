import { resolveAppMode, type AppMode } from '../data/appMode'

export function getAppMode(): AppMode {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : null
  return resolveAppMode(import.meta.env.VITE_APP_MODE, hostname)
}
