// A parking location is an ordinary trip place with a distinct permanent map pin.
export function isSeparatePlaceMarker(category: string | null | undefined): boolean {
  return category === 'hotel' || category === 'parking'
}

export function parkingPosition(coords: Pick<GeolocationCoordinates, 'latitude' | 'longitude' | 'accuracy'>, timestamp: number, now: number): { lat: number; lng: number } | null {
  const { latitude, longitude, accuracy } = coords
  if (![latitude, longitude, accuracy, timestamp, now].every(Number.isFinite)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180
    || (latitude === 0 && longitude === 0) || accuracy < 0 || accuracy > 100
    || timestamp > now + 1000 || now - timestamp > 30000) return null
  return { lat: latitude, lng: longitude }
}

export function nextParkingOrder(stops: readonly { planned_order: number | null }[]): number {
  return Math.max(0, ...stops.map(stop => Number.isFinite(stop.planned_order) ? stop.planned_order! : 0)) + 1
}

export type ParkingSession = {
  startedAt: number
  limitMinutes: number | null
  cost: number | null
  currency: string
  remindMinutes: number | null
  endedAt: number | null
}
type ParkingStorage = Pick<Storage, 'getItem' | 'setItem'>
const storageKey = (user: string, trip: string) => 'travel-planner-parking-v1:' + JSON.stringify([user, trip])
export function validParkingSession(value: unknown): value is ParkingSession {
  if (!value || typeof value !== 'object') return false
  const p = value as ParkingSession
  return Number.isFinite(p.startedAt) && p.startedAt > 0
    && (p.limitMinutes === null || (Number.isInteger(p.limitMinutes) && p.limitMinutes > 0 && p.limitMinutes <= 10080))
    && (p.cost === null || (Number.isFinite(p.cost) && p.cost >= 0 && p.cost <= 100000))
    && typeof p.currency === 'string' && /^[A-Z]{3}$/.test(p.currency)
    && (p.remindMinutes === null || (p.limitMinutes !== null && Number.isInteger(p.remindMinutes) && p.remindMinutes >= 0 && p.remindMinutes <= p.limitMinutes))
    && (p.endedAt === null || (Number.isFinite(p.endedAt) && p.endedAt >= p.startedAt))
}
export function readParkingSessions(storage: ParkingStorage, user: string, trip: string): Record<string, ParkingSession> {
  if (!user || !trip) return {}
  try {
    const raw: unknown = JSON.parse(storage.getItem(storageKey(user, trip)) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return Object.fromEntries(Object.entries(raw).filter(([id, value]) => !!id && validParkingSession(value)))
  } catch { return {} }
}
export function writeParkingSessions(storage: ParkingStorage, user: string, trip: string, rows: Record<string, ParkingSession>): boolean {
  if (!user || !trip || !Object.values(rows).every(validParkingSession)) return false
  try { storage.setItem(storageKey(user, trip), JSON.stringify(rows)); return true } catch { return false }
}
export function parkingRemainingMinutes(session: ParkingSession, now: number): number | null {
  if (session.endedAt !== null || session.limitMinutes === null) return null
  return Math.ceil((session.startedAt + session.limitMinutes * 60000 - now) / 60000)
}
export function parkingReminder(session: ParkingSession, now: number): 'expired' | 'soon' | null {
  const remaining = parkingRemainingMinutes(session, now)
  if (remaining === null) return null
  if (now >= session.startedAt + session.limitMinutes! * 60000) return 'expired'
  if (session.remindMinutes !== null && remaining <= session.remindMinutes) return 'soon'
  return null
}
