export type GpsFix = { position: { lat: number; lng: number }; accuracy: number; timestamp: number }
export function gpsFix(fix: GeolocationPosition): GpsFix | null {
  const { latitude, longitude, accuracy } = fix.coords
  if (![latitude, longitude, accuracy, fix.timestamp].every(Number.isFinite) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0 || fix.timestamp <= 0) return null
  return { position: { lat: latitude, lng: longitude }, accuracy, timestamp: fix.timestamp }
}
export function gpsAgeSeconds(timestamp: number | null, now: number): number | null {
  return timestamp === null ? null : Math.max(0, Math.floor((now - timestamp) / 1000))
}
export function gpsFixFresh(timestamp: number | null, now: number): boolean {
  return timestamp !== null && timestamp <= now + 5000 && now - timestamp <= 15000
}
export function describeGps(status: { suspended: boolean; tracking: boolean; error: string; accuracy: number | null; age: number | null }): string {
  const { suspended, tracking, error, accuracy, age } = status
  const detail = age === null ? '' : ' · ± ' + (accuracy ?? '?') + ' m · ' + (age < 60 ? 'vor ' + age + ' Sek.' : 'vor ' + Math.floor(age / 60) + ' Min.')
  if (suspended) return 'GPS pausiert' + detail
  if (error) return error + detail
  if (age === null) return tracking ? 'GPS: Standort wird ermittelt …' : 'GPS noch nicht aktiv'
  return (age > 30 ? 'Standort veraltet' : age > 15 ? 'GPS verzögert' : 'Standort aktiv') + detail
}
