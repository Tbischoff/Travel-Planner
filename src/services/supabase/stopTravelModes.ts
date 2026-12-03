import { supabase } from './client'
import { remoteStopModes, stopModeTarget, type StopTravelMode } from '../../utils/stopTravelModes'

export async function readStopTravelModes(tripId: string): Promise<Record<string, StopTravelMode> | null> {
  const [places, activities] = await Promise.all([
    supabase.from('trip_places').select('place_id,travel_mode').eq('trip_id', tripId),
    supabase.from('trip_activities').select('id,travel_mode').eq('trip_id', tripId),
  ])
  if (places.error || activities.error) return null
  return remoteStopModes(places.data || [], activities.data || [])
}

export async function writeStopTravelMode(tripId: string, stopId: string, mode: StopTravelMode): Promise<void> {
  const target = stopModeTarget(stopId)
  if (!target) throw new Error('Ungültiger Stopp.')
  const { error } = await supabase.from(target.table).update({ travel_mode: mode })
    .eq('trip_id', tripId).eq(target.column, target.id).select('id').single()
  if (error) throw new Error(error.message)
}
