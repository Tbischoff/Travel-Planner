import { describe, expect, it } from 'vitest'
import { defaultTodayTripDay, localTripDate } from './todayTripDay'

describe('Today trip-day selection', () => {
  const dates = ['2027-01-03', '2027-01-01', '2027-01-02']

  it('selects the current local day even when it is not the first', () => {
    expect(defaultTodayTripDay(dates, '2027-01-02')).toBe('2027-01-02')
    expect(dates[0]).toBe('2027-01-03')
  })
  it('uses the first trip day before departure', () => {
    expect(defaultTodayTripDay(dates, '2026-12-31')).toBe('2027-01-01')
  })
  it('uses the last trip day after return', () => {
    expect(defaultTodayTripDay(dates, '2027-01-04')).toBe('2027-01-03')
  })
  it('uses the next available day in a gap and handles no trip days', () => {
    expect(defaultTodayTripDay(['2027-01-01', '2027-01-03'], '2027-01-02')).toBe('2027-01-03')
    expect(defaultTodayTripDay([], '2027-01-02')).toBe('unplanned')
  })
  it('uses the destination calendar date rather than UTC or the device date', () => {
    const instant = new Date('2026-07-01T23:15:00Z')
    expect(localTripDate(instant, 'Europe/London')).toBe('2026-07-02')
    expect(localTripDate(instant, 'America/New_York')).toBe('2026-07-01')
    expect(localTripDate(new Date('2027-01-01T23:30:00Z'), 'Europe/London')).toBe('2027-01-01')
    expect(localTripDate(new Date('2027-01-01T23:30:00Z'), 'Europe/Berlin')).toBe('2027-01-02')
  })
})
