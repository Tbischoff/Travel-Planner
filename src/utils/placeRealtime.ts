// Place details live in the shared places table, not trip_places.
export function isRelevantPlaceUpdate(row: unknown, currentPlaces: readonly {id: string}[]): boolean {
  if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string') return false
  return currentPlaces.some(place => place.id === row.id)
}
