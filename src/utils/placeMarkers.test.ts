import { describe, expect, it } from 'vitest'
import { markerChanges } from './placeMarkers'

const existing = new Map([['a', {lat: 43.8, lng: 11.2}]])
describe('place marker reconciliation', () => {
  it('creates a remotely added marker without replacing an unchanged marker', () => {
    expect(markerChanges(existing, [
      {id:'a', latitude:43.8, longitude:11.2},
      {id:'b', latitude:43.9, longitude:11.3},
    ])).toEqual({remove:[],add:[{id:'b',position:{lat:43.9,lng:11.3}}]})
  })
  it('removes a remotely deleted place', () => {
    expect(markerChanges(existing, [])).toEqual({remove:['a'],add:[]})
  })
  it('replaces markers with changed coordinates for clustering', () => {
    expect(markerChanges(existing,[{id:'a',latitude:44,longitude:12}]))
      .toEqual({remove:['a'],add:[{id:'a',position:{lat:44,lng:12}}]})
  })
  it('retains the marker when coordinate strings represent the same position', () => {
    expect(markerChanges(existing,[{id:'a',latitude:'43.8',longitude:'11.2'}])).toEqual({remove:[],add:[]})
  })
  it('does not render missing or invalid coordinates', () => {
    expect(markerChanges(existing,[{id:'a',latitude:null,longitude:11.2},{id:'b',latitude:91,longitude:0}]))
      .toEqual({remove:['a'],add:[]})
  })
})
