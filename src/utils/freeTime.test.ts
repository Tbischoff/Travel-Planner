import { describe, expect, it } from 'vitest'
import { freeTimeSuggestion } from './freeTime'

const day = '2027-01-04'
const time = (clock: string) => Date.parse(day + 'T' + clock + ':00Z')
const point = { lat: 51.5, lng: -0.12 }
const next = { id: 'activity:next', name: 'Termin', point, start: time('11:30'), end: time('12:00'), mode: 'auto' as const }
const candidate = { id: 'p', name: 'Museum', point, day: null, visited: false, category: 'museum', timed: false, openingHours: 'Täglich 09:00-18:00' }
const base = { now: time('10:00'), origin: point, day, safetyMinutes: 15, stops: [next], places: [candidate], formatClock: (value: number) => new Date(value).toISOString().slice(11, 16) }

describe('P04-F: free time before the next appointment', () => {
  it('reserves both walking legs and safety margin', () => {
    const result = freeTimeSuggestion(base)
    expect(result).toMatchObject({ kind: 'options', freeMinutes: 74, leaveBy: '11:14', options: [{ id: 'p', toMinutes: 1, onwardMinutes: 1, stayMinutes: 73, leaveBy: '11:14' }] })
  })
  it('selects the earliest future appointment rather than agenda order', () => {
    const result = freeTimeSuggestion({ ...base, stops: [next, { ...next, id: 'early', start: time('11:00') }] })
    expect(result?.next.id).toBe('early')
  })
  it('excludes visited, timed, hotel and other-day stops', () => {
    const result = freeTimeSuggestion({ ...base, places: [
      { ...candidate, id: 'visited', visited: true }, { ...candidate, id: 'timed', timed: true },
      { ...candidate, id: 'hotel', category: 'hotel' }, { ...candidate, id: 'other', day: '2027-01-05' }, candidate,
    ] })
    expect(result).toMatchObject({ kind: 'options', options: [{ id: 'p' }] })
  })
  it('excludes closed and unknown hours and limits stay at closing time', () => {
    const result = freeTimeSuggestion({ ...base, places: [
      { ...candidate, id: 'closed', openingHours: 'Täglich 12:00-18:00' },
      { ...candidate, id: 'unknown', openingHours: '' },
      { ...candidate, id: 'soon', openingHours: 'Täglich 09:00-10:15' },
      { ...candidate, openingHours: 'Täglich 09:00-10:40' },
    ] })
    expect(result).toMatchObject({ kind: 'options', options: [{ id: 'p', stayMinutes: 39, leaveBy: '10:40' }] })
  })
  it('requires sufficient time before offering a detour', () => {
    expect(freeTimeSuggestion({ ...base, now: time('11:00') })).toMatchObject({ kind: 'leave', freeMinutes: 14 })
    expect(freeTimeSuggestion({ ...base, now: time('11:20') })).toMatchObject({ kind: 'leave', freeMinutes: -6 })
  })
  it('honors larger safety margins', () => {
    expect(freeTimeSuggestion({ ...base, safetyMinutes: 30 })).toMatchObject({ kind: 'options', safetyMinutes: 30, freeMinutes: 59 })
  })
  it('does not underestimate an explicitly motorized or long leg', () => {
    for (const mode of ['transit', 'car'] as const) expect(freeTimeSuggestion({ ...base, stops: [{ ...next, mode }] })?.kind).toBe('route-needed')
    expect(freeTimeSuggestion({ ...base, stops: [{ ...next, point: { lat: 51.6, lng: -0.12 } }] })?.kind).toBe('route-needed')
    expect(freeTimeSuggestion({ ...base, stops: [{ ...next, point: null }] })?.kind).toBe('route-needed')
  })
  it('does not suggest visits during another appointment or without a future appointment', () => {
    expect(freeTimeSuggestion({ ...base, stops: [{ ...next, start: time('09:00'), end: time('10:30') }, next] })).toBeNull()
    expect(freeTimeSuggestion({ ...base, stops: [] })).toBeNull()
  })
  it('does not offer an excessive detour or an invalid location', () => {
    expect(freeTimeSuggestion({ ...base, places: [{ ...candidate, point: { lat: 51.6, lng: -0.12 } }, { ...candidate, point: null }] })).toMatchObject({ kind: 'options', options: [] })
    expect(freeTimeSuggestion({ ...base, origin: { lat: 999, lng: 0 } })).toBeNull()
  })
  it('returns at most three suggestions', () => {
    const result = freeTimeSuggestion({ ...base, places: Array.from({ length: 5 }, (_, i) => ({ ...candidate, id: String(i) })) })
    expect(result?.kind === 'options' ? result.options.length : 0).toBe(3)
  })
})
