<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { supabase } from '../services/supabase/client'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useTripStore } from '../stores/trip'
import type { Trip, TripInput, TripRole } from '../services/supabase/trips'
import { geocodeDestination } from '../services/google/maps'
import { addTripMember, listMemberCandidates, listTripMembers, removeTripMember, setTripMemberRole, type MemberCandidate, type TripMember } from '../services/supabase/members'

const auth = useAuthStore()
const trips = useTripStore()
const router = useRouter()
const message = ref('')
const loadFailed = ref(false)
const editorOpen = ref(false)
const editing = ref<Trip | null>(null)
const form = reactive<TripInput>({ name: '', destination: '', startDate: '', endDate: '' })
const membersOpen = ref(false)
const membersTrip = ref<Trip | null>(null)
const members = ref<TripMember[]>([])
const candidates = ref<MemberCandidate[]>([])
const selectedCandidate = ref('')
const selectedRole = ref<'editor' | 'viewer'>('editor')
const membersMessage = ref('')
const busy = ref(false)
const destinationMessage = ref('')
const saveMessage = ref('')
watch(() => [form.name, form.destination, form.startDate, form.endDate], () => { saveMessage.value = '' })

const SORT_KEY = 'travelPlannerTripSortModeV1'
const sortMode = ref<'date' | 'manual'>(localStorage.getItem(SORT_KEY) === 'manual' ? 'manual' : 'date')
const manualIds = ref<string[]>([])
const sortingBusy = ref(false)
const sortedTrips = computed(() => {
  const rows = [...trips.trips]
  if (sortMode.value === 'date') return rows.sort((a,b) => a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name,'de'))
  const positions = new Map(manualIds.value.map((id,index) => [id,index]))
  return rows.sort((a,b) => (positions.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (positions.get(b.id) ?? Number.MAX_SAFE_INTEGER) || a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name,'de'))
})
const tripFilter = ref<'active' | 'past' | 'all'>('active')
const today = computed(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })
function tripStatus(t: Trip): string { return t.end_date < today.value ? 'Vergangen' : t.start_date > today.value ? 'Bevorstehend' : 'Aktuell' }
const pastCount = computed(() => sortedTrips.value.filter(t => t.end_date < today.value).length)
const visibleTrips = computed(() => sortedTrips.value.filter(t => tripFilter.value === 'all' || (tripFilter.value === 'past' ? t.end_date < today.value : t.end_date >= today.value)))
function syncManualOrder() {
  manualIds.value = [...trips.trips].sort((a,b) => (a.sort_position ?? Number.MAX_SAFE_INTEGER) - (b.sort_position ?? Number.MAX_SAFE_INTEGER) || a.start_date.localeCompare(b.start_date)).map(t => t.id)
}
async function persistTripOrder() {
  if (!auth.user || sortingBusy.value) return
  sortingBusy.value = true
  try {
    const rows = manualIds.value.map((trip_id,index) => ({user_id:auth.user!.id,trip_id,sort_position:index,updated_at:new Date().toISOString()}))
    const {error} = await supabase.from('trip_user_preferences').upsert(rows,{onConflict:'user_id,trip_id'})
    if (error) throw error
    trips.trips.forEach(t => { t.sort_position = manualIds.value.indexOf(t.id) })
    message.value = 'Manuelle Reihenfolge gespeichert.'
  } catch(e) {
    message.value = 'Reihenfolge konnte nicht gespeichert werden: ' + errorMessage(e)
    syncManualOrder()
  } finally { sortingBusy.value = false }
}
async function setSortMode(mode: 'date' | 'manual') {
  if (mode === sortMode.value) return
  if (mode === 'manual') {
    syncManualOrder()
    if (trips.trips.some(t => t.sort_position === null)) {
      sortMode.value = 'manual'
      await persistTripOrder()
      if (message.value.startsWith('Reihenfolge konnte')) { sortMode.value = 'date'; return }
    }
  }
  sortMode.value = mode
  localStorage.setItem(SORT_KEY,mode)
}
type TripDrag = {pointerId:number;id:string;startY:number;ghost:HTMLElement;handle:HTMLElement}
let tripDrag: TripDrag | null = null
const draggingTripId = ref('')
function clearTripDrag() {
  if (tripDrag) {
    try { tripDrag.handle.releasePointerCapture(tripDrag.pointerId) } catch { /* Pointer capture may already be released or unavailable. */ }
    tripDrag.ghost.remove()
  }
  tripDrag = null
  draggingTripId.value = ''
  window.removeEventListener('pointermove', moveTripDrag)
  window.removeEventListener('pointerup', endTripDrag)
  window.removeEventListener('pointercancel', cancelTripDrag)
}
function startTripDrag(event: PointerEvent, id: string) {
  if (sortMode.value !== 'manual' || sortingBusy.value || (event.button !== 0 && event.pointerType === 'mouse')) return
  const handle = event.currentTarget as HTMLElement
  const card = handle.closest('.trip-card') as HTMLElement | null
  if (!card) return
  event.preventDefault()
  clearTripDrag()
  const rect = card.getBoundingClientRect()
  const trip = trips.trips.find(item => item.id === id)
  const ghost = document.createElement('div')
  ghost.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;left:'+rect.left+'px;top:'+rect.top+'px;width:'+rect.width+'px;box-sizing:border-box;padding:18px 20px;border-radius:18px;border:1px solid #dce5e9;background:#fff;box-shadow:0 16px 36px #163d352a;display:flex;flex-direction:column;gap:6px;font-family:Inter,system-ui,sans-serif;color:#193d37'
  const title = document.createElement('strong')
  title.textContent = trip?.name || 'Reise'
  title.style.cssText = 'font-size:18px;line-height:1.3;overflow-wrap:anywhere'
  const subtitle = document.createElement('span')
  subtitle.textContent = trip?.destination || ''
  subtitle.style.cssText = 'font-size:14px;color:#64748b'
  ghost.append(title,subtitle)
  document.body.appendChild(ghost)
  tripDrag = {pointerId:event.pointerId,id,startY:event.clientY,ghost,handle}
  draggingTripId.value = id
  try { handle.setPointerCapture(event.pointerId) } catch { /* Pointer capture may already be released or unavailable. */ }
  window.addEventListener('pointermove',moveTripDrag,{passive:false})
  window.addEventListener('pointerup',endTripDrag)
  window.addEventListener('pointercancel',cancelTripDrag)
}
function moveTripDrag(event: PointerEvent) {
  const drag = tripDrag
  if (!drag || drag.pointerId !== event.pointerId) return
  event.preventDefault()
  drag.ghost.style.transform = 'translateY('+(event.clientY-drag.startY)+'px)'
  const targets = [...document.querySelectorAll<HTMLElement>('.trip-card[data-trip-id]')].filter(el => el.dataset.tripId !== drag.id)
  const target = targets.find(el => { const r=el.getBoundingClientRect();return event.clientY >= r.top && event.clientY <= r.bottom })
  if (!target?.dataset.tripId) return
  const ids = [...manualIds.value]
  const old = ids.indexOf(drag.id), next = ids.indexOf(target.dataset.tripId)
  if (old < 0 || next < 0 || old === next) return
  const visibleIds = new Set(visibleTrips.value.map(t => t.id))
  const reordered = ids.filter(id => visibleIds.has(id))
  const from = reordered.indexOf(drag.id), to = reordered.indexOf(target.dataset.tripId)
  if (from < 0 || to < 0) return
  reordered.splice(from,1)
  reordered.splice(to,0,drag.id)
  let index = 0
  manualIds.value = ids.map(id => visibleIds.has(id) ? reordered[index++]! : id)
}
function endTripDrag(event: PointerEvent) {
  if (!tripDrag || tripDrag.pointerId !== event.pointerId) return
  const original = trips.trips.slice().sort((a,b)=>(a.sort_position ?? Number.MAX_SAFE_INTEGER)-(b.sort_position ?? Number.MAX_SAFE_INTEGER)||a.start_date.localeCompare(b.start_date)).map(t=>t.id)
  const changed = manualIds.value.some((id,index)=>id!==original[index])
  clearTripDrag()
  if (changed) void persistTripOrder()
}
function cancelTripDrag(event: PointerEvent) {
  if (!tripDrag || tripDrag.pointerId !== event.pointerId) return
  clearTripDrag()
  syncManualOrder()
}
const meIsOwner = computed(() => members.value.find(m => m.user_id === auth.user?.id)?.role === 'owner')
function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  if (e && typeof e === 'object' && 'message' in e && typeof e.message === 'string') return e.message
  return 'Unbekannter Fehler'
}
function roleLabel(role: TripRole | null): string { return role === 'owner' ? 'Besitzer' : role === 'editor' ? 'Editor' : role === 'viewer' ? 'Viewer' : '' }
function dateRange(t: Trip): string { return `${new Date(t.start_date + 'T00:00:00').toLocaleDateString('de-DE')} – ${new Date(t.end_date + 'T00:00:00').toLocaleDateString('de-DE')}` }

async function load(): Promise<void> {
  if (!auth.user) return
  message.value = 'Reisen werden geladen …'
  loadFailed.value = false
  try {
    await trips.load(auth.user.id)
    syncManualOrder()
    message.value = ''
  } catch (e) {
    loadFailed.value = true
    message.value = `Reisen konnten nicht geladen werden: ${errorMessage(e)}`
  }
}
function openEditor(trip?: Trip): void {
  editing.value = trip ?? null
  form.name = trip?.name ?? ''
  form.destination = trip?.destination ?? ''
  form.startDate = trip?.start_date ?? ''
  form.endDate = trip?.end_date ?? trip?.start_date ?? ''
  destinationMessage.value = ''
  saveMessage.value = ''
  editorOpen.value = true
}
function syncEndDate(): void { if (!form.endDate || form.endDate < form.startDate) form.endDate = form.startDate }
async function saveTrip(): Promise<void> {
  if (!auth.user || busy.value) return
  saveMessage.value = ''
  if (!form.name.trim()) { saveMessage.value = 'Bitte einen Reisenamen eingeben.'; return }
  if (form.endDate < form.startDate) { saveMessage.value = 'Das Enddatum darf nicht vor dem Startdatum liegen.'; return }
  busy.value = true
  destinationMessage.value = 'Reiseziel wird geprüft …'
  try {
    const destination = form.destination.trim()
    if (!destination) {
      destinationMessage.value = 'Bitte ein Reiseziel eingeben.'
      return
    }
    try {
      await geocodeDestination(destination)
    } catch {
      destinationMessage.value = 'Das Reiseziel konnte nicht gefunden werden. Bitte Stadt oder Ort genauer angeben.'
      return
    }
    destinationMessage.value = ''
    const input = { ...form, name: form.name.trim(), destination }
    if (editing.value) await trips.update(editing.value.id, input, auth.user.id)
    else await trips.create(input, auth.user.id)
    editorOpen.value = false
    if (tripFilter.value !== 'all') tripFilter.value = form.endDate < today.value ? 'past' : 'active'
    message.value = editing.value ? 'Reise wurde aktualisiert.' : 'Reise wurde angelegt.'
  } catch(e) {
    const detail = errorMessage(e)
    saveMessage.value = detail.startsWith('Diese Reise existiert bereits.') ? detail : `Speichern fehlgeschlagen: ${detail}`
  } finally { busy.value = false }
}
async function deleteTrip(trip: Trip): Promise<void> {
  if (!auth.user) return
  const confirmation = window.prompt(`„${trip.name}“ wirklich löschen?\n\nGib zum Bestätigen den Reisenamen ein:`)
  if (confirmation === null) return
  if (confirmation.trim() !== trip.name) { window.alert('Der eingegebene Reisename stimmt nicht überein.'); return }
  try { await trips.remove(trip.id, auth.user.id); message.value = 'Reise wurde gelöscht.' } catch(e) { message.value = `Löschen fehlgeschlagen: ${errorMessage(e)}` }
}
async function leave(trip: Trip): Promise<void> {
  if (!auth.user || !window.confirm(`„${trip.name}“ verlassen? Du hast danach keinen Zugriff mehr auf diese Reise.`)) return
  try { await trips.leave(trip.id, auth.user.id); message.value = `Du hast „${trip.name}“ verlassen.` } catch(e) { message.value = `Reise konnte nicht verlassen werden: ${errorMessage(e)}` }
}
function openTrip(trip: Trip): void { trips.select(trip); router.push('/trip') }

async function openMembers(trip: Trip): Promise<void> {
  membersTrip.value = trip; membersOpen.value = true; membersMessage.value = 'Mitglieder werden geladen …'
  await refreshMembers()
}
async function refreshMembers(): Promise<void> {
  if (!membersTrip.value) return
  try {
    members.value = await listTripMembers(membersTrip.value.id)
    if (members.value.find(m => m.user_id === auth.user?.id)?.role === 'owner') {
      const existing = new Set(members.value.map(m => m.user_id))
      candidates.value = (await listMemberCandidates(membersTrip.value.id)).filter(c => !existing.has(c.id))
    } else candidates.value = []
    membersMessage.value = ''
  } catch(e) { membersMessage.value = `Mitglieder konnten nicht geladen werden: ${errorMessage(e)}` }
}
async function addMember(): Promise<void> {
  if (!membersTrip.value || !selectedCandidate.value) return
  try { await addTripMember(membersTrip.value.id, selectedCandidate.value, selectedRole.value); selectedCandidate.value = ''; await refreshMembers() }
  catch(e) { membersMessage.value = `Hinzufügen fehlgeschlagen: ${errorMessage(e)}` }
}
async function changeRole(member: TripMember, event: Event): Promise<void> {
  if (!membersTrip.value) return
  const role = (event.target as HTMLSelectElement).value as 'editor' | 'viewer'
  try { await setTripMemberRole(membersTrip.value.id, member.user_id, role); await refreshMembers() }
  catch(e) { membersMessage.value = `Rolle konnte nicht geändert werden: ${errorMessage(e)}`; await refreshMembers() }
}
async function removeMember(member: TripMember): Promise<void> {
  if (!membersTrip.value || !window.confirm(`${member.username || member.email || 'Mitglied'} aus „${membersTrip.value.name}“ entfernen?`)) return
  try { await removeTripMember(membersTrip.value.id, member.user_id); await refreshMembers() }
  catch(e) { membersMessage.value = `Entfernen fehlgeschlagen: ${errorMessage(e)}` }
}
async function logout(): Promise<void> { trips.clear(); await auth.logout(); await router.replace('/login') }

type OfflineSummary = { data: boolean; map: boolean | null; required: number; ready: number }
type CachedStop = { id: string; category?: string; planned_day?: string; trip_day_id?: string; planned_order?: number | null; latitude?: number | string | null; longitude?: number | string | null; start_time?: string | null; end_time?: string | null }
type CachedRoute = { day: string; mode: string; planSignature?: string; segments?: { coordinates?: unknown[] }[]; metrics?: { durationMillis: number }[] }
const offlineSummaries = ref<Record<string, OfflineSummary>>({})
let offlineCheckVersion = 0
async function checkMapPackage(id: string): Promise<boolean | null> {
  try {
    const db = await new Promise<IDBDatabase>((resolve,reject) => {
      const request = indexedDB.open('travel-planner-v3-maps',1)
      request.onupgradeneeded = () => request.result.createObjectStore('packages')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('Offline-Speicher blockiert'))
    })
    try {
      return await new Promise<boolean>((resolve,reject) => {
        const request = db.transaction('packages','readonly').objectStore('packages').get(id)
        request.onsuccess = () => resolve(request.result instanceof Blob && request.result.size > 0)
        request.onerror = () => reject(request.error)
      })
    } finally { db.close() }
  } catch { return null }
}
function readOfflineSummary(id: string): OfflineSummary {
  const result: OfflineSummary = { data:false,map:null,required:0,ready:0 }
  try {
    const snapshot = JSON.parse(localStorage.getItem('travel-planner-v3-snapshot:' + auth.user?.id + ':' + id) || 'null')
    if (snapshot?.trip?.id !== id || !Array.isArray(snapshot.places) || !Array.isArray(snapshot.days) || !Array.isArray(snapshot.activities) || !Array.isArray(snapshot.tryItems)) return result
    result.data = true
    const routes: CachedRoute[] = JSON.parse(localStorage.getItem('travel-planner-v3-offline-routes:' + id) || '[]')
    const modes: Record<string,string> = JSON.parse(localStorage.getItem('travelPlanner:trip:' + id + ':stopTravelModesV2') || '{}') || {}
    for (const day of snapshot.days as {id:string;day_date:string}[]) {
      const stops = [
        ...(snapshot.places as CachedStop[]).filter(p => p.category !== 'hotel' && p.planned_day === day.day_date).map(p => ({p,id:'place:' + p.id})),
        ...(snapshot.activities as CachedStop[]).filter(p => p.trip_day_id === day.id).map(p => ({p,id:'activity:' + p.id}))
      ]
      if (stops.length < 2) continue
      result.required++
      if (stops.some(({p}) => p.latitude == null || p.longitude == null || !Number.isFinite(Number(p.latitude)) || !Number.isFinite(Number(p.longitude)))) continue
      const signature = JSON.stringify(stops.map(({p,id}) => ({id,order:p.planned_order ?? 999999,lat:Number(p.latitude),lng:Number(p.longitude),start:p.start_time,end:p.end_time})).sort((a,b) => a.order-b.order || a.id.localeCompare(b.id)).map(stop => ({...stop,mode:['walk','transit','car'].includes(modes[stop.id] || '') ? modes[stop.id] : 'auto'})))
      const row = Array.isArray(routes) ? routes.find(r => r.day === day.day_date && r.mode === 'auto') : undefined
      if (row?.planSignature === signature && row.metrics?.length === stops.length-1 && row.segments?.length === stops.length-1 && row.segments.every(segment => Array.isArray(segment.coordinates) && segment.coordinates.length > 1) && row.metrics.every(metric => Number.isFinite(metric.durationMillis) && metric.durationMillis >= 0)) result.ready++
    }
  } catch { result.data = false; result.required = 0; result.ready = 0 }
  return result
}
async function refreshOfflineSummaries() {
  const version = ++offlineCheckVersion
  const rows = await Promise.all(trips.trips.map(async trip => {
    const summary = readOfflineSummary(trip.id)
    summary.map = await checkMapPackage(trip.id)
    return [trip.id,summary] as const
  }))
  if (version === offlineCheckVersion) offlineSummaries.value = Object.fromEntries(rows)
}
function offlineLabel(summary: OfflineSummary): string {
  if (summary.map === null) return 'Kartenspeicher nicht prüfbar'
  if (summary.data && summary.map && summary.ready === summary.required) return 'Offline vollständig vorbereitet'
  if (summary.data || summary.map) return 'Offline teilweise vorbereitet'
  return 'Nicht offline vorbereitet'
}
watch(() => trips.trips.map(t => t.id).join('|'), () => { void refreshOfflineSummaries() }, { immediate:true })
onMounted(() => { window.addEventListener('focus',refreshOfflineSummaries); window.addEventListener('storage',refreshOfflineSummaries) })
onUnmounted(() => { ++offlineCheckVersion; window.removeEventListener('focus',refreshOfflineSummaries); window.removeEventListener('storage',refreshOfflineSummaries) })

onMounted(load)
onUnmounted(clearTripDrag)
</script>

<template>
  <main class="trips-page">
    <section class="trips-shell">
      <header class="trips-header">
        <div>
          <p class="auth-card__eyebrow">
            Travel Planner
          </p><h1>Meine Reisen</h1><p v-if="auth.user?.email">
            {{ auth.user.email }}
          </p>
        </div>
        <div class="header-actions">
          <button
            class="secondary-button"
            @click="router.push('/account')"
          >
            Konto
          </button><button
            class="secondary-button"
            @click="logout"
          >
            Abmelden
          </button>
        </div>
      </header>
      <div class="trips-toolbar trip-toolbar-v3">
        <button
          class="trip-new-button"
          @click="openEditor()"
        >
          ＋ Neue Reise
        </button><div class="trip-sort-section">
          <span class="trip-sort-label">Sortierung</span><div class="trip-sort-controls">
            <button
              type="button"
              :aria-pressed="sortMode === 'date'"
              :class="{ 'trip-sort-active': sortMode === 'date' }"
              @click="setSortMode('date')"
            >
              Datum
            </button><button
              type="button"
              :aria-pressed="sortMode === 'manual'"
              :class="{ 'trip-sort-active': sortMode === 'manual' }"
              @click="setSortMode('manual')"
            >
              Manuell
            </button>
          </div>
        </div>
      </div><p
        v-if="message"
        class="trip-sort-message"
        role="status"
      >
        {{ message }}
      </p>
      <div
        class="trip-sort-controls"
        role="group"
        aria-label="Reisen filtern"
      >
        <button
          v-for="filter in (['active','past','all'] as const)"
          :key="filter"
          type="button"
          :disabled="!!draggingTripId"
          :aria-pressed="tripFilter === filter"
          :class="{ 'trip-sort-active': tripFilter === filter }"
          @click="tripFilter=filter"
        >
          {{ filter === 'active' ? 'Aktuell & geplant (' + (sortedTrips.length - pastCount) + ')' : filter === 'past' ? 'Vergangen (' + pastCount + ')' : 'Alle (' + sortedTrips.length + ')' }}
        </button>
      </div>
      <p
        v-if="sortMode === 'manual'"
        class="trip-sort-hint"
      >
        Reihenfolge über ⋮⋮ ändern · wird automatisch gespeichert.
      </p>
      <section
        v-if="trips.loading"
        class="empty-card"
      >
        Reisen werden geladen …
      </section>
      <section
        v-else-if="!sortedTrips.length && !loadFailed"
        class="empty-card"
      >
        Noch keine Reisen vorhanden.
      </section>
      <section
        v-else-if="!visibleTrips.length && !loadFailed"
        class="empty-card"
      >
        Keine Reisen in dieser Ansicht.
      </section>
      <section
        v-else
        class="trip-grid"
      >
        <article
          v-for="trip in visibleTrips"
          :key="trip.id"
          class="trip-card"
          :data-trip-id="trip.id"
          :class="{ 'trip-card--dragging': draggingTripId === trip.id }"
        >
          <button
            v-if="sortMode === 'manual'"
            type="button"
            class="trip-sort-handle"
            aria-label="Reise verschieben"
            :disabled="sortingBusy"
            @pointerdown="startTripDrag($event,trip.id)"
          >
            ⠿
          </button>
          <button
            class="trip-card-main"
            @click="openTrip(trip)"
          >
            <strong>{{ trip.name }}</strong><span>{{ trip.destination }}</span><small>{{ dateRange(trip) }} · {{ tripStatus(trip) }}</small><span class="badge">{{ roleLabel(trip.current_user_role) }}</span><span
              v-if="offlineSummaries[trip.id]"
              class="trip-offline-summary"
            ><span>{{ offlineSummaries[trip.id]?.data ? '✓' : '○' }} Reisedaten · {{ offlineSummaries[trip.id]?.map === null ? '?' : offlineSummaries[trip.id]?.map ? '✓' : '○' }} Karte</span><span>{{ !offlineSummaries[trip.id]?.data ? 'Tagesrouten: nicht prüfbar' : offlineSummaries[trip.id]?.required === 0 ? 'Tagesrouten: keine erforderlich' : 'Tagesrouten: ' + offlineSummaries[trip.id]?.ready + ' / ' + offlineSummaries[trip.id]?.required + ' aktuell' }}</span><strong>{{ offlineLabel(offlineSummaries[trip.id]!) }}</strong><small>Stand der lokal gespeicherten Planung</small></span><small v-else>Offline-Status wird geprüft …</small>
          </button>
          <div class="trip-card-actions">
            <button
              class="secondary-button"
              @click="openMembers(trip)"
            >
              Mitglieder
            </button><button
              v-if="trip.current_user_role === 'owner'"
              class="secondary-button"
              @click="openEditor(trip)"
            >
              Bearbeiten
            </button><button
              v-if="trip.current_user_role === 'owner'"
              class="danger-button"
              @click="deleteTrip(trip)"
            >
              Löschen
            </button><button
              v-else
              class="danger-button"
              @click="leave(trip)"
            >
              Reise verlassen
            </button>
          </div>
        </article>
      </section>
    </section>

    <Teleport to="body">
      <div
        v-if="editorOpen"
        class="app-modal-backdrop"
        @click.self="!busy && (editorOpen=false)"
      >
        <form
          class="dialog-card"
          @submit.prevent="saveTrip"
        >
          <h2>{{ editing ? 'Reise bearbeiten' : 'Neue Reise' }}</h2>
          <label>Name<input
            v-model="form.name"
            :disabled="busy"
            required
          ></label><label>Reiseziel<input
            v-model="form.destination"
            :disabled="busy"
            required
          ></label><p
            v-if="destinationMessage"
            class="destination-validation"
          >
            {{ destinationMessage }}
          </p><label>Startdatum<input
            v-model="form.startDate"
            :disabled="busy"
            type="date"
            required
            @change="syncEndDate"
          ></label><label>Enddatum<input
            v-model="form.endDate"
            :disabled="busy"
            type="date"
            :min="form.startDate"
            required
          ></label>
          <p
            v-if="saveMessage"
            class="trip-save-message"
            role="alert"
          >
            {{ saveMessage }}
          </p>
          <div class="dialog-actions">
            <button
              type="button"
              class="secondary-button"
              :disabled="busy"
              @click="editorOpen=false"
            >
              Abbrechen
            </button><button
              :disabled="busy"
              type="submit"
            >
              Speichern
            </button>
          </div>
        </form>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="membersOpen"
        class="app-modal-backdrop"
        @click.self="membersOpen=false"
      >
        <section class="dialog-card members-card">
          <div class="dialog-heading">
            <h2>Mitglieder · {{ membersTrip?.name }}</h2><button
              class="secondary-button"
              @click="membersOpen=false"
            >
              Schließen
            </button>
          </div>
          <form
            v-if="meIsOwner"
            class="member-add"
            @submit.prevent="addMember"
          >
            <select
              v-model="selectedCandidate"
              required
            >
              <option value="">
                {{ candidates.length ? 'Benutzer auswählen …' : 'Keine weiteren Benutzer verfügbar' }}
              </option><option
                v-for="c in candidates"
                :key="c.id"
                :value="c.id"
              >
                {{ c.username || 'Benutzer' }}
              </option>
            </select><select v-model="selectedRole">
              <option value="editor">
                Editor
              </option><option value="viewer">
                Viewer
              </option>
            </select><button
              type="submit"
              :disabled="!selectedCandidate"
            >
              Hinzufügen
            </button>
          </form>
          <p v-if="membersMessage">
            {{ membersMessage }}
          </p><div class="member-list">
            <article
              v-for="member in members"
              :key="member.user_id"
              class="member-row"
            >
              <div><strong>{{ member.username || member.email || 'Benutzer' }}</strong><small>{{ roleLabel(member.role) }}<template v-if="member.user_id===auth.user?.id"> · Du</template></small></div><div
                v-if="meIsOwner && member.role !== 'owner'"
                class="member-controls"
              >
                <select
                  :value="member.role"
                  @change="changeRole(member,$event)"
                >
                  <option value="editor">
                    Editor
                  </option><option value="viewer">
                    Viewer
                  </option>
                </select><button
                  class="danger-button"
                  @click="removeMember(member)"
                >
                  Entfernen
                </button>
              </div>
            </article>
          </div>
        </section>
      </div>
    </Teleport>
  </main>
</template>
<style scoped>
.trip-toolbar-v3{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 18px}
.trip-new-button{white-space:nowrap}
.trip-sort-section{display:flex;align-items:center;gap:9px;min-width:0}
.trip-sort-label{font-size:13px;color:#64748b}
.trip-sort-message{display:block;width:100%;max-width:100%;box-sizing:border-box;margin:10px auto 4px;padding:0 12px;text-align:center;font-size:13px;line-height:1.5;color:#516477;overflow-wrap:anywhere}
.trip-sort-controls{display:flex;gap:4px;flex-wrap:nowrap;padding:3px;background:#eef2f4;border-radius:11px}
.trip-sort-controls button{border:0;background:transparent;color:#334155;border-radius:8px;padding:8px 11px;cursor:pointer;font-size:14px;font-weight:600}
.trip-sort-controls button.trip-sort-active{background:#173d37;color:white;border-color:#173d37}
.trip-sort-hint{margin:10px 0 14px;color:#64748b;font-size:13px;line-height:1.45}
.trip-card{position:relative}
.trip-sort-handle{position:absolute;z-index:2;top:50%;left:12px;right:auto;transform:translateY(-50%);touch-action:none;user-select:none;cursor:grab;display:flex;align-items:center;justify-content:center;width:34px;min-height:52px;padding:6px 4px;border:0;border-radius:10px;background:#eef2f4;color:#64748b;font-size:25px;line-height:1;box-shadow:none}
.trip-card:has(.trip-sort-handle){padding-left:44px}
.trip-card:has(.trip-sort-handle) .trip-card-main{padding-right:0}
@media(max-width:600px){.trip-toolbar-v3{padding:14px;gap:10px}.trip-sort-section{width:100%;justify-content:space-between}.trip-sort-label{font-size:12px}.trip-sort-controls{flex:1;max-width:240px}.trip-sort-controls button{flex:1;padding:9px 8px}.trip-new-button{width:100%;text-align:center}.trip-card:has(.trip-sort-handle){padding-left:40px}.trip-card:has(.trip-sort-handle) .trip-card-main{padding-right:0}.trip-sort-handle{left:8px;width:30px}}
.trip-card--dragging{opacity:.55;outline:2px dashed #b3c8c2;outline-offset:2px}
</style>

<style scoped>
.trip-offline-summary{display:grid;gap:4px;margin-top:8px;padding-top:8px;border-top:1px solid #dce5e9;font-size:12px;line-height:1.4;color:#526a65}.trip-offline-summary strong{font-size:12px;color:#193d37}.trip-offline-summary small{font-size:11px}
</style>

<style scoped>
.trip-save-message { padding: 10px 12px; border: 1px solid #e6c16d; border-radius: 10px; background: #fff6df; color: #704b0d; overflow-wrap: anywhere; }
</style>
