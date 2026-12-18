import { describe, expect, it } from 'vitest'
import { connectionAutocompleteTypes, connectionOffsetHint, connectionZoneHint } from './connectionPlaces'
describe('connection place autocomplete and GMT suggestions',()=>{
  it('filters transport search by mode and allows free addresses for car',()=>{
    expect(connectionAutocompleteTypes('flight')).toContain('airport')
    expect(connectionAutocompleteTypes('train')).toContain('train_station')
    expect(connectionAutocompleteTypes('train')).not.toContain('airport')
    expect(connectionAutocompleteTypes('bus')).toContain('bus_stop')
    expect(connectionAutocompleteTypes('ferry')).toEqual(['ferry_terminal'])
    expect(connectionAutocompleteTypes('car')).toBeUndefined()
  })
  it('only suggests zones for a confirmed supported region',()=>{
    expect(connectionZoneHint('Heathrow, London, Vereinigtes Königreich',{lat:51.47,lng:-0.45})).toBe('Europe/London')
    expect(connectionZoneHint('Paddington, London, UK',{lat:51.52,lng:-0.18})).toBe('Europe/London')
    expect(connectionZoneHint('Frankfurt, Deutschland',{lat:50,lng:8.6})).toBe('Europe/Berlin')
    expect(connectionZoneHint('Teneriffa, Spanien',{lat:28,lng:-16})).toBeNull()
    expect(connectionZoneHint('London, Kanada',{lat:42.98,lng:-81.24})).toBeNull()
    expect(connectionZoneHint('London, UK',{lat:42.98,lng:-81.24})).toBeNull()
    expect(connectionZoneHint('London, UK',undefined)).toBeNull()
  })
  it('uses the specific local date and DST rather than the current clock',()=>{
    expect(connectionOffsetHint('Europe/London','2027-01-01','13:00')).toBe(0)
    expect(connectionOffsetHint('Europe/London','2027-07-01','13:00')).toBe(60)
    expect(connectionOffsetHint('Europe/Berlin','2027-07-01','13:00')).toBe(120)
    expect(connectionOffsetHint('Europe/London','2027-01-01','')).toBe(0)
    expect(connectionOffsetHint('Europe/London','2027-03-28','01:30')).toBeNull()
    expect(connectionOffsetHint('Europe/London','2027-10-31','01:30')).toBeNull()
    expect(connectionOffsetHint('Europe/London','2027-03-28','')).toBeNull()
    expect(connectionOffsetHint('Europe/London','2027-03-28','03:00')).toBe(60)
    expect(connectionOffsetHint(null,'2027-01-01','13:00')).toBeNull()
    expect(connectionOffsetHint('Europe/London','invalid','13:00')).toBeNull()
  })
})
