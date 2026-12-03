type ForecastStop = { id: string; start_time: string | null; end_time: string | null }

export function calculateScheduleForecast(
  stops: readonly ForecastStop[],
  timestamp: (clock: string | null) => number | null,
  durationMillis: (stopId: string) => number | undefined,
  formatArrival: (arrival: number) => string,
): Record<string, { arrival: string; deltaMinutes: number }> {
  const forecast: Record<string, { arrival: string; deltaMinutes: number }> = {}
  let previousDeparture: number | null = null
  for (let index = 0; index < stops.length; index++) {
    const stop = stops[index]
    if (!stop) { previousDeparture = null; continue }
    const plannedStart = timestamp(stop.start_time) ?? undefined
    const plannedEnd = timestamp(stop.end_time) ?? undefined
    if (previousDeparture !== null && plannedStart !== undefined && index > 0) {
      const duration = durationMillis(stop.id)
      if (duration !== undefined) {
        const arrival: number = previousDeparture + duration
        forecast[stop.id] = { arrival: formatArrival(arrival), deltaMinutes: Math.round((arrival - plannedStart) / 60000) }
        if (plannedEnd !== undefined && plannedEnd >= plannedStart) {
          previousDeparture = Math.max(arrival, plannedStart) + (plannedEnd - plannedStart)
          continue
        }
      }
    }
    previousDeparture = plannedEnd !== undefined && plannedStart !== undefined && plannedEnd >= plannedStart ? plannedEnd : null
  }
  return forecast
}
