import { describe, expect, it } from 'vitest'
import { buildOpeningPlanB } from './openingPlanB'

const day = '2027-01-02'
const stop = { id: 'museum', name: 'Museum', category: 'culture', point: { lat: 51.5, lng: -0.12 }, day, visited: false, start: '09:00', end: '10:00', hours: 'Täglich 10:00-18:00' }
const other = { id: 'alt', name: 'Galerie', category: 'culture', point: { lat: 51.501, lng: -0.12 }, day: null, visited: false, start: null, end: null, hours: 'Täglich 08:00-18:00' }
const base = { day, localToday: '2027-01-01', localClock: '10:00', safetyMinutes: 10, stops: [stop], agenda: [{ id: stop.id, start: stop.start, end: stop.end }, { id: 'activity:tour', start: '11:00', end: '12:00' }], places: [other] }

describe('opening-hours Plan B', () => {
  it('finds a full-duration slot outside the booked activity including reserve', () => {
    const [item] = buildOpeningPlanB(base)
    expect(item).toMatchObject({ reason: 'closed', closing: null, shortenEnd: null, newSlot: { start: '12:10', end: '13:10' }, alternatives: [{ id: 'alt', distanceMeters: 111 }] })
  })
  it('shortens a visit only when at least twenty minutes are left', () => {
    const revised = { ...stop, start: '11:00', end: '13:00', hours: 'Täglich 09:00-12:00' }
    expect(buildOpeningPlanB({ ...base, stops: [revised] })[0]).toMatchObject({ reason: 'closes', closing: '12:00', shortenEnd: '12:00' })
    expect(buildOpeningPlanB({ ...base, stops: [{ ...revised, start: '11:50' }] })[0].shortenEnd).toBeNull()
  })
  it('does not propose unknown, finished, visited or already compatible visits', () => {
    expect(buildOpeningPlanB({ ...base, stops: [{ ...stop, hours: 'unbekannt' }] })).toEqual([])
    expect(buildOpeningPlanB({ ...base, stops: [{ ...stop, visited: true }] })).toEqual([])
    expect(buildOpeningPlanB({ ...base, stops: [{ ...stop, category: 'hotel' }] })).toEqual([])
    expect(buildOpeningPlanB({ ...base, localToday: '2027-01-03' })).toEqual([])
    expect(buildOpeningPlanB({ ...base, localToday: day, localClock: '10:00' })).toEqual([])
    expect(buildOpeningPlanB({ ...base, stops: [{ ...stop, hours: 'Täglich 09:00-10:00' }] })).toEqual([])
  })
  it('requires complete known appointments before suggesting a free time', () => {
    expect(buildOpeningPlanB({ ...base, agenda: [{ id: 'activity:tour', start: '11:00', end: null }] })[0].newSlot).toBeNull()
  })
  it('only considers same-category, nearby, unvisited, unplanned places with enough opening time', () => {
    const item = buildOpeningPlanB({ ...base, places: [
      other, { ...other, id: 'wrong', category: 'cafe' }, { ...other, id: 'visited', visited: true },
      { ...other, id: 'planned', day }, { ...other, id: 'far', point: { lat: 52, lng: -0.12 } },
      { ...other, id: 'closed', hours: 'Täglich 10:00-18:00' }, { ...other, id: 'early', hours: 'Täglich 08:00-09:30' },
      { ...other, id: 'unknown', hours: null },
    ] })[0]
    expect(item.alternatives.map(candidate => candidate.id)).toEqual(['alt'])
  })
  it('uses the remaining visit duration when it is already today', () => {
    const item = buildOpeningPlanB({ ...base, localToday: day, localClock: '09:40' })[0]
    expect(item).toMatchObject({ duration: 20, start: '09:40', reason: 'closed' })
  })
})
