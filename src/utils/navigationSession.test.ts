import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readNavigationSession, writeNavigationSession, clearNavigationSession, resolveNavigationSession, type NavigationSession } from './navigationSession'

const row = (): NavigationSession => ({ version: 1, tripId: 'trip-a', day: '2027-01-04', targetId: 'place:p', mode: 'walking', state: 'active', headingUp: true, savedAt: Date.now() })
beforeEach(() => localStorage.clear())

describe('N01-S: persistent navigation session', () => {
  it.each(['active', 'paused'] as const)('restores a %s session including target, day and mode', state => {
    const saved = { ...row(), state, mode: 'transit' as const }
    expect(writeNavigationSession(localStorage, 'user-a', saved)).toBe(true)
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).toEqual(saved)
  })
  it('persists an explicit direct parking target and rejects mismatched IDs', () => {
    const saved = { ...row(), directPlaceId: 'p' }
    expect(writeNavigationSession(localStorage, 'user-a', saved)).toBe(true)
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).toEqual(saved)
    expect(writeNavigationSession(localStorage, 'user-a', { ...saved, directPlaceId: 'other' })).toBe(false)
  })
  it('isolates users and trips', () => {
    writeNavigationSession(localStorage, 'user-a', row())
    expect(readNavigationSession(localStorage, 'user-b', 'trip-a')).toBeNull()
    expect(readNavigationSession(localStorage, 'user-a', 'trip-b')).toBeNull()
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).not.toBeNull()
  })
  it('clears only a matching trip, or all sessions on logout', () => {
    writeNavigationSession(localStorage, 'user-a', row())
    clearNavigationSession(localStorage, 'user-a', 'trip-b')
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).not.toBeNull()
    clearNavigationSession(localStorage, 'user-a', 'trip-a')
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).toBeNull()
    writeNavigationSession(localStorage, 'user-a', row())
    clearNavigationSession(localStorage, 'user-a')
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).toBeNull()
  })
  it('rejects expired sessions and invalid versions', () => {
    const saved = row()
    writeNavigationSession(localStorage, 'user-a', saved)
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a', saved.savedAt + 86400001)).toBeNull()
    localStorage.setItem('travel-planner-v3-navigation:user-a', JSON.stringify({ ...saved, version: 2 }))
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).toBeNull()
  })
  it('handles malformed storage and invalid target identifiers', () => {
    localStorage.setItem('travel-planner-v3-navigation:user-a', '{broken')
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).toBeNull()
    expect(writeNavigationSession(localStorage, 'user-a', { ...row(), targetId: 'invalid' })).toBe(false)
  })
  it('does not save position or route data even when passed extra fields', () => {
    const saved = { ...row(), gps: { lat: 51.5, lng: -0.1 }, geometry: [1, 2], token: 'secret' }
    writeNavigationSession(localStorage, 'user-a', saved)
    const { version, tripId, day, targetId, mode, state, headingUp, savedAt } = saved
    expect(readNavigationSession(localStorage, 'user-a', 'trip-a')).toEqual({ version, tripId, day, targetId, mode, state, headingUp, savedAt })
  })
  it('validates targets by stable ID regardless of ordering', () => {
    const saved = row()
    const targets = [{ id: 'place:other', day: saved.day }, { id: saved.targetId, day: saved.day }]
    expect(resolveNavigationSession(saved, [saved.day], targets)).toBe(true)
    expect(resolveNavigationSession(saved, [saved.day], targets.reverse())).toBe(true)
    expect(resolveNavigationSession(saved, [saved.day], [{ id: saved.targetId, day: '2027-01-05' }])).toBe(false)
    expect(resolveNavigationSession(saved, [], targets)).toBe(false)
    expect(resolveNavigationSession(saved, [saved.day], [])).toBe(false)
  })
  it('handles unavailable storage without throwing', () => {
    const fail = vi.fn(() => { throw new Error('denied') })
    const storage = { getItem: fail, setItem: fail, removeItem: fail }
    expect(readNavigationSession(storage, 'user-a', 'trip-a')).toBeNull()
    expect(writeNavigationSession(storage, 'user-a', row())).toBe(false)
    expect(() => clearNavigationSession(storage, 'user-a')).not.toThrow()
  })
})
