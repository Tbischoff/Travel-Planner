import { afterEach, describe, expect, it, vi } from 'vitest'
import { openingDetail, openingStatus } from './openingStatus'

const daily = 'Täglich 09:00-18:00'
const monday = '2027-01-04'
afterEach(() => vi.useRealTimers())

describe('P04: opening hours', () => {
  it.each([['08:59','closed'], ['09:00','open'], ['17:59','open'], ['18:00','closed']])('evaluates a planned time of %s as %s', (time, status) => {
    expect(openingStatus(daily, 'London', monday, time)).toBe(status)
  })
  it('indicates an imminent closing time', () => {
    expect(openingDetail(daily, 'London', monday, '17:45')).toEqual({ status: 'open', label: 'Schließt bald · 18:00', rank: 1 })
  })
  it('indicates a soon-opening venue', () => {
    expect(openingDetail(daily, 'London', monday, '08:30')).toEqual({ status: 'soon', label: 'Öffnet um 09:00', rank: 1 })
  })
  it('does not invent status for unknown or incomplete opening hours', () => {
    expect(openingStatus(null, 'London', monday, '10:00')).toBe('unknown')
    expect(openingStatus('Montag 09:00-18:00', 'London', monday, '10:00')).toBe('unknown')
    expect(openingDetail('Nur nach Vereinbarung', 'London', monday, '10:00').status).toBe('unknown')
  })
  it('uses the destination time zone for live opening hours', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-04T08:30:00Z'))
    expect(openingStatus(daily, 'London')).toBe('closed')
    expect(openingStatus(daily, 'Berlin')).toBe('open')
  })
  it('supports explicitly closed days', () => {
    const hours = 'Mo-Fr 09:00-18:00\nSa-So geschlossen'
    expect(openingStatus(hours, 'London', monday, '11:00')).toBe('open')
    expect(openingStatus(hours, 'London', '2027-01-09', '11:00')).toBe('closed')
  })
  it('handles opening intervals that extend beyond midnight', () => {
    const hours = 'Täglich 18:00-02:00'
    expect(openingStatus(hours, 'London', monday, '01:59')).toBe('open')
    expect(openingStatus(hours, 'London', monday, '02:00')).toBe('closed')
  })
})
