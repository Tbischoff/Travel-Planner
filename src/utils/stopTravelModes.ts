export type StopTravelMode = 'auto' | 'walk' | 'transit' | 'car'

type StopTarget = { table: 'trip_places'; column: 'place_id'; id: string } | { table: 'trip_activities'; column: 'id'; id: string }

// A place stop carries the shared places.id, not the trip_places primary key.
export function stopModeTarget(stopId: string): StopTarget | null {
  const match = /^(place|activity):([^:]+)$/.exec(stopId)
  if (!match) return null
  return match[1] === 'place'
    ? { table: 'trip_places', column: 'place_id', id: match[2]! }
    : { table: 'trip_activities', column: 'id', id: match[2]! }
}

function normalizeMode(mode: unknown): StopTravelMode {
  return mode === 'walk' || mode === 'transit' || mode === 'car' ? mode : 'auto'
}

// A successful complete read replaces the cache, including server-side resets
// and deletion of obsolete or incorrectly keyed entries.
export function remoteStopModes(
  places: readonly { place_id: string; travel_mode: unknown }[],
  activities: readonly { id: string; travel_mode: unknown }[],
): Record<string, StopTravelMode> {
  const result: Record<string, StopTravelMode> = {}
  for (const row of places) result['place:' + row.place_id] = normalizeMode(row.travel_mode)
  for (const row of activities) result['activity:' + row.id] = normalizeMode(row.travel_mode)
  return result
}
