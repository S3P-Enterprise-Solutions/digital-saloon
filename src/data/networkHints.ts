type NetworkInformationLike = {
  saveData?: boolean
  effectiveType?: string
}

/**
 * Returns true when the browser reports Save-Data mode or a 2G / slow-2G connection.
 * Used to skip speculative prefetches and pause background image carousels.
 */
export function isConstrainedNetwork(): boolean {
  if (typeof navigator === 'undefined') return false
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection
  if (!connection) return false
  return (
    connection.saveData === true ||
    connection.effectiveType === '2g' ||
    connection.effectiveType === 'slow-2g'
  )
}
