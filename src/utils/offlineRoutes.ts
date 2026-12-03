export type OfflineMode = 'walking' | 'auto' | 'transit'
export type LegMode = 'walking' | 'transit' | 'driving'
export const offlineModes = ['walking', 'auto', 'transit'] as const
export const offlineSchema = 2
export function offlineLegMode(mode: OfflineMode, override: string, hasPrecedingDayStop: boolean): OfflineMode | 'driving' {
  if (!hasPrecedingDayStop) return mode
  return override === 'car' ? 'driving' : override === 'walk' ? 'walking' : override === 'transit' ? 'transit' : mode
}
/** Do not reuse a calculated leg if it contradicts the selected transport. */
export function legModeMatches(requested: OfflineMode | 'driving', actual: LegMode): boolean {
  return requested === 'auto' ? actual === 'walking' || actual === 'transit' : requested === actual
}
export function savedLegIndex(keys: readonly string[], from: string, to: string): number {
  const index = keys.indexOf(from)
  return index >= 0 && keys[index + 1] === to ? index : -1
}
export function validCoordinates(lat: unknown, lng: unknown): boolean {
  return lat != null && lng != null && lat !== '' && lng !== '' &&
    Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) &&
    Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180
}
export function validOfflineRoute(row: unknown, signature: string, count: number, requireInstructions = false): boolean {
  if (!row || typeof row !== 'object' || count < 1) return false
  const r = row as { schema?:number; planSignature?:string; segments?:unknown[]; metrics?:unknown[] }
  if (r.schema !== offlineSchema || r.planSignature !== signature || !Array.isArray(r.segments) || !Array.isArray(r.metrics) || r.segments.length !== count || r.metrics.length !== count) return false
  return r.segments.every((item,i) => {
    if (!item || typeof item !== 'object') return false
    const s = item as {mode?:string; coordinates?:unknown[]; instructions?:unknown[]}
    const m = r.metrics![i] as {mode?:string;distanceMeters?:number;durationMillis?:number} | undefined
    return !!m && ['walking','transit','driving'].includes(s.mode || '') && m.mode === s.mode &&
      typeof m.distanceMeters === 'number' && Number.isFinite(m.distanceMeters) && m.distanceMeters >= 0 &&
      typeof m.durationMillis === 'number' && Number.isFinite(m.durationMillis) && m.durationMillis >= 0 &&
      Array.isArray(s.coordinates) && s.coordinates.length >= 2 &&
      s.coordinates.every(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number') && validCoordinates(p[1],p[0])) &&
      (!requireInstructions || Array.isArray(s.instructions))
  })
}
