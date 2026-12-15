import { describe, expect, it } from 'vitest'
import { nightLabel, sortStays, stayCoverage, stayDate, stayDayLabel, stayError, stayNights } from './hotelStays'

const period = (stay_from: string | null, stay_until: string | null) => ({ stay_from, stay_until })

describe('hotel stays', () => {
  it('counts calendar nights across daylight-saving changes and leap days', () => {
    expect(stayNights(period('2027-03-27', '2027-03-29'))).toBe(2)
    expect(stayNights(period('2028-02-28', '2028-03-01'))).toBe(2)
    expect(nightLabel(1)).toBe('1 Nacht')
    expect(stayDate('2028-02-29')).toBe('29.02.2028')
  })
  it('rejects missing, impossible and reverse dates, but allows day use', () => {
    expect(stayError(null, '2027-01-02')).toBeTruthy()
    expect(stayError('2027-02-29', '2027-03-01')).toBeTruthy()
    expect(stayError('2027-01-02', '2027-01-01')).toBeTruthy()
    expect(stayNights(period('2027-01-01', '2027-01-01'))).toBe(0)
    expect(stayNights(period(null, null))).toBeNull()
  })
  it('does not warn on a same-day hotel change', () => {
    const first = period('2027-01-01', '2027-01-03'), second = period('2027-01-03', '2027-01-05')
    expect(stayCoverage('2027-01-01', '2027-01-05', [first, second])).toEqual({ total: 4, covered: 4, missing: [], overlapping: [] })
    expect(stayDayLabel(first, '2027-01-03')).toBe('Check-out')
    expect(stayDayLabel(second, '2027-01-03')).toBe('Check-in')
    expect(stayDayLabel(first, '2027-01-02')).toBe('Aufenthalt')
    expect(stayDayLabel(second, '2027-01-02')).toBe('')
    expect(stayDayLabel(period('2027-01-03', '2027-01-03'), '2027-01-03')).toBe('Check-in und Check-out')
  })
  it('reports exact missing and overlapping nights and clips them to the trip', () => {
    const result = stayCoverage('2027-01-01', '2027-01-08', [
      period('2026-12-30', '2027-01-04'), period('2027-01-02', '2027-01-05'),
      period('2027-01-03', '2027-01-04'), period('2027-01-06', '2027-01-10'),
      period('2027-01-05', '2027-01-05'), period(null, null),
    ])
    expect(result).toEqual({ total: 7, covered: 6, missing: [{ from: '2027-01-05', until: '2027-01-06', nights: 1 }], overlapping: [{ from: '2027-01-02', until: '2027-01-04', nights: 2 }] })
  })
  it('handles one-day trips, invalid trip dates and an empty hotel list', () => {
    expect(stayCoverage('2027-01-01', '2027-01-01', [])).toEqual({ total: 0, covered: 0, missing: [], overlapping: [] })
    expect(stayCoverage('2027-01-02', '2027-01-01', [])).toBeNull()
    expect(stayCoverage('2027-01-01', '2027-01-03', [])?.missing).toEqual([{ from: '2027-01-01', until: '2027-01-03', nights: 2 }])
  })
  it('sorts chronologically with undated stays last without modifying source order', () => {
    const rows = [
      { id: 'b', name: 'B', ...period('2027-01-03', '2027-01-05') },
      { id: 'c', name: 'C', ...period(null, null) },
      { id: 'a', name: 'A', ...period('2027-01-01', '2027-01-02') },
    ]
    expect(sortStays(rows).map(row => row.id)).toEqual(['a', 'b', 'c'])
    expect(rows.map(row => row.id)).toEqual(['b', 'c', 'a'])
  })
})
