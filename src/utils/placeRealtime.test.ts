import { describe, expect, it } from 'vitest'
import { isRelevantPlaceUpdate } from './placeRealtime'
describe('shared place realtime events', () => {
  const places = [{id:'a'},{id:'b'}]
  it('refreshes for current place metadata edits', () => {
    expect(isRelevantPlaceUpdate({id:'a',name:'New name'},places)).toBe(true)
    expect(isRelevantPlaceUpdate({id:'b',category:'food',note:'Changed'},places)).toBe(true)
  })
  it('ignores places not linked to the active trip', () => {
    expect(isRelevantPlaceUpdate({id:'other'},places)).toBe(false)
    expect(isRelevantPlaceUpdate({id:'a'},[])).toBe(false)
  })
  it('rejects invalid payloads', () => {
    for (const row of [null,undefined,{},'a',{id:1}]) expect(isRelevantPlaceUpdate(row,places)).toBe(false)
  })
})
