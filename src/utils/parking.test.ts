import { describe, expect, it } from 'vitest'
import { isSeparatePlaceMarker, parkingPosition, nextParkingOrder } from './parking'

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
