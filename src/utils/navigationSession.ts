export type NavigationSession = {
  version: 1
  tripId: string
  day: string
  targetId: string
  directPlaceId?: string
  mode: 'walking' | 'transit' | 'auto' | 'driving'
  state: 'active' | 'paused'
  headingUp: boolean
  savedAt: number
}
type SessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const key = (userId: string) => 'travel-planner-v3-navigation:' + userId
const maxAge = 24 * 60 * 60 * 1000
function valid(value: unknown, now: number): value is NavigationSession {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<NavigationSession>
  return row.version === 1 && typeof row.tripId === 'string' && !!row.tripId &&
    typeof row.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.day) &&
    typeof row.targetId === 'string' && /^(place|activity):[^:]+$/.test(row.targetId) &&
    (row.directPlaceId === undefined || (typeof row.directPlaceId === 'string' && row.targetId === 'place:' + row.directPlaceId)) &&
    ['walking', 'transit', 'auto', 'driving'].includes(row.mode || '') &&
    (row.state === 'active' || row.state === 'paused') && typeof row.headingUp === 'boolean' &&
    typeof row.savedAt === 'number' && Number.isFinite(row.savedAt) && row.savedAt <= now + 60000 && now - row.savedAt <= maxAge
}
export function readNavigationSession(storage: SessionStorage, userId: string, tripId: string, now = Date.now()): NavigationSession | null {
  if (!userId || !tripId) return null
  try {
    const raw = storage.getItem(key(userId))
    if (!raw) return null
    const row: unknown = JSON.parse(raw)
    if (!valid(row, now)) { storage.removeItem(key(userId)); return null }
    return row.tripId === tripId ? row : null
  } catch { return null }
}
export function writeNavigationSession(storage: SessionStorage, userId: string, row: NavigationSession): boolean {
  if (!userId || !valid(row, Date.now())) return false
  try {
    // Whitelist fields: no position, route geometry, access tokens or live data.
    const { version, tripId, day, targetId, directPlaceId, mode, state, headingUp, savedAt } = row
    storage.setItem(key(userId), JSON.stringify({ version, tripId, day, targetId, directPlaceId, mode, state, headingUp, savedAt }))
    return true
  } catch { return false }
}
export function clearNavigationSession(storage: SessionStorage, userId: string, tripId?: string): void {
  if (!userId) return
  try {
    if (tripId && !readNavigationSession(storage, userId, tripId)) return
    storage.removeItem(key(userId))
  } catch { /* No navigation failure if local storage is unavailable. */ }
}
export function resolveNavigationSession(session: NavigationSession, days: readonly string[], targets: readonly { id: string; day: string }[]): boolean {
  return days.includes(session.day) && targets.some(target => target.day === session.day && target.id === session.targetId)
}
