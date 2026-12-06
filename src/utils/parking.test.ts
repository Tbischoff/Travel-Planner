import { describe, expect, it } from 'vitest'
import { isSeparatePlaceMarker, parkingPosition, nextParkingOrder, parkingRemainingMinutes, parkingReminder, validParkingSession, readParkingSessions, writeParkingSessions, type ParkingSession } from './parking'

describe('parking', () => {
  const fix = { latitude: 50.35, longitude: 7.59, accuracy: 10 }
  it('accepts a fresh accurate GPS fix', () => {
    expect(parkingPosition(fix, 100000, 101000)).toEqual({ lat: 50.35, lng: 7.59 })
  })
  it('rejects stale, inaccurate and invalid fixes', () => {
    expect(parkingPosition(fix, 100000, 140000)).toBeNull()
    expect(parkingPosition({ ...fix, accuracy: 101 }, 100000, 101000)).toBeNull()
    expect(parkingPosition({ ...fix, latitude: 91 }, 100000, 101000)).toBeNull()
    expect(parkingPosition({ ...fix, longitude: NaN }, 100000, 101000)).toBeNull()
  })
  it('appends after existing places and activities', () => {
    expect(nextParkingOrder([])).toBe(1)
    expect(nextParkingOrder([{ planned_order: 2 }, { planned_order: null }, { planned_order: 8 }])).toBe(9)
  })
  it('keeps only hotels and parking as separate pins', () => {
    expect(isSeparatePlaceMarker('parking')).toBe(true)
    expect(isSeparatePlaceMarker('hotel')).toBe(true)
    expect(isSeparatePlaceMarker('sight')).toBe(false)
    expect(isSeparatePlaceMarker(null)).toBe(false)
  })
})

describe('parking session', () => {
  const startedAt = 1000000
  const session: ParkingSession = { startedAt, limitMinutes: 60, cost: 4.5, currency: 'EUR', remindMinutes: 10, endedAt: null }
  it('calculates remaining time and reminder from absolute time', () => {
    expect(parkingRemainingMinutes(session, startedAt + 30 * 60000)).toBe(30)
    expect(parkingReminder(session, startedAt + 49 * 60000)).toBeNull()
    expect(parkingReminder(session, startedAt + 50 * 60000)).toBe('soon')
    expect(parkingReminder(session, startedAt + 60 * 60000)).toBe('expired')
  })
  it('stops warnings after the parking session ends', () => {
    const ended = { ...session, endedAt: startedAt + 20 * 60000 }
    expect(parkingRemainingMinutes(ended, startedAt + 90 * 60000)).toBeNull()
    expect(parkingReminder(ended, startedAt + 90 * 60000)).toBeNull()
  })
  it('validates limits, costs, currency and reminder', () => {
    expect(validParkingSession(session)).toBe(true)
    expect(validParkingSession({ ...session, limitMinutes: 0 })).toBe(false)
    expect(validParkingSession({ ...session, cost: -1 })).toBe(false)
    expect(validParkingSession({ ...session, remindMinutes: 61 })).toBe(false)
    expect(validParkingSession({ ...session, limitMinutes: null })).toBe(false)
    expect(validParkingSession({ ...session, endedAt: startedAt - 1 })).toBe(false)
  })
  it('persists sessions across reads and isolates accounts and trips', () => {
    const rows = new Map<string, string>()
    const storage = { getItem: (key: string) => rows.get(key) || null, setItem: (key: string, value: string) => { rows.set(key, value) } }
    expect(writeParkingSessions(storage, 'u', 't', { p: session })).toBe(true)
    expect(readParkingSessions(storage, 'u', 't')).toEqual({ p: session })
    expect(readParkingSessions(storage, 'u', 'other')).toEqual({})
    expect(readParkingSessions(storage, 'other', 't')).toEqual({})
  })
  it('does not report a successful save when storage is blocked', () => {
    expect(writeParkingSessions({ getItem: () => null, setItem: () => { throw Error('blocked') } }, 'u', 't', { p: session })).toBe(false)
  })
})
