export type MapCoverage = { min_lat: number; max_lat: number; min_lon: number; max_lon: number; max_zoom: number }
export type OfflineMapJob = MapCoverage & {
  id: string; status: string; map_url: string | null; error_message?: string | null
  created_at: string; started_at?: string | null; completed_at?: string | null
}
function valid(value: unknown): value is MapCoverage {
  if (!value || typeof value !== 'object') return false
  const c = value as MapCoverage
  return [c.min_lat,c.max_lat,c.min_lon,c.max_lon,c.max_zoom].every(Number.isFinite)
    && c.min_lat >= -90 && c.max_lat <= 90 && c.min_lat < c.max_lat
    && c.min_lon >= -180 && c.max_lon <= 180 && c.min_lon < c.max_lon
    && Number.isInteger(c.max_zoom) && c.max_zoom >= 1 && c.max_zoom <= 18
}
// Postgres/JSON may round the last digits of double precision coordinates.
// 1e-12 degrees is well below one micrometre, never a meaningful map margin.
const COORDINATE_EPSILON = 1e-12
export function coversMap(existing: unknown, requested: MapCoverage): existing is MapCoverage {
  return valid(existing) && valid(requested)
    && existing.min_lat <= requested.min_lat + COORDINATE_EPSILON && existing.max_lat >= requested.max_lat - COORDINATE_EPSILON
    && existing.min_lon <= requested.min_lon + COORDINATE_EPSILON && existing.max_lon >= requested.max_lon - COORDINATE_EPSILON
    && existing.max_zoom >= requested.max_zoom
}
export function chooseMapJobs(rows: OfflineMapJob[], requested: MapCoverage, now: number) {
  const suitable = rows.filter(row => coversMap(row, requested))
  const ready = suitable.filter(row => row.status === 'ready' && Boolean(row.map_url))
    .sort((a,b) => (Date.parse(b.completed_at || b.created_at) || 0) - (Date.parse(a.completed_at || a.created_at) || 0))
  const active = suitable.find(row => {
    if (row.status !== 'queued' && row.status !== 'processing') return false
    const time = Date.parse(row.status === 'processing' ? row.started_at || row.created_at : row.created_at)
    // The generator has a 30-minute runtime limit. Keep a conservative
    // additional queue allowance; stale rows are not modified by the app.
    return Number.isFinite(time) && time <= now && now - time < 60 * 60 * 1000
  })
  return { ready, active }
}
