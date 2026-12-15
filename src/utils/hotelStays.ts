const dayMs = 86_400_000

export interface StayPeriod {
  stay_from: string | null
  stay_until: string | null
}

function dateNumber(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const ms = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms / dayMs : null
}

export function stayError(from: string | null, until: string | null): string {
  const start = dateNumber(from), end = dateNumber(until)
  if (start === null || end === null) return 'Bitte ein gültiges Check-in- und Check-out-Datum angeben.'
  if (end < start) return 'Check-out darf nicht vor dem Check-in liegen.'
  return ''
}

export function stayNights(stay: StayPeriod): number | null {
  if (stayError(stay.stay_from, stay.stay_until)) return null
  return dateNumber(stay.stay_until)! - dateNumber(stay.stay_from)!
}

export function nightLabel(nights: number): string {
  return nights === 1 ? '1 Nacht' : nights + ' Nächte'
}

export function stayDate(value: string | null): string {
  return dateNumber(value) === null ? '–' : value!.split('-').reverse().join('.')
}

export function stayDayLabel(stay: StayPeriod, day: string): string {
  if (stayNights(stay) === null || !stay.stay_from || !stay.stay_until || day < stay.stay_from || day > stay.stay_until) return ''
  if (stay.stay_from === day && stay.stay_until === day) return 'Check-in und Check-out'
  if (stay.stay_from === day) return 'Check-in'
  if (stay.stay_until === day) return 'Check-out'
  return 'Aufenthalt'
}

export function sortStays<T extends StayPeriod & { name: string; id: string }>(stays: T[]): T[] {
  return [...stays].sort((a, b) => {
    const startA = stayNights(a) === null ? Infinity : dateNumber(a.stay_from)!
    const startB = stayNights(b) === null ? Infinity : dateNumber(b.stay_from)!
    return (startA !== startB ? startA - startB : 0) || a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id)
  })
}

export interface NightRange {
  from: string
  until: string
  nights: number
}

function isoDay(day: number): string {
  return new Date(day * dayMs).toISOString().slice(0, 10)
}

/** A stay covers nights in [check-in, check-out), never the check-out night. */
export function stayCoverage(start: string | null, end: string | null, stays: StayPeriod[]) {
  const first = dateNumber(start), last = dateNumber(end)
  if (first === null || last === null || last < first) return null
  const events = new Map<number, number>([[first, 0], [last, 0]])
  for (const stay of stays) {
    if (stayNights(stay) === null) continue
    const from = Math.max(first, dateNumber(stay.stay_from)!)
    const until = Math.min(last, dateNumber(stay.stay_until)!)
    if (until <= from) continue
    events.set(from, (events.get(from) || 0) + 1)
    events.set(until, (events.get(until) || 0) - 1)
  }
  const missing: NightRange[] = [], overlapping: NightRange[] = []
  let active = 0, previous = first, covered = 0
  for (const [day, change] of [...events].sort((a, b) => a[0] - b[0])) {
    if (day > previous) {
      const nights = day - previous
      if (active > 0) covered += nights
      const ranges = active === 0 ? missing : active > 1 ? overlapping : null
      if (ranges) {
        const lastRange = ranges[ranges.length - 1]
        if (lastRange?.until === isoDay(previous)) {
          lastRange.until = isoDay(day)
          lastRange.nights += nights
        } else ranges.push({ from: isoDay(previous), until: isoDay(day), nights })
      }
    }
    active += change
    previous = day
  }
  return { total: last - first, covered, missing, overlapping }
}

export function validStayClock(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)
}

export function stayTimeError(from: string | null, until: string | null, checkin?: string | null, checkout?: string | null): string {
  if ((checkin && !validStayClock(checkin)) || (checkout && !validStayClock(checkout))) return 'Bitte gültige Uhrzeiten eingeben.'
  if (from && from === until && checkin && checkout && checkin.slice(0,5) > checkout.slice(0,5)) return 'Bei einem Aufenthalt am selben Tag darf Check-out nicht vor dem Check-in liegen.'
  return ''
}

export function stayDayTimes(stay: StayPeriod & { stay_checkin_time?: string | null; stay_checkout_time?: string | null }, day: string): string {
  const hints: string[] = []
  if (stay.stay_from === day && validStayClock(stay.stay_checkin_time)) hints.push('Check-in ab ' + stay.stay_checkin_time.slice(0,5) + ' Uhr')
  if (stay.stay_until === day && validStayClock(stay.stay_checkout_time)) hints.push('Check-out bis ' + stay.stay_checkout_time.slice(0,5) + ' Uhr')
  if (stay.stay_from === day && !validStayClock(stay.stay_checkin_time)) hints.push('Check-in')
  if (stay.stay_until === day && !validStayClock(stay.stay_checkout_time)) hints.push('Check-out')
  return hints.join(' · ') || stayDayLabel(stay, day)
}
