export const MIN_MANUAL_DURATION_MINUTES = 5
export const MAX_MANUAL_DURATION_MINUTES = 600

export function parseDurationMinutes(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  return Number.isInteger(parsed) &&
    parsed >= MIN_MANUAL_DURATION_MINUTES &&
    parsed <= MAX_MANUAL_DURATION_MINUTES
    ? parsed
    : null
}

export function clampDurationMinutes(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return null
  return Math.min(
    MAX_MANUAL_DURATION_MINUTES,
    Math.max(MIN_MANUAL_DURATION_MINUTES, Math.round(parsed)),
  )
}
