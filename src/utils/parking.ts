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
