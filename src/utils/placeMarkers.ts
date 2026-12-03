import { validCoordinates } from './offlineRoutes'

export type MarkerPosition = { lat: number; lng: number }
type PlaceCoordinates = { id: string; latitude: unknown; longitude: unknown }
export function placeMarkerPosition(place: PlaceCoordinates): MarkerPosition | null {
  return validCoordinates(place.latitude, place.longitude)
    ? { lat: Number(place.latitude), lng: Number(place.longitude) }
    : null
}

// Reconcile the complete inventory, not just the currently visible filter.
export function markerChanges(current: ReadonlyMap<string, MarkerPosition>, places: readonly PlaceCoordinates[]) {
  const next = new Map<string, MarkerPosition>()
  for (const place of places) {
    const position = placeMarkerPosition(place)
    if (position) next.set(place.id, position)
  }
  const remove: string[] = []
  const add: { id: string; position: MarkerPosition }[] = []
  for (const [id, old] of current) {
    const position = next.get(id)
    if (!position || old.lat !== position.lat || old.lng !== position.lng) remove.push(id)
  }
  for (const [id, position] of next) {
    const old = current.get(id)
    if (!old || old.lat !== position.lat || old.lng !== position.lng) add.push({ id, position })
  }
  return { remove, add }
}
