import { describe, it, expect } from 'vitest'
import { describeGps, gpsAgeSeconds, gpsFix, gpsFixFresh } from './gpsLocation'

describe('foreground GPS status', () => {
  it('uses the device timestamp and rejects invalid geometry', () => {
    const fix = { timestamp: 1000, coords: {latitude:51.5,longitude:-.12,accuracy:9} } as GeolocationPosition
    expect(gpsFix(fix)).toEqual({position:{lat:51.5,lng:-.12},accuracy:9,timestamp:1000})
    expect(gpsFix({...fix,coords:{...fix.coords,latitude:NaN}})).toBeNull()
    expect(gpsFix({...fix,coords:{...fix.coords,accuracy:-1}})).toBeNull()
    expect(gpsFix({...fix,timestamp:NaN})).toBeNull()
  })
  it('distinguishes fresh and stale position timestamps', () => {
    expect(gpsAgeSeconds(null,1000)).toBeNull()
    expect(gpsAgeSeconds(1000,13000)).toBe(12)
    expect(gpsFixFresh(1000,16000)).toBe(true)
    expect(gpsFixFresh(1000,16001)).toBe(false)
    expect(gpsFixFresh(18000,1000)).toBe(false)
  })
  it('labels freshness, accuracy, errors and background explicitly', () => {
    const status = {suspended:false,tracking:true,error:'',accuracy:8,age:2}
    expect(describeGps(status)).toBe('Standort aktiv · ± 8 m · vor 2 Sek.')
    expect(describeGps({...status,age:20})).toContain('GPS verzögert')
    expect(describeGps({...status,age:31})).toContain('Standort veraltet')
    expect(describeGps({...status,suspended:true})).toContain('GPS pausiert')
    expect(describeGps({...status,error:'Keine Berechtigung'})).toContain('Keine Berechtigung')
    expect(describeGps({...status,age:null})).toContain('Standort wird ermittelt')
  })
})
