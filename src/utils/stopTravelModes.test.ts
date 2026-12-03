import { describe, expect, it } from 'vitest'
import { remoteStopModes, stopModeTarget } from './stopTravelModes'

describe('stop travel mode persistence identifiers', () => {
  it('updates a place by the shared place ID rather than the relation ID', () => {
    const relation = { id: 'relation-uuid', place_id: 'place-uuid', travel_mode: 'car' }
    expect(stopModeTarget('place:' + relation.place_id)).toEqual({ table: 'trip_places', column: 'place_id', id: 'place-uuid' })
    expect(remoteStopModes([relation], [])).toEqual({ 'place:place-uuid': 'car' })
  })
  it('keeps activity primary keys separate from place keys', () => {
    expect(stopModeTarget('activity:shared-id')).toEqual({ table: 'trip_activities', column: 'id', id: 'shared-id' })
    expect(remoteStopModes([{ place_id: 'shared-id', travel_mode: 'walk' }], [{ id: 'shared-id', travel_mode: 'transit' }])).toEqual({ 'place:shared-id': 'walk', 'activity:shared-id': 'transit' })
  })
  it('honors automatic and null modes and removes obsolete cache keys', () => {
    expect(remoteStopModes([{ place_id: 'p', travel_mode: null }], [{ id: 'a', travel_mode: 'auto' }])).toEqual({ 'place:p': 'auto', 'activity:a': 'auto' })
    expect(remoteStopModes([], [])).toEqual({})
  })
  it('rejects invalid stop identifiers', () => {
    for (const id of ['place:', 'activity:', 'unknown:x', 'p', 'place:a:b']) expect(stopModeTarget(id)).toBeNull()
  })
})
