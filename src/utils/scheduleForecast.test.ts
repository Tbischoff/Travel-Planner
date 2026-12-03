import { describe, expect, it } from 'vitest'
import { calculateScheduleForecast } from './scheduleForecast'

const stop = (id: string, start_time: string | null, end_time: string | null) => ({ id, start_time, end_time })
const timestamp = (clock: string | null) => clock ? Date.parse('2027-01-04T' + clock + ':00Z') : null
const clock = (time: number) => new Date(time).toISOString().slice(11, 16)
const run = (stops: ReturnType<typeof stop>[], minutes: Record<string, number>) =>
  calculateScheduleForecast(stops, timestamp, id => minutes[id] === undefined ? undefined : minutes[id] * 60000, clock)

describe('P04: schedule forecast used by Today', () => {
  it('calculates an early arrival and waits until the planned start', () => {
    expect(run([stop('a','09:00','10:00'), stop('b','10:30','11:00'), stop('c','11:20','12:00')], { b: 10, c: 20 })).toEqual({
      b: { arrival: '10:10', deltaMinutes: -20 },
      c: { arrival: '11:20', deltaMinutes: 0 },
    })
  })
  it('propagates a late arrival with the full planned stay to the next appointment', () => {
    expect(run([stop('a','09:00','10:00'), stop('b','10:10','10:40'), stop('activity:c','11:00','12:00')], { b: 25, 'activity:c': 15 })).toEqual({
      b: { arrival: '10:25', deltaMinutes: 15 },
      'activity:c': { arrival: '11:10', deltaMinutes: 10 },
    })
  })
  it('does not fabricate arrival times when a leg is unavailable', () => {
    expect(run([stop('a','09:00','10:00'), stop('b','10:30','11:00')], {})).toEqual({})
  })
  it('supports zero duration and exact punctuality', () => {
    expect(run([stop('a','09:00','10:00'), stop('b','10:00','11:00')], { b: 0 })).toEqual({ b: { arrival: '10:00', deltaMinutes: 0 } })
  })
  it('does not extrapolate without a known prior departure', () => {
    expect(run([stop('a','09:00',null), stop('b','10:00','11:00')], { b: 20 })).toEqual({})
  })
  it('handles empty days and single stops', () => {
    expect(run([], {})).toEqual({})
    expect(run([stop('a','09:00','10:00')], {})).toEqual({})
  })
  it('recalculates the forecast when a stay changes', () => {
    const b = stop('b','10:30','11:00')
    expect(run([stop('a','09:00','10:00'), b], { b: 20 }).b.deltaMinutes).toBe(-10)
    expect(run([stop('a','09:00','10:30'), b], { b: 20 }).b.deltaMinutes).toBe(20)
  })
})
