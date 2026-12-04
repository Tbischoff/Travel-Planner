import { openingMinutesAvailable } from './openingStatus'

type Point = { lat: number; lng: number }
type FixedStop = { id: string; name: string; point: Point | null; start: number | null; end: number | null; mode: 'auto' | 'walk' | 'transit' | 'car' }
type Candidate = { id: string; name: string; point: Point | null; day: string | null; visited: boolean; category: string | null; timed: boolean; openingHours: string | null }
type Input = { now: number; origin: Point; day: string; safetyMinutes: number; stops: readonly FixedStop[]; places: readonly Candidate[]; formatClock: (time: number) => string }
type Option = { id: string; name: string; toMinutes: number; onwardMinutes: number; stayMinutes: number; leaveBy: string }
type Next = FixedStop & { start: number }
type Result = { next: Next; safetyMinutes: number } & (
  { kind: 'route-needed' } |
  { kind: 'leave'; freeMinutes: number; leaveBy: string } |
  { kind: 'options'; freeMinutes: number; leaveBy: string; options: Option[] }
)
const minute = 60000
function validPoint(point: Point | null): point is Point {
  return !!point && Number.isFinite(point.lat) && Number.isFinite(point.lng) && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 && !(point.lat === 0 && point.lng === 0)
}
function walkMinutes(from: Point | null, to: Point | null): number | null {
  if (!validPoint(from) || !validPoint(to)) return null
  const rad = Math.PI / 180
  const a = Math.sin((to.lat - from.lat) * rad / 2) ** 2 + Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin((to.lng - from.lng) * rad / 2) ** 2
  const meters = 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(a)))
  return meters <= 2000 ? Math.max(1, Math.ceil(meters * 1.3 / 65)) : null
}

export function freeTimeSuggestion(input: Input): Result | null {
  const { now, origin, day, stops, places, formatClock } = input
  if (!validPoint(origin) || !Number.isFinite(now)) return null
  // Do not suggest extra visits while a scheduled appointment is in progress.
  if (stops.some(stop => stop.start !== null && stop.start <= now && stop.end !== null && stop.end > now)) return null
  const next = stops.filter((stop): stop is Next => stop.start !== null && Number.isFinite(stop.start) && stop.start > now)
    .sort((a, b) => a.start - b.start)[0]
  if (!next) return null
  const safetyMinutes = Number.isFinite(input.safetyMinutes) ? Math.max(15, Math.ceil(input.safetyMinutes)) : 15
  const base = { next, safetyMinutes }
  const direct = walkMinutes(origin, next.point)
  if (direct === null || next.mode === 'car' || next.mode === 'transit') return { ...base, kind: 'route-needed' }
  const leaveAt = next.start - (direct + safetyMinutes) * minute
  const freeMinutes = Math.floor((leaveAt - now) / minute)
  const leaveBy = formatClock(leaveAt)
  if (freeMinutes < 35) return { ...base, kind: 'leave', freeMinutes, leaveBy }
  const options: Option[] = []
  for (const place of places) {
    if (place.visited || (place.category === 'hotel' || place.category === 'parking') || place.timed || (place.day && place.day !== day) || 'place:' + place.id === next.id) continue
    const toMinutes = walkMinutes(origin, place.point)
    const onwardMinutes = walkMinutes(place.point, next.point)
    if (toMinutes === null || onwardMinutes === null) continue
    // Round arrival up to the next whole minute to avoid overstating time.
    const arrival = Math.ceil((now + toMinutes * minute) / minute) * minute
    const latestDeparture = next.start - (onwardMinutes + safetyMinutes) * minute
    const opening = openingMinutesAvailable(place.openingHours, day, formatClock(arrival))
    if (opening === null || opening < 25) continue
    const stayMinutes = Math.min(opening, Math.floor((latestDeparture - arrival) / minute))
    if (stayMinutes < 25) continue
    options.push({ id: place.id, name: place.name, toMinutes, onwardMinutes, stayMinutes, leaveBy: formatClock(arrival + stayMinutes * minute) })
  }
  options.sort((a, b) => b.stayMinutes - a.stayMinutes || a.toMinutes - b.toMinutes || a.name.localeCompare(b.name, 'de'))
  return { ...base, kind: 'options', freeMinutes, leaveBy, options: options.slice(0, 3) }
}
