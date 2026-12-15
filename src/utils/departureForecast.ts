import { connectionInstant, type ConnectionInput } from './tripConnections'
import { validStayClock } from './hotelStays'

export const defaultDepartureBuffer: Record<ConnectionInput['mode'], number> = { flight: 120, train: 20, bus: 20, ferry: 60, car: 0, other: 30 }

export function forecastMinutes(value: unknown, max: number): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) return null
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null
}

export function departureForecast(row: Pick<ConnectionInput,'departure_date'|'departure_time'|'departure_offset'>, buffer: number, reserve: number, travel: number | null, scheduledArrival?: number | null) {
  const departure = connectionInstant(row.departure_date,row.departure_time,row.departure_offset)
  if (!Number.isFinite(departure) || forecastMinutes(buffer,720) === null || forecastMinutes(reserve,360) === null) return null
  const readyBy = departure - buffer * 60000
  const routeTarget = readyBy - reserve * 60000
  if (travel === null || forecastMinutes(travel,1440) === null) return { departure, readyBy, routeTarget, leaveBy: null }
  // With scheduled transit, an earlier observed last transit arrival is a conservative
  // bound (the final walk may follow it). Never assume a later scheduled connection.
  const effectiveArrival = typeof scheduledArrival === 'number' && Number.isFinite(scheduledArrival) ? Math.min(routeTarget,scheduledArrival) : routeTarget
  return { departure, readyBy, routeTarget, leaveBy: Math.floor((effectiveArrival - travel * 60000) / 60000) * 60000 }
}

export function forecastTime(epoch: number, offset: number): string {
  const local = new Date(epoch + offset * 60000).toISOString()
  return local.slice(0,10).split('-').reverse().join('.') + ', ' + local.slice(11,16) + ' Uhr'
}

/** Convert a hotel/agenda wall clock using a known IANA zone; do not guess missing zones or skipped times. */
export function localStayInstant(day: string, clock: string | null | undefined, zone?: string): number | null {
  if (!zone || !validStayClock(clock)) return null
  const wall = connectionInstant(day,clock,0)
  if (!Number.isFinite(wall)) return null
  try {
    const fmt = new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    const observed = (epoch: number) => {
      const p = Object.fromEntries(fmt.formatToParts(new Date(epoch)).map(part=>[part.type,part.value]))
      return Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute))
    }
    let estimate = wall
    for (let i=0;i<4;i++) estimate += wall-observed(estimate)
    // An ambiguous clock during the autumn change uses the earlier instant.
    const candidates = [-120,-60,-30,0,30,60,120].map(delta=>estimate+delta*60000).filter(epoch=>observed(epoch)===wall)
    return candidates.length ? Math.min(...candidates) : null
  } catch { return null }
}
