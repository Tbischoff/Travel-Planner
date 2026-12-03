import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readStopTravelModes, writeStopTravelMode } from './stopTravelModes'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('./client', () => ({ supabase: mocks }))
beforeEach(() => vi.resetAllMocks())

function writeQuery(error: { message: string } | null = null) {
  const q = { update: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn() }
  q.update.mockReturnValue(q)
  q.eq.mockReturnValue(q)
  q.select.mockReturnValue(q)
  q.single.mockResolvedValue({ data: error ? null : { id: 'relation-uuid' }, error })
  mocks.from.mockReturnValue(q)
  return q
}

describe('P03-M: actual Supabase query construction', () => {
  it.each(['auto', 'walk', 'transit', 'car'] as const)('writes %s using the trip and shared place ID', async mode => {
    const q = writeQuery()
    await writeStopTravelMode('trip-a', 'place:place-uuid', mode)
    expect(mocks.from).toHaveBeenCalledWith('trip_places')
    expect(q.update).toHaveBeenCalledWith({ travel_mode: mode })
    expect(q.eq.mock.calls).toEqual([['trip_id', 'trip-a'], ['place_id', 'place-uuid']])
    expect(q.select).toHaveBeenCalledWith('id')
    expect(q.single).toHaveBeenCalledTimes(1)
  })
  it('writes activities using their primary key, scoped to the trip', async () => {
    const q = writeQuery()
    await writeStopTravelMode('trip-b', 'activity:activity-uuid', 'car')
    expect(mocks.from).toHaveBeenCalledWith('trip_activities')
    expect(q.eq.mock.calls).toEqual([['trip_id', 'trip-b'], ['id', 'activity-uuid']])
  })
  it('rejects a failed single-row write instead of silently reporting success', async () => {
    writeQuery({ message: 'Cannot coerce the result to a single JSON object' })
    await expect(writeStopTravelMode('trip-a', 'place:missing', 'walk')).rejects.toThrow('Cannot coerce')
  })
  it('rejects an invalid stop without issuing a request', async () => {
    await expect(writeStopTravelMode('trip-a', 'invalid', 'walk')).rejects.toThrow('Ungültiger Stopp')
    expect(mocks.from).not.toHaveBeenCalled()
  })
  it('reads both tables with the correct identifiers and trip filter', async () => {
    const places = { select: vi.fn(), eq: vi.fn().mockResolvedValue({ data: [{ place_id: 'p', travel_mode: 'walk' }], error: null }) }
    const activities = { select: vi.fn(), eq: vi.fn().mockResolvedValue({ data: [{ id: 'a', travel_mode: null }], error: null }) }
    places.select.mockReturnValue(places)
    activities.select.mockReturnValue(activities)
    mocks.from.mockImplementation(table => table === 'trip_places' ? places : activities)
    expect(await readStopTravelModes('trip-a')).toEqual({ 'place:p': 'walk', 'activity:a': 'auto' })
    expect(places.select).toHaveBeenCalledWith('place_id,travel_mode')
    expect(activities.select).toHaveBeenCalledWith('id,travel_mode')
    expect(places.eq).toHaveBeenCalledWith('trip_id', 'trip-a')
    expect(activities.eq).toHaveBeenCalledWith('trip_id', 'trip-a')
  })
  it('does not replace the cache when either query fails', async () => {
    const q = { select: vi.fn(), eq: vi.fn().mockResolvedValueOnce({ data: [], error: null }).mockResolvedValueOnce({ data: null, error: { message: 'network' } }) }
    q.select.mockReturnValue(q)
    mocks.from.mockReturnValue(q)
    expect(await readStopTravelModes('trip-a')).toBeNull()
  })
})
