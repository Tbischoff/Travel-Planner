import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as tripService from '../services/supabase/trips'
import type { Trip, TripInput } from '../services/supabase/trips'
import { withSessionRecovery } from '../services/supabase/auth'
import { clearCachedBookingFiles, pruneCachedBookingFiles } from '../utils/bookingOffline'

const LAST_TRIP_KEY = 'travelPlannerLastTripId'

export const useTripStore = defineStore('trip', () => {
  const trips = ref<Trip[]>([])
  const currentTrip = ref<Trip | null>(null)
  const loading = ref(false)
  const currentRole = computed(() => currentTrip.value?.current_user_role ?? null)
  const canEditContent = computed(() => currentRole.value === 'owner' || currentRole.value === 'editor')
  const isOwner = computed(() => currentRole.value === 'owner')

  async function load(userId: string): Promise<void> {
    loading.value = true
    try {
      trips.value = await withSessionRecovery(() => tripService.listTrips(userId))
      try { await pruneCachedBookingFiles(userId, trips.value.filter(trip=>trip.current_user_role).map(trip=>trip.id)) } catch (cause) { console.warn('Lokale Dokumentkopien konnten nicht abgeglichen werden.', cause) }
    } finally {
      loading.value = false
    }
  }
  async function create(input: TripInput, userId: string): Promise<void> { await tripService.createTrip(input); await load(userId) }
  async function update(id: string, input: TripInput, userId: string): Promise<void> { await tripService.updateTrip(id, input); await load(userId) }
  async function remove(id: string, userId: string): Promise<void> {
    await tripService.deleteTrip(id)
    try { await clearCachedBookingFiles(userId,id) } catch (cause) { console.warn('Lokale Dokumentkopien konnten nicht entfernt werden.', cause) }
    if (localStorage.getItem(LAST_TRIP_KEY) === id) localStorage.removeItem(LAST_TRIP_KEY)
    await load(userId)
  }
  async function leave(id: string, userId: string): Promise<void> {
    await tripService.leaveTrip(id)
    try { await clearCachedBookingFiles(userId,id) } catch (cause) { console.warn('Lokale Dokumentkopien konnten nicht entfernt werden.', cause) }
    if (localStorage.getItem(LAST_TRIP_KEY) === id) localStorage.removeItem(LAST_TRIP_KEY)
    await load(userId)
  }
  function select(trip: Trip): void { currentTrip.value = trip; localStorage.setItem(LAST_TRIP_KEY, trip.id) }
  function clear(): void { currentTrip.value = null }

  return { trips, currentTrip, currentRole, canEditContent, isOwner, loading, load, create, update, remove, leave, select, clear }
})
