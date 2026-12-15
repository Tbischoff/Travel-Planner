import { supabase } from './client'

export interface TripPlace {
  id: string
  name: string
  address: string | null
  latitude: number | null
  longitude: number | null
  category: string | null
  note: string | null
  website: string | null
  phone: string | null
  opening_hours: string | null
  google_place_id: string | null
  is_local_tip: boolean | null
  favorite: boolean | null
  visited: boolean
  planned_day: string | null
  planned_order: number | null
  start_time: string | null
  end_time: string | null
  stay_from: string | null
  stay_until: string | null
  stay_checkin_time?: string | null
  stay_checkout_time?: string | null
}

export interface TripDay {
  id: string
  day_date: string
  start_place_id?: string | null
  end_place_id?: string | null
}

export async function listTripDays(tripId: string): Promise<TripDay[]> {
  const { data, error } = await supabase
    .from('trip_days')
    .select('id,day_date,start_place_id,end_place_id')
    .eq('trip_id', tripId)
    .order('day_date')
  if (error) throw error
  return data ?? []
}

export async function listTripPlaces(tripId: string): Promise<TripPlace[]> {
  const relationColumns = 'place_id,visited,trip_day_id,planned_order,planned_time,planned_end_time,stay_from,stay_until'
  let result = await supabase.from('trip_places').select(relationColumns + ',stay_checkin_time,stay_checkout_time').eq('trip_id', tripId)
  // Older database schemas remain readable until the additive migration is applied.
  if (result.error && ['42703', 'PGRST204'].includes(result.error.code)) result = await supabase.from('trip_places').select(relationColumns + '').eq('trip_id', tripId)
  if (result.error) throw result.error
  const relations = (result.data ?? []) as unknown as Array<{ place_id: string; visited: boolean; trip_day_id: string | null; planned_order: number | null; planned_time: string | null; planned_end_time: string | null; stay_from: string | null; stay_until: string | null; stay_checkin_time?: string | null; stay_checkout_time?: string | null }>

  const ids = [...new Set((relations ?? []).map((item) => item.place_id).filter(Boolean))]
  if (!ids.length) return []

  const { data: places, error: placesError } = await supabase
    .from('places')
    .select('id,name,address,latitude,longitude,category,note,website,phone,opening_hours,google_place_id,is_local_tip,favorite')
    .in('id', ids)
    .order('name')
  if (placesError) throw placesError

  const dayIds = [...new Set((relations ?? []).map((item) => item.trip_day_id).filter(Boolean))]
  const dayById = new Map<string, string>()
  if (dayIds.length) {
    const { data: days, error: daysError } = await supabase
      .from('trip_days')
      .select('id,day_date')
      .in('id', dayIds)
    if (daysError) throw daysError
    for (const day of days ?? []) dayById.set(day.id, day.day_date)
  }

  const relationByPlace = new Map((relations ?? []).map((item) => [item.place_id, item]))
  return (places ?? []).map((place) => ({
    ...place,
    visited: Boolean(relationByPlace.get(place.id)?.visited),
    planned_day: dayById.get(relationByPlace.get(place.id)?.trip_day_id ?? '') ?? null,
    planned_order: relationByPlace.get(place.id)?.planned_order ?? null,
    start_time: relationByPlace.get(place.id)?.planned_time?.slice(0, 5) ?? null,
    end_time: relationByPlace.get(place.id)?.planned_end_time?.slice(0, 5) ?? null,
    stay_from: relationByPlace.get(place.id)?.stay_from ?? null,
    stay_until: relationByPlace.get(place.id)?.stay_until ?? null,
    stay_checkin_time: relationByPlace.get(place.id)?.stay_checkin_time?.slice(0,5) ?? (relationByPlace.get(place.id)?.stay_checkin_time === null ? null : undefined),
    stay_checkout_time: relationByPlace.get(place.id)?.stay_checkout_time?.slice(0,5) ?? (relationByPlace.get(place.id)?.stay_checkout_time === null ? null : undefined),
  })) as TripPlace[]
}

export async function updateTripPlacePlanning(tripId: string, place: TripPlace, dayId: string | null, order: number | null, startTime: string | null, endTime: string | null, visited = place.visited): Promise<void> {
  const { error } = await supabase.from('trip_places').update({
    trip_day_id: dayId,
    planned_order: order,
    planned_time: startTime || null,
    planned_end_time: endTime || null,
    visited,
  }).eq('trip_id', tripId).eq('place_id', place.id)
  if (error) throw error
}

/** Update only the proposed end time; reject a stale or completed visit. */
export async function updateTripPlaceEndTime(tripId:string,placeId:string,dayId:string,start:string,previousEnd:string,end:string):Promise<void>{
  const {error}=await supabase.from('trip_places').update({planned_end_time:end}).eq('trip_id',tripId).eq('place_id',placeId).eq('trip_day_id',dayId).eq('planned_time',start).eq('planned_end_time',previousEnd).eq('visited',false).select('place_id').single()
  if(error)throw error
}

export async function updateTripPlaceStay(tripId: string, placeId: string, stayFrom: string | null, stayUntil: string | null, checkin?: string | null, checkout?: string | null): Promise<void> {
  const { error } = await supabase.from('trip_places').update({
    stay_from: stayFrom,
    stay_until: stayUntil,
    ...(checkin !== undefined ? { stay_checkin_time: checkin || null } : {}),
    ...(checkout !== undefined ? { stay_checkout_time: checkout || null } : {}),
    ...(stayFrom && stayUntil ? { trip_day_id: null, planned_order: null, planned_time: null, planned_end_time: null, visited: false } : {}),
  }).eq('trip_id', tripId).eq('place_id', placeId).select('place_id').single()
  if (error) throw error
}

export async function updatePlaceDetails(place: TripPlace, input: { name: string; address: string; category: string; note: string; isLocalTip: boolean; latitude?: number | null; longitude?: number | null }): Promise<void> {
  const { error } = await supabase.from('places').update({
    name: input.name, address: input.address || null, category: input.category,
    note: input.note || null, is_local_tip: input.isLocalTip,
    ...(input.latitude != null && input.longitude != null ? { latitude: input.latitude, longitude: input.longitude } : {}),
  }).eq('id', place.id)
  if (error) throw error
}

export async function deleteTripPlace(tripId: string, placeId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_place_from_trip', { p_trip_id: tripId, p_place_id: placeId })
  if (error) throw error
}


export interface NewTripPlaceInput {
  name: string
  address: string
  latitude: number
  longitude: number
  category: string
  note?: string | null
  googlePlaceId?: string | null
  website?: string | null
  phone?: string | null
  openingHours?: string | null
  isLocalTip?: boolean
  dayId?: string | null
  plannedOrder?: number | null
  stayFrom?: string | null
  stayUntil?: string | null
  stayCheckin?: string | null
  stayCheckout?: string | null
}

export async function addTripPlace(tripId: string, input: NewTripPlaceInput): Promise<string> {
  if (input.googlePlaceId) {
    const { data: status, error: statusError } = await supabase.rpc('get_google_place_status', {
      p_trip_id: tripId,
      p_google_place_id: input.googlePlaceId,
    })
    if (!statusError && status?.in_trip && status.place_id) return status.place_id
    if (!statusError && status?.exists && status.place_id) {
      const { error: linkError } = await supabase.from('trip_places').insert({
        trip_id: tripId,
        place_id: status.place_id,
        trip_day_id: input.dayId || null,
        planned_order: input.plannedOrder ?? null,
        stay_from: input.stayFrom || null,
        stay_until: input.stayUntil || null,
        ...(input.stayCheckin ? { stay_checkin_time: input.stayCheckin } : {}),
        ...(input.stayCheckout ? { stay_checkout_time: input.stayCheckout } : {}),
      })
      if (linkError) throw linkError
      return status.place_id
    }
  }

  const { data: place, error: placeError } = await supabase.from('places').insert({
    name: input.name,
    address: input.address,
    latitude: input.latitude,
    longitude: input.longitude,
    category: input.category,
    google_place_id: input.googlePlaceId || null,
    website: input.website || null,
    phone: input.phone || null,
    opening_hours: input.openingHours || null,
    note: input.note || null,
    is_local_tip: Boolean(input.isLocalTip),
    source: input.googlePlaceId ? 'googlePlaces' : 'manual',
  }).select('id').single()
  if (placeError) throw placeError

  const { error: relationError } = await supabase.from('trip_places').insert({
    trip_id: tripId,
    place_id: place.id,
    trip_day_id: input.dayId || null,
    planned_order: input.plannedOrder ?? null,
    stay_from: input.stayFrom || null,
    stay_until: input.stayUntil || null,
        ...(input.stayCheckin ? { stay_checkin_time: input.stayCheckin } : {}),
        ...(input.stayCheckout ? { stay_checkout_time: input.stayCheckout } : {}),
  })
  if (relationError) {
    await supabase.from('places').delete().eq('id', place.id)
    throw relationError
  }
  return place.id
}

export async function updateDayAnchor(tripId: string, dayId: string, role: 'start' | 'end', placeId: string | null): Promise<void> {
  const { error } = await supabase.from('trip_days').update(role === 'start' ? { start_place_id: placeId } : { end_place_id: placeId }).eq('trip_id', tripId).eq('id', dayId)
  if (error) throw error
}
