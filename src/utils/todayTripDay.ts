// Calendar dates are ISO YYYY-MM-DD values in the destination's time zone.
export function localTripDate(now: Date, timeZone?: string): string {
  return now.toLocaleDateString('sv-SE', { timeZone })
}

// During a trip, choose the actual local date. Outside the trip, preview
// the first upcoming day or the last day if the trip has already ended.
export function defaultTodayTripDay(days: readonly string[], today: string): string {
  const ordered = [...days].sort()
  return ordered.find(day => day >= today) ?? ordered.at(-1) ?? 'unplanned'
}
