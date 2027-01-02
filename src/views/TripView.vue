<script setup lang="ts">
const appVersion = import.meta.env.VITE_APP_VERSION
import TransitLiveHint from '../components/TransitLiveHint.vue'
import AgendaRouteLeg from '../components/AgendaRouteLeg.vue'
import { RequestCache, plannedRouteKey } from '../utils/requestCache'
import { markerChanges, placeMarkerPosition, type MarkerPosition } from '../utils/placeMarkers'
import { offlineModes, offlineSchema, offlineLegMode, legModeMatches, savedLegIndex, validCoordinates, validOfflineRoute, type OfflineMode } from '../utils/offlineRoutes'
import TransitBoard from '../components/TransitBoard.vue'
import TripConnections from '../components/TripConnections.vue'
import TripBookings from '../components/TripBookings.vue'
import { clearCachedBookingFiles } from '../utils/bookingOffline'
import type { BookingTarget } from '../utils/bookings'
import HotelStays from '../components/HotelStays.vue'
import NearbyPlacesPanel from '../components/NearbyPlacesPanel.vue'
import DepartureForecast from '../components/DepartureForecast.vue'
import PlanBPanel from '../components/PlanBPanel.vue'
import WeatherPlanBPanel from '../components/WeatherPlanBPanel.vue'
import OpeningPlanBPanel from '../components/OpeningPlanBPanel.vue'
import { buildOpeningPlanB, type OpeningPlanBItem } from '../utils/openingPlanB'
import { buildWeatherPlanB } from '../utils/weatherPlanB'
import { buildPlanB, type PlanBProposal } from '../utils/planB'
import { sortStays, stayDayLabel, stayDayTimes, stayError, stayTimeError, validStayClock } from '../utils/hotelStays'
import { connectionError, connectionDate, connectionDirections, connectionModes, connectionLabels, connectionsForDay, offsetLabel, validConnection, sortConnections, type TripConnection, type ConnectionInput } from '../utils/tripConnections'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { openingStatus, openingDetail, plannedOpeningCheck, destinationTimeZone } from '../utils/openingStatus'
import { cacheOfflineMapGlyphs } from '../utils/offlineMapGlyphs'
import { coversMap, chooseMapJobs, type MapCoverage, type OfflineMapJob } from '../utils/offlineMapReuse'
import { cachedCrestUrl, lookupCrest, prepareCrest, readCrest, removeCrest } from '../utils/destinationCrest'
import { supabase } from '../services/supabase/client'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { isRelevantPlaceUpdate } from '../utils/placeRealtime'
import type { StopTravelMode } from '../utils/stopTravelModes'
import { readStopTravelModes, writeStopTravelMode } from '../services/supabase/stopTravelModes'
import { calculateScheduleForecast } from '../utils/scheduleForecast'
import { normalizeManualTime } from '../utils/manualTime'
import { freeTimeSuggestion } from '../utils/freeTime'
import { NavigationWakeLock } from '../utils/navigationWakeLock'
import { gpsFix, gpsAgeSeconds, describeGps, gpsFixFresh } from '../utils/gpsLocation'
import { localTripDate, defaultTodayTripDay } from '../utils/todayTripDay'
import { parkingPosition, nextParkingOrder, isSeparatePlaceMarker, readParkingSessions, writeParkingSessions, validParkingSession, parkingRemainingMinutes, parkingReminder, type ParkingSession } from '../utils/parking'
import { readNavigationSession, writeNavigationSession, clearNavigationSession, resolveNavigationSession, type NavigationSession } from '../utils/navigationSession'
import { useAuthStore } from '../stores/auth'
import { useTripStore } from '../stores/trip'
import type { Trip } from '../services/supabase/trips'
import { updateDayAnchor, addTripPlace, deleteTripPlace, listTripDays, listTripPlaces, updatePlaceDetails, updateTripPlacePlanning, updateTripPlaceEndTime, updateTripPlaceStay, type TripDay, type TripPlace } from '../services/supabase/places'
import { geocodeDestination, parkingLocationDetails, getGoogleMaps, getMarkerLibrary, getPlacesLibrary, loadGoogleMaps, type AdvancedMarkerInstance, type InfoWindowInstance, type MapInstance } from '../services/google/maps'

const trips = useTripStore()
const auth = useAuthStore()
const router = useRouter()
const workspaceRoute = useRoute()
// Keep the internal tools ID and legacy links; the visible workspace is now Mehr.
type WorkspaceTab = 'plan' | 'places' | 'today' | 'tools'
type MoreSection = 'menu' | 'trip' | 'hotels' | 'connections' | 'bookings' | 'transit' | 'offline' | 'backup' | 'settings'
const moreSections: readonly MoreSection[] = ['menu', 'trip', 'hotels', 'connections', 'bookings', 'transit', 'offline', 'backup', 'settings']
const moreTitles: Record<MoreSection, string> = { menu: 'Mehr', trip: 'Reisedaten', hotels: 'Unterkünfte', connections: 'An- und Abreise', bookings: 'Buchungen & Dokumente', transit: 'Live-Fahrplan', offline: 'Offline-Vorbereitung', backup: 'Datensicherung', settings: 'App-Verwaltung' }
const initialMore = workspaceRoute.query.tab === 'tools' || workspaceRoute.query.tab === 'more'
const requestedSection = workspaceRoute.query.section
const moreSection = ref<MoreSection>(initialMore && typeof requestedSection === 'string' && moreSections.includes(requestedSection as MoreSection) ? requestedSection as MoreSection : 'menu')
const activeTab = ref<WorkspaceTab>(initialMore ? 'tools' : 'plan')
const nearbyMode = ref<'preview' | 'list' | 'map'>('preview')
const nearbyRadius = ref(1)
const nearbyMapActive = computed(() => activeTab.value === 'today' && nearbyMode.value === 'map')
const nearbyOverview = computed(() => activeTab.value === 'today' && nearbyMode.value !== 'preview')
let nearbyScrollTop = 0
const workspacePanel = ref<HTMLElement | null>(null)
function openMoreSection(section: MoreSection) {
  moreSection.value = section
  void nextTick(() => { if (workspacePanel.value) workspacePanel.value.scrollTop = 0 })
}
const moreGroups = [
  { title: 'Reiseorganisation', entries: [
    { id: 'trip', icon: '▦', title: 'Reisedaten', description: 'Reiseziel, Reisezeitraum und Verwaltung' },
    { id: 'hotels', icon: '▤', title: 'Unterkünfte', description: 'Aufenthalte, Übernachtungen und Hotelwechsel' },
    { id: 'connections', icon: '✈', title: 'An- und Abreise', description: 'Flüge, Züge und Transfers' },
    { id: 'bookings', icon: '▧', title: 'Buchungen & Dokumente', description: 'Tickets und Reiseunterlagen' },
    { id: null, icon: '€', title: 'Reisefinanzen', description: 'Budget und Ausgaben' },
  ] },
  { title: 'Werkzeuge', entries: [
    { id: 'transit', icon: '⇄', title: 'Live-Fahrplan', description: 'DB- und TfL-Verbindungen' },
    { id: 'offline', icon: '⌖', title: 'Offline-Vorbereitung', description: 'Karten, Reisedaten und Tagesrouten' },
    { id: 'backup', icon: '↓', title: 'Datensicherung', description: 'Reise exportieren oder importieren' },
    { id: 'settings', icon: '⚙', title: 'App-Verwaltung', description: 'Updates und Versionsinformationen' },
  ] },
] satisfies { title: string; entries: { id: MoreSection | null; icon: string; title: string; description: string }[] }[]
const places = ref<TripPlace[]>([])
const hotelPlaces = computed(() => sortStays(places.value.filter(place => place.category === 'hotel')))
const hotelPanel = ref<InstanceType<typeof HotelStays> | null>(null)
const hotelBusy = ref(false)
const bookingsBusy = ref(false)
const hotelError = ref('')
watch(() => trips.currentTrip?.id, () => { hotelError.value = '' })
const tripDays = ref<TripDay[]>([])
const connections = ref<TripConnection[]>([])
const connectionsReady = ref(false)
const connectionsBusy = ref(false)
const connectionsError = ref('')
const connectionPanel = ref<InstanceType<typeof TripConnections> | null>(null)
let connectionGeneration = 0
async function loadConnections(force = false) {
  const trip = trips.currentTrip
  const user = auth.user?.id
  if (!trip || !user || !navigator.onLine || (connectionsBusy.value && !force)) return
  const generation = ++connectionGeneration
  try {
    const { data, error } = await supabase.from('trip_connections').select('*').eq('trip_id',trip.id)
    if (realtimeDisposed || generation !== connectionGeneration || trips.currentTrip?.id !== trip.id || auth.user?.id !== user) return
    if (error) throw error
    if (!(data || []).every(row => validConnection(row,trip.id))) throw new Error('Ungültige Verbindungsdaten empfangen.')
    connections.value = sortConnections((data || []) as TripConnection[])
    connectionsReady.value = true
    connectionsError.value = ''
    saveTripSnapshot()
  } catch (cause) {
    if (realtimeDisposed || generation !== connectionGeneration || trips.currentTrip?.id !== trip.id || auth.user?.id !== user) return
    connectionsReady.value = false
    connectionsError.value = 'Verbindungen konnten nicht geladen werden: ' + (cause instanceof Error ? cause.message : String((cause as {message?:string})?.message || 'Datenbankverbindung prüfen.'))
  }
}
async function saveConnection(input: ConnectionInput, id: string | null) {
  const trip = trips.currentTrip, user = auth.user?.id
  if (!trip || !user || !trips.canEditContent || !connectionsReady.value || !navigator.onLine || connectionsBusy.value) return
  const validation = connectionError(input)
  if (validation) { connectionsError.value = validation; return }
  if (id && !connections.value.some(row => row.id === id)) return
  connectionsBusy.value = true
  ++connectionGeneration
  try {
    const request = id
      ? supabase.from('trip_connections').update(input).eq('id',id).eq('trip_id',trip.id)
      : supabase.from('trip_connections').insert({ ...input,trip_id:trip.id })
    const { error } = await request
    if (error) throw error
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== user) return
    connectionPanel.value?.close()
    await loadConnections(true)
  } catch (cause) {
    connectionsError.value = 'Speichern fehlgeschlagen: ' + (cause as {message?:string})?.message
  } finally { connectionsBusy.value = false }
}
async function removeConnection(row: TripConnection) {
  const trip = trips.currentTrip, user = auth.user?.id
  if (!trip || row.trip_id !== trip.id || !user || !trips.canEditContent || !connectionsReady.value || !navigator.onLine || connectionsBusy.value) return
  if (!confirm('Verbindung ' + row.origin + ' → ' + row.destination + ' wirklich löschen?')) return
  connectionsBusy.value = true
  ++connectionGeneration
  try {
    const { error } = await supabase.from('trip_connections').delete().eq('id',row.id).eq('trip_id',trip.id)
    if (error) throw error
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== user) return
    connectionPanel.value?.close()
    await loadConnections(true)
  } catch (cause) { connectionsError.value = 'Löschen fehlgeschlagen: ' + (cause as {message?:string})?.message }
  finally { connectionsBusy.value = false }
}

const destinationCrestUrl = ref('')
const destinationCountry = ref('')
let crestRequestId = 0
let crestObjectUrl = ''
async function showCachedCrestOffline(tripId: string, destination: string, country: string) {
  const proxyUrl = cachedCrestUrl(tripId,destination,country)
  if (!proxyUrl) return
  try {
    const response = await (await caches.open('travel-planner-offline-crests-v1')).match(proxyUrl)
    if (!response || trips.currentTrip?.id !== tripId) return
    if (crestObjectUrl) URL.revokeObjectURL(crestObjectUrl)
    crestObjectUrl = URL.createObjectURL(await response.blob())
    destinationCrestUrl.value = crestObjectUrl
  } catch { /* Offline cache unavailable */ }
}
const crestMemory = new Map<string,string>()
function countryFlag(country: string): string {
  return /^[A-Z]{2}$/.test(country) ? String.fromCodePoint(...[...country].map(char => 127397 + char.charCodeAt(0))) : '📍'
}
async function refreshDestinationCrest() {
  const trip = trips.currentTrip
  if (!trip) return
  const token = ++crestRequestId
  const destination = (trip.destination || '').trim()
  const saved = readCrest(trip.id)
  destinationCountry.value = saved?.destination === destination ? saved.country : ''
  destinationCrestUrl.value = cachedCrestUrl(trip.id,destination,destinationCountry.value) || ''
  if (!navigator.onLine) { await showCachedCrestOffline(trip.id,destination,destinationCountry.value); return }
  if (!destination) return
  try {
    const geocoder = new (getGoogleMaps().Geocoder)() as unknown as {geocode:(request:{address:string})=>Promise<{results?:Array<{address_components?:Array<{types?:string[];short_name?:string}>}>}>}
    const result = await geocoder.geocode({address:destination})
    const country = result.results?.[0]?.address_components?.find(part => part.types?.includes('country'))?.short_name?.toUpperCase() || ''
    if (token !== crestRequestId) return
    destinationCountry.value = country
    destinationCrestUrl.value = cachedCrestUrl(trip.id,destination,country) || ''
    const key = destination.toLocaleLowerCase('de-DE') + '|' + country
    let imageUrl = crestMemory.get(key)
    if (!imageUrl) {
      imageUrl = await lookupCrest(destination,country) || undefined
      if (imageUrl) crestMemory.set(key,imageUrl)
    }
    if (token === crestRequestId && imageUrl) destinationCrestUrl.value = '/api/crest-image?url=' + encodeURIComponent(imageUrl)
  } catch (error) { console.warn('Wappensuche fehlgeschlagen:',error) }
}
async function prepareDestinationCrest() {
  const trip = trips.currentTrip
  if (!trip || !navigator.onLine || offlineCacheDisabled.value) return
  try {
    const url = await prepareCrest(trip.id,(trip.destination || '').trim(),destinationCountry.value)
    if (url && trips.currentTrip?.id === trip.id) destinationCrestUrl.value = url
  } catch (error) { console.warn('Offline-Wappen nicht verfügbar:',error) }
}

const backupImporting = ref(false)
const backupImportError = ref('')
const backupImportMessage = ref('')
const backupFileInput = ref<HTMLInputElement | null>(null)
type BackupRow = Record<string, unknown>
function backupRows(value: unknown, label: string, max: number): BackupRow[] {
  if (!Array.isArray(value) || value.length > max || value.some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw new Error('Ungültige Daten im Backup: ' + label)
  return value as BackupRow[]
}
function safeBackupRow(row: BackupRow, excluded: string[] = []): BackupRow {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !['__proto__', 'prototype', 'constructor', ...excluded].includes(key)))
}
async function importTripBackup(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const trip = trips.currentTrip
  if (!file || !trip || backupImporting.value) return
  backupImportError.value = ''
  backupImportMessage.value = ''
  if (!trips.canEditContent) { backupImportError.value = 'Für die Wiederherstellung sind Bearbeitungsrechte erforderlich.'; return }
  if (file.size > 10 * 1024 * 1024) { backupImportError.value = 'Die Datei darf höchstens 10 MB groß sein.'; return }
  try {
    const payload: unknown = JSON.parse(await file.text())
    if (!payload || typeof payload !== 'object') throw new Error('Ungültige JSON-Datei.')
    const backup = payload as Record<string, unknown>
    if (backup.app !== 'Travel Planner' || backup.backupVersion !== 2 || backup.backupType !== 'supabase-trip') throw new Error('Nur Travel-Planner-Datenbank-Backups der Version 2 werden unterstützt.')
    const db = backup.supabase as Record<string, unknown> | undefined
    if (!db || typeof db !== 'object') throw new Error('Die Datenbankdaten fehlen.')
    const source = db.trip as BackupRow | undefined
    if (!source || source.id !== trip.id) throw new Error('Das Backup gehört nicht zur aktuell geöffneten Reise. Bitte öffne zuerst die passende Reise.')
    const days = backupRows(db.tripDays, 'Reisetage', 1000)
    const relations = backupRows(db.tripPlaces, 'Ortszuordnungen', 10000)
    const locations = backupRows(db.places, 'Orte', 5000)
    const tryRows = backupRows(db.tryItems, 'Probierliste', 10000)
    const activityRows = backupRows(db.activities, 'Aktivitäten', 10000)
    // Legacy backups have no connections field and must not remove new data.
    const connectionRows = db.connections === undefined ? null : backupRows(db.connections, 'Reiseverbindungen', 10000)
    if (connectionRows && (!connectionsReady.value || !connectionRows.every(row => validConnection(row,trip.id)) || new Set(connectionRows.map(row => row.id)).size !== connectionRows.length)) throw new Error('Ungültige Verbindungsdaten oder Datenbankmigration fehlt.')
    for (const relation of relations) {
      for (const value of [relation.stay_checkin_time,relation.stay_checkout_time]) {
        if (value != null && !validStayClock(value)) throw new Error('Das Backup enthält ungültige Hotelzeiten.')
      }
    }
    // Preserve existing clocks for legacy backups which did not contain these fields.
    // The feature is additive, so do not mutate old backups or require a new version.
    const existingClockRows = await supabase.from('trip_places').select('*').eq('trip_id',trip.id)
    if (existingClockRows.error) throw existingClockRows.error
    const existingClocks = new Map<unknown,BackupRow>((existingClockRows.data || []).map(row=>[row.place_id,row]))
    if (relations.some(row=>row.stay_checkin_time !== undefined || row.stay_checkout_time !== undefined)) {
      const probe = await supabase.from('trip_places').select('stay_checkin_time,stay_checkout_time').eq('trip_id',trip.id).limit(1)
      if (probe.error) throw new Error('Bitte vor der Wiederherstellung die Supabase-Migration für Hotelzeiten ausführen.')
    }
    const restoredRelations = relations.map(row=>{
      const existing = existingClocks.get(row.place_id)
      return { ...row, ...(row.stay_checkin_time === undefined && existing?.stay_checkin_time !== undefined ? { stay_checkin_time: existing.stay_checkin_time } : {}), ...(row.stay_checkout_time === undefined && existing?.stay_checkout_time !== undefined ? { stay_checkout_time: existing.stay_checkout_time } : {}) }
    })
    const placeIds = new Set(locations.map(row => row.id))
    const dayIds = new Set(days.map(row => row.id))
    if (locations.some(row => typeof row.id !== 'string') || days.some(row => typeof row.id !== 'string') ||
        relations.some(row => !placeIds.has(row.place_id) || (row.trip_day_id != null && !dayIds.has(row.trip_day_id))) ||
        [...days, ...relations, ...tryRows, ...activityRows].some(row => row.trip_id !== trip.id)) throw new Error('Das Backup enthält ungültige Referenzen oder Reisezuordnungen.')
    const summary = 'Backup für „' + trip.name + '“ wiederherstellen?\\n\\n' +
      locations.length + ' Orte, ' + days.length + ' Reisetage, ' + relations.length + ' Planungszuordnungen, ' +
      tryRows.length + ' Probierlisten-Einträge und ' + activityRows.length + ' Aktivitäten.\\n\\n' +
      'Die aktuellen Daten dieser Reise werden durch den Backup-Stand ersetzt. Erstelle vorher eine aktuelle Sicherung. Der Vorgang kann bei einem Datenbankfehler teilweise abgeschlossen sein.'
    if (!window.confirm(summary + (connectionRows ? '\nReiseverbindungen werden ebenfalls wiederhergestellt (' + connectionRows.length + ').' : '\nReiseverbindungen bleiben unverändert.'))) return
    backupImporting.value = true
    const assert = (error: { message: string } | null) => { if (error) throw new Error(error.message) }
    // First restore referenced records. Only then replace trip-specific collections.
    if (locations.length) assert((await supabase.from('places').upsert(locations.map(row => safeBackupRow(row)), { onConflict: 'id' })).error)
    if (days.length) assert((await supabase.from('trip_days').upsert(days.map(row => safeBackupRow(row)), { onConflict: 'id' })).error)
    // Upsert before removing obsolete records to reduce risk of losing current data on write errors.
    if (relations.length) assert((await supabase.from('trip_places').upsert(restoredRelations.map(row => safeBackupRow(row)), { onConflict: 'trip_id,place_id' })).error)
    if (tryRows.length) assert((await supabase.from('trip_try_items').upsert(tryRows.map(row => safeBackupRow(row)), { onConflict: 'id' })).error)
    if (activityRows.length) assert((await supabase.from('trip_activities').upsert(activityRows.map(row => safeBackupRow(row)), { onConflict: 'id' })).error)
    if (connectionRows?.length) assert((await supabase.from('trip_connections').upsert(connectionRows.map(row => safeBackupRow(row)), { onConflict: 'id' })).error)
    const prune = async (table: 'trip_places' | 'trip_try_items' | 'trip_activities' | 'trip_connections', ids: unknown[]) => {
      const query = supabase.from(table).delete().eq('trip_id', trip.id)
      const result = ids.length ? await query.not('id', 'in', '(' + ids.map(id => String(id)).join(',') + ')') : await query
      assert(result.error)
    }
    // trip_places uses a unique (trip_id, place_id) pair; upsert may retain old IDs.
    // Reconcile by place_id rather than relation ID to avoid deleting restored rows.
    const { data: currentRelations, error: relationError } = await supabase.from('trip_places').select('id,place_id').eq('trip_id', trip.id)
    assert(relationError)
    const keptPlaces = new Set(relations.map(row => row.place_id))
    const obsoleteRelations = (currentRelations || []).filter(row => !keptPlaces.has(row.place_id)).map(row => row.id)
    if (obsoleteRelations.length) assert((await supabase.from('trip_places').delete().eq('trip_id', trip.id).in('id', obsoleteRelations)).error)
    await prune('trip_try_items', tryRows.map(row => row.id))
    await prune('trip_activities', activityRows.map(row => row.id))
    if (connectionRows) await prune('trip_connections', connectionRows.map(row => row.id))
    const obsoleteDays = (await supabase.from('trip_days').select('id').eq('trip_id', trip.id))
    assert(obsoleteDays.error)
    const removedDayIds = (obsoleteDays.data || []).filter(row => !dayIds.has(row.id)).map(row => row.id)
    if (removedDayIds.length) assert((await supabase.from('trip_days').delete().eq('trip_id', trip.id).in('id', removedDayIds)).error)
    backupImportMessage.value = 'Backup wiederhergestellt. Die Ansicht wird neu geladen.'
    window.location.reload()
  } catch (cause) {
    backupImportError.value = cause instanceof Error ? cause.message : 'Backup konnte nicht importiert werden.'
  } finally { backupImporting.value = false }
}



const offlineReady = ref(false)
const offlineVisible = ref(false)
const offlineNetworkOnline = ref(navigator.onLine)
let offlineMapRequest = 0
const offlineMapHost = ref<HTMLElement | null>(null)
const offlinePins: { element: HTMLElement; id: string; activity: boolean }[] = []
function syncOfflinePinVisibility() {
  const ids = new Set(mapVisiblePlaces.value.map(p => p.id))
  for (const pin of offlinePins) {
    const activity = pin.activity ? activities.value.find(a => a.id === pin.id) : undefined
    pin.element.style.display = (pin.activity ? !nearbyMapActive.value && !!activity && activeTab.value !== 'places' && activity.trip_day_id === selectedDayRecord.value?.id : ids.has(pin.id)) ? '' : 'none'
    const place = !pin.activity ? places.value.find(p => p.id === pin.id) : undefined
    pin.element.style.opacity = activity?.completed || (place?.visited && !isSeparatePlaceMarker(place.category)) ? '0.65' : '1'
    if (pin.activity) pin.element.textContent = activity?.completed ? '✓' : '🎟️'
  }
}
// Structural types for the CDN-loaded map libraries (no new runtime dependency).
type OfflineMap = {
  remove(): void
  resize(): void
  getStyle(): {layers?: {id:string}[]; sources?: Record<string,unknown>} | undefined
  removeLayer(id:string): void
  removeSource(id:string): void
  addLayer(layer:Record<string,unknown>): void
  addSource(id:string,source:Record<string,unknown>): void
  fitBounds(bounds:number[][],options:Record<string,unknown>): void
  flyTo(options:{center:number[];zoom:number}): void
  getZoom(): number
  setCenter(center:number[]): void
  on(event:'click',callback:(event:{originalEvent?:Event})=>void): void
  on(event:'load' | 'dragstart',callback:()=>void): void
}
type OfflineProtocol = { tile: (params:{url:string},controller:AbortController)=>Promise<unknown>; add(archive:unknown):void }
type OfflineMapLibraries = {
  maplibregl?: {
    __tripGlyphProtocolInstalled?:boolean
    Map:new(options:Record<string,unknown>)=>OfflineMap
    Marker:new(options:{element:HTMLElement})=>OfflineLocationMarker
    addProtocol(name:string,handler:OfflineProtocol['tile']):void
  }
  pmtiles?: {
    FileSource:new(file:File)=>{getKey():string}
    PMTiles:new(source:unknown)=>unknown
    Protocol:new()=>OfflineProtocol
  }
}
type OfflineLocationMarker = { setLngLat(position:number[]):OfflineLocationMarker; addTo(map:OfflineMap):unknown; remove():void }
let offlineMapInstance: OfflineMap | null = null
let offlineLocationMarker: OfflineLocationMarker | null = null
function updateOfflineLocationMarker(position: RoutePoint) {
  if (!offlineMapInstance) return
  if (!offlineLocationMarker) {
    const Marker = (window as unknown as OfflineMapLibraries).maplibregl?.Marker
    if (!Marker) return
    const element = document.createElement('div')
    element.className = 'offline-gps-position'
    element.style.cssText = 'width:20px;height:20px;border:3px solid white;border-radius:50%;background:#1478ef;box-shadow:0 0 0 8px #1478ef26,0 2px 6px #0004;box-sizing:border-box;'
    element.title = 'Aktueller Standort'
    offlineLocationMarker = new Marker({ element })
    offlineLocationMarker.setLngLat([position.lng, position.lat]).addTo(offlineMapInstance)
  } else offlineLocationMarker.setLngLat([position.lng, position.lat])
}
async function showOfflineMap() {
  const requestId = ++offlineMapRequest
  const id = trips.currentTrip?.id
  if (!id) return
  offlineError.value = ''
  try {
    const file = await offlinePackage(id)
    if (requestId !== offlineMapRequest || trips.currentTrip?.id !== id || navigator.onLine || offlinePreparationPaused) return
    if (!(file instanceof Blob)) throw new Error('Kein Kartenpaket auf diesem Gerät vorhanden.')
    const w = window as unknown as OfflineMapLibraries
    if (!w.maplibregl || !w.pmtiles?.PMTiles || !w.pmtiles?.FileSource) throw new Error('Kartenbibliotheken sind nicht geladen. Bitte zunächst online öffnen.')
    offlineVisible.value = true
    await nextTick()
    if (requestId !== offlineMapRequest || trips.currentTrip?.id !== id || navigator.onLine || offlinePreparationPaused) return
    if (!offlineMapHost.value) throw new Error('Offline-Kartenfläche fehlt.')
    offlineLocationMarker?.remove()
    offlineLocationMarker = null
    offlineMapInstance?.remove()
    offlinePins.length = 0
    const fileSource = new w.pmtiles.FileSource(new File([file], 'offline.pmtiles'))
    const archive = new w.pmtiles.PMTiles(fileSource)
    const glyphProtocol = 'cachedglyph'
    if (!w.maplibregl.__tripGlyphProtocolInstalled) {
      w.maplibregl.addProtocol(glyphProtocol, async (params: { url: string }) => {
        const path = params.url.replace(/^cachedglyph:\/\//, '')
        const match = /^fonts\/([^/]+)\/(\d+-\d+)\.pbf$/.exec(path)
        if (!match) throw new Error('Ungültiger Schriftdateipfad')
        const glyphUrl = 'https://protomaps.github.io/basemaps-assets/fonts/' + encodeURIComponent(decodeURIComponent(match[1])) + '/' + match[2] + '.pbf'
        const cached = 'caches' in window ? await (await caches.open('travel-planner-map-glyphs-v1')).match(glyphUrl) : undefined
        const response = cached || (navigator.onLine ? await fetch(glyphUrl) : undefined)
        if (!response?.ok) throw new Error('Schriftdatei nicht offline verfügbar: ' + match[2])
        return { data: await response.arrayBuffer() }
      })
      w.maplibregl.__tripGlyphProtocolInstalled = true
    }
    const protocol = new w.pmtiles.Protocol()
    w.maplibregl.addProtocol('pmtiles', protocol.tile)
    protocol.add(archive)
    const points = [...places.value, ...activities.value].map(p => [Number(p.longitude), Number(p.latitude)])
      .filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]))
    const center = points.length ? points[0] : [0, 0]
    const maplibre = w.maplibregl
    const map = new maplibre.Map({
      container: offlineMapHost.value, center, zoom: 12,
      style: { version: 8, glyphs: 'cachedglyph://fonts/{fontstack}/{range}.pbf', sources: { basemap: { type: 'vector', url: 'pmtiles://' + fileSource.getKey() } },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#eef1ed' } },
          { id: 'water', type: 'fill', source: 'basemap', 'source-layer': 'water', paint: { 'fill-color': '#b9d9e8' } },
          { id: 'landuse', type: 'fill', source: 'basemap', 'source-layer': 'landuse', paint: { 'fill-color': '#dfe8d8' } },
          { id: 'roads', type: 'line', source: 'basemap', 'source-layer': 'roads', paint: { 'line-color': '#fff', 'line-width': 2 } },
          { id: 'buildings', type: 'fill', source: 'basemap', 'source-layer': 'buildings', paint: { 'fill-color': '#d5d4d0' } },
        ] }
    })
    offlineMapInstance = map
    map.on('dragstart', handleMapDragStart)
    map.on('click', (event: { originalEvent?: Event }) => {
      const target = event.originalEvent?.target
      if (target instanceof Element && target.closest('.maplibregl-marker, .offline-map-pin')) return
      closePlacePopup()
    })
    map.on('load', () => {
      if (requestId !== offlineMapRequest || offlineMapInstance !== map) return
      try { renderOfflineRoute(map) } catch (error) { console.warn('Offline-Route konnte nicht angezeigt werden', error) }
      // Add labels after the base style is loaded so an unsupported layer cannot blank the basemap.
      try {
        map.addLayer({
          id: 'offline-street-names', type: 'symbol', source: 'basemap',
          'source-layer': 'roads', minzoom: 13,
          filter: ['has', 'name'],
          layout: {
            'symbol-placement': 'line',
            'text-field': ['get', 'name'],
            'text-font': ['Noto Sans Regular'],
            'text-size': 12,
            'text-padding': 3
          },
          paint: { 'text-color': '#52605c', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }
        })
      } catch (error) { console.warn('Offline-Straßenbeschriftung konnte nicht aktiviert werden', error) }
      for (const p of [...places.value, ...activities.value]) {
        if (p.latitude == null || p.longitude == null) continue
        const lat = Number(p.latitude), lng = Number(p.longitude)
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
        const pin = document.createElement('button')
        pin.type = 'button'
        pin.className = 'offline-map-pin'
        pin.textContent = 'category' in p && p.category === 'hotel' ? '🏨' : 'category' in p && p.category === 'parking' ? '🅿' : activities.value.includes(p as Activity) ? '🎟️' : '📍'
        pin.title = p.name
        pin.setAttribute('aria-label', 'Details zu ' + p.name + ' anzeigen')
        pin.addEventListener('pointerdown', event => event.stopPropagation())
        pin.addEventListener('click', (event: MouseEvent) => {
          event.stopPropagation()
          pauseMapLocationFollow()
          if (activities.value.includes(p as Activity)) {
            closePlacePopup()
            activeActivity.value = p as Activity
          } else {
            const place = p as TripPlace
            closePlacePopup()
            initializingPlaceTime = true
            popupDay.value = place.planned_day || ''
            popupStart.value = place.start_time?.slice(0, 5) || ''
            popupEnd.value = place.end_time?.slice(0, 5) || ''
            resetPlaceTimeDrafts()
            activePlace.value = place
            selectedPlaceId.value = place.id
            initializingPlaceTime = false
          }
        })
        new maplibre.Marker({ element: pin }).setLngLat([lng, lat]).addTo(map)
        offlinePins.push({ element: pin, id: p.id, activity: activities.value.includes(p as Activity) })
      }
      syncOfflinePinVisibility()
      map.resize()
      if (userLocation.value) {
        updateOfflineLocationMarker(userLocation.value)
        if (normalMapFollowing.value && gpsFixFresh(gpsLastFixAt.value, Date.now())) followMapGps(userLocation.value, true)
      }
      if (nearbyMapActive.value && !normalMapFollowing.value) fitAllPlaces()
    })
    offlineStatus.value = 'Gespeicherte Karte wird angezeigt.'
  } catch (e) {
    if (requestId !== offlineMapRequest) return
    hideOfflineMap()
    offlineError.value = e instanceof Error ? e.message : 'Offline-Karte konnte nicht geöffnet werden.'
  }
}
function handleOfflineConnectivity() {
  const wasOnline = offlineNetworkOnline.value
  offlineNetworkOnline.value = navigator.onLine
  if (navigator.onLine) {
    if (offlineVisible.value || !wasOnline) {
      hideOfflineMap()
      if (normalMapFollowing.value && userLocation.value && gpsFixFresh(gpsLastFixAt.value, Date.now())) followMapGps(userLocation.value, true)
    }
    void syncStopTravelModes()
    if (!wasOnline) { handleRealtimeResume(); void calculateIndependentLegs(); void loadTripWeather(); if (routeVisible.value) void showWalkingRoute() }
    if (offlineReady.value && offlineRouteDayStatus.value.some(day => day.count >= 2 && !day.ready) && !offlineRoutesBusy.value && !offlineBusy.value) void prepareOfflineDayRoutes(true)
  } else {
    ++weatherRequestId
    weatherLoading.value = false
    if (weatherForecast.value) weatherFromCache.value = true
    else restoreCachedWeather()
    routeRequestId++
    routeBusy.value = false
    independentLegRequest++
    independentLegBusy.value = false
    if (offlineReady.value && !offlineMapInstance) void showOfflineMap()
  }
}
watch(offlineReady, () => { handleOfflineConnectivity() })
function hideOfflineMap() {
  offlineMapRequest++
  offlineVisible.value = false
  offlineLocationMarker?.remove()
  offlineLocationMarker = null
  offlineMapInstance?.remove()
  offlineMapInstance = null
  offlinePins.length = 0
}

const offlineToast = ref('')
let offlineToastTimer: ReturnType<typeof setTimeout> | null = null
function showOfflineToast(message: string) {
  offlineToast.value = message
  if (offlineToastTimer) clearTimeout(offlineToastTimer)
  offlineToastTimer = setTimeout(() => { offlineToast.value = ''; offlineToastTimer = null }, 4500)
}
const offlineBusy = ref(false)
let offlinePreparationPaused = false
const offlineFullUpdateBusy = ref(false)
const offlineCacheDisabled = ref(false)
function offlineDisabledKey(id: string) { return 'travel-planner-v3-offline-disabled:' + auth.user?.id + ':' + id }
watch(() => [auth.user?.id, trips.currentTrip?.id] as const, ([user, id]) => {
  try { offlineCacheDisabled.value = !!user && !!id && localStorage.getItem(offlineDisabledKey(id)) === '1' }
  catch { offlineCacheDisabled.value = false }
}, { immediate: true, flush: 'sync' })
const offlineStatus = ref('')
const offlineError = ref('')
async function offlineDb() {
  return await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('travel-planner-v3-maps', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('packages')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function offlinePackage(id: string, blob?: Blob | null, coverage?: MapCoverage) {
  const db = await offlineDb()
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('packages', blob === undefined ? 'readonly' : 'readwrite')
      const store = tx.objectStore('packages')
      const request = blob === undefined ? store.get(id) : blob === null ? store.delete(id) : store.put(blob, id)
      if (blob !== undefined) {
        if (blob !== null && coverage) store.put(coverage, id + ':coverage')
        else store.delete(id + ':coverage')
      }
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error || new Error('Lokale Speicherung abgebrochen.'))
      tx.onerror = () => reject(tx.error || request.error)
      request.onerror = () => reject(request.error)
    })
  } finally { db.close() }
}
watch(() => trips.currentTrip?.id, async id => {
  offlineReady.value = false
  if (id) try { const saved = await offlinePackage(id); if (trips.currentTrip?.id === id && !offlinePreparationPaused) offlineReady.value = saved instanceof Blob && saved.size > 0 } catch { /* storage unavailable */ }
}, { immediate: true })
async function removeOfflinePackage() {
  const id = trips.currentTrip?.id
  if (!id) return
  offlineBusy.value = true
  offlineError.value = ''
  try {
    await offlinePackage(id, null)
    await removeCrest(id)
    destinationCrestUrl.value = ''
    offlineReady.value = false
    offlineStatus.value = 'Kartenpaket entfernt.'
  } catch (e) { offlineError.value = e instanceof Error ? e.message : 'Entfernen fehlgeschlagen.' }
  finally { offlineBusy.value = false }
}
async function prepareOfflinePackage() {
  const trip = trips.currentTrip
  if (!trip || offlineBusy.value || offlinePreparationPaused || offlineCacheDisabled.value) return
  offlineError.value = ''
  if (!navigator.onLine) { offlineError.value = 'Internetverbindung erforderlich.'; return }
  const coords = [...places.value, ...activities.value]
    .filter(p => validCoordinates(p.latitude,p.longitude))
    .map(p => ({ lat: Number(p.latitude), lon: Number(p.longitude) }))
  if (!coords.length) { offlineError.value = 'Bitte zuerst einen Ort hinzufügen.'; return }
  const latitudes = coords.map(p => p.lat), longitudes = coords.map(p => p.lon)
  const minLat = Math.min(...latitudes), maxLat = Math.max(...latitudes)
  const minLon = Math.min(...longitudes), maxLon = Math.max(...longitudes)
  offlineBusy.value = true
  try {
    const requested: MapCoverage = {
      min_lat: Math.max(-90, minLat - Math.max(.02, (maxLat - minLat) * .18)),
      max_lat: Math.min(90, maxLat + Math.max(.02, (maxLat - minLat) * .18)),
      min_lon: Math.max(-180, minLon - Math.max(.025, (maxLon - minLon) * .18)),
      max_lon: Math.min(180, maxLon + Math.max(.025, (maxLon - minLon) * .18)),
      max_zoom: 15
    }
    const current = () => !offlinePreparationPaused && navigator.onLine && trips.currentTrip?.id === trip.id
    // Keep the existing blob and coverage together, and never discard it on errors.
    const [local, localCoverage] = await Promise.all([offlinePackage(trip.id), offlinePackage(trip.id + ':coverage')])
    if (!current()) return
    if (local instanceof Blob && local.size > 0 && coversMap(localCoverage, requested)) {
      offlineReady.value = true
      offlineStatus.value = 'Vorhandene Offline-Karte deckt den Reisebereich ab.'
      await cacheOfflineMapGlyphs()
      return
    }
    offlineStatus.value = 'Vorhandene Karten und Aufträge werden geprüft …'
    const { data: jobs, error: jobsError } = await supabase.from('offline_map_jobs')
      .select('id,status,map_url,error_message,min_lat,max_lat,min_lon,max_lon,max_zoom,created_at,started_at,completed_at')
      .eq('trip_id', trip.id)
      .in('status', ['ready', 'queued', 'processing'])
      .lte('min_lat', requested.min_lat).gte('max_lat', requested.max_lat)
      .lte('min_lon', requested.min_lon).gte('max_lon', requested.max_lon)
      .gte('max_zoom', requested.max_zoom)
      .order('created_at', { ascending: false }).limit(100)
    if (jobsError) throw jobsError
    if (!current()) return
    const candidates = chooseMapJobs((jobs ?? []) as OfflineMapJob[], requested, Date.now())
    let jobId = candidates.active?.id || ''
    let completedJob: OfflineMapJob | undefined
    let mapPath = ''
    let downloaded: Blob | undefined
    // Try existing ready maps first. Only the server reservation may decide
    // whether an existing job is missing its storage object.
    for (const candidate of candidates.ready) {
      if (!current()) return
      offlineStatus.value = 'Vorhandene Offline-Karte wird heruntergeladen …'
      const result = await supabase.storage.from('offline-maps').download(candidate.map_url!)
      if (!current()) return
      if (!result.error && result.data && result.data.size > 0) {
        completedJob = candidate
        downloaded = result.data
        mapPath = candidate.map_url!
        break
      }
    }
    // Server reservation checks actual storage existence; if a ready row points to
    // a missing object, let the server decide instead of blocking forever.
    const reserveMap = async () => {
      offlineStatus.value = 'Kartenauftrag wird geprüft …'
      const { data, error } = await supabase.functions.invoke('prepare-offline-map', { body: {
        trip_id: trip.id, destination: trip.destination || trip.name, ...requested,
      } })
      if (error) throw error
      if (!data?.job_id) throw new Error(data?.error || 'Kein Kartenauftrag zurückgegeben.')
      return String(data.job_id)
    }
    if (!downloaded && !jobId) {
      jobId = await reserveMap()
    } else if (!downloaded) {
      offlineStatus.value = 'Vorhandener Kartenauftrag wird weiterverwendet …'
    }
    const started = Date.now()
    let checkedAgain = false
    while (!downloaded && !mapPath && current() && Date.now() - started < 25 * 60 * 1000) {
      const result = await supabase.from('offline_map_jobs').select('id,status,map_url,error_message,min_lat,max_lat,min_lon,max_lon,max_zoom,created_at,started_at,completed_at').eq('id', jobId).eq('trip_id', trip.id).single()
      if (result.error) throw result.error
      if (result.data?.status === 'failed') throw new Error(result.data.error_message || 'Kartenerstellung fehlgeschlagen.')
      if (result.data?.status === 'ready') {
        if (!coversMap(result.data, requested)) {
          // Recheck through the atomic reservation once, never bypass the server
          // or repeatedly dispatch for the same coverage.
          console.warn('Offline map coverage mismatch', { jobId, requested, returned: result.data })
          if (!checkedAgain) {
            checkedAgain = true
            const nextId = await reserveMap()
            if (nextId !== jobId) { jobId = nextId; continue }
          }
          throw new Error('Kartenauftrag deckt den benötigten Reisebereich nicht ab. Auftrags-ID: ' + jobId)
        }
        completedJob = result.data as OfflineMapJob
        mapPath = result.data.map_url || ''
        break
      }
      offlineStatus.value = result.data?.status === 'processing' ? 'Offline-Karte wird erstellt …' : 'Kartenauftrag wartet …'
      await new Promise(resolve => window.setTimeout(resolve, 1500))
    }
    if (offlinePreparationPaused) return
    if (!navigator.onLine) throw new Error('Karten-Download unterbrochen. Vorhandenes Paket bleibt erhalten.')
    if (trips.currentTrip?.id !== trip.id) return
    if (!mapPath) throw new Error('Kein Kartenpaket verfügbar oder Zeitlimit überschritten.')
    if (!downloaded) {
      offlineStatus.value = 'Kartenpaket wird heruntergeladen …'
      const result = await supabase.storage.from('offline-maps').download(mapPath)
      if (result.error || !result.data || result.data.size === 0) throw result.error || new Error('Download fehlgeschlagen.')
      downloaded = result.data
    }
    if (!current()) return
    if (!completedJob || !coversMap(completedJob, requested)) throw new Error('Kartengrenzen konnten nicht bestätigt werden.')
    const { min_lat, max_lat, min_lon, max_lon, max_zoom } = completedJob
    await offlinePackage(trip.id, downloaded, { min_lat, max_lat, min_lon, max_lon, max_zoom })
    if (offlinePreparationPaused || trips.currentTrip?.id !== trip.id) return
    offlineReady.value = true
    offlineStatus.value = 'Kartenpaket gespeichert (' + (downloaded.size / 1048576).toFixed(1) + ' MB). Kartenschriften werden zwischengespeichert …'
    const glyphs = await cacheOfflineMapGlyphs()
    offlineStatus.value = 'Kartenpaket gespeichert (' + (downloaded.size / 1048576).toFixed(1) + ' MB). Schriftdateien vorgemerkt: ' + glyphs.stored + '/' + glyphs.total + '.'

  } catch (e) { offlineError.value = e instanceof Error ? e.message : 'Kartenerstellung fehlgeschlagen.' }
  finally { offlineBusy.value = false }
}

async function updateOfflineData() {
  if (offlineBusy.value || offlineRoutesBusy.value || offlineFullUpdateBusy.value || !navigator.onLine) return
  const id = trips.currentTrip?.id
  if (!id) return
  offlineFullUpdateBusy.value = true
  try {
    if (offlineCacheDisabled.value) {
      localStorage.removeItem(offlineDisabledKey(id))
      offlineCacheDisabled.value = false
    }
    await prepareOfflinePackage()
    if (offlinePreparationPaused) return
    saveTripSnapshot()
    await prepareDestinationCrest()
    if (offlinePreparationPaused) return
    await loadTripWeather()
    await prepareOfflineDayRoutes(true)
    if (offlinePreparationPaused) return
    offlineStatus.value = offlineRoutesProgress.value
    const count = offlineRouteModeCounts.value
    if (offlineReady.value) showOfflineToast('Offline-Daten verfügbar · Fuß ' + count.walking + ', Kombi ' + count.auto + ', ÖPNV ' + count.transit + ' Routen gespeichert')
  } catch (error) { offlineError.value = error instanceof Error ? error.message : 'Offline-Vorbereitung fehlgeschlagen.' }
  finally { offlineFullUpdateBusy.value = false }
}
async function removeAllOfflineData() {
  const id = trips.currentTrip?.id, userId = auth.user?.id
  if (!id || !userId || offlineBusy.value || offlineRoutesBusy.value || offlineFullUpdateBusy.value) return
  if (!confirm('Alle vorbereiteten Offline-Daten dieser Reise auf diesem Gerät entfernen? Online-Reisedaten und Backups bleiben erhalten. Automatische Offline-Vorbereitung wird bis zur nächsten manuellen Vorbereitung pausiert.')) return
  offlineBusy.value = true
  offlineError.value = ''
  offlineStatus.value = ''
  try {
    localStorage.setItem(offlineDisabledKey(id), '1')
    offlineCacheDisabled.value = true
    ++weatherRequestId
    weatherLoading.value = false
    await offlinePackage(id, null)
    offlineReady.value = false
    hideOfflineMap()
    localStorage.removeItem(snapshotKey(id))
    localStorage.removeItem(weatherCacheKey(id))
    localStorage.removeItem(offlineRouteStorageKey(id))
    offlineSnapshotTime.value = ''
    offlineSnapshotError.value = ''
    offlineRoutesRevision.value++
    if (weatherFromCache.value) { weatherForecast.value = null; weatherSavedAt.value = ''; weatherFromCache.value = false }
    await removeCrest(id)
    await clearCachedBookingFiles(userId,id)
    destinationCrestUrl.value = ''
    offlineStatus.value = 'Vorbereitete Offline-Daten dieser Reise entfernt. Online-Daten bleiben erhalten.'
  } catch (error) { offlineError.value = 'Offline-Daten konnten nicht vollständig entfernt werden: ' + (error instanceof Error ? error.message : String(error)) }
  finally { offlineBusy.value = false }
}

const backupExporting = ref(false)
const backupExportError = ref('')
const backupExportMessage = ref('')
async function exportTripBackup() {
  const trip = trips.currentTrip
  if (!trip || backupExporting.value) return
  backupExporting.value = true
  backupExportError.value = ''
  backupExportMessage.value = ''
  try {
    const [tripResult, daysResult, relationsResult, tryResult, activityResult, connectionResult] = await Promise.all([
      supabase.from('trips').select('*').eq('id', trip.id).single(),
      supabase.from('trip_days').select('*').eq('trip_id', trip.id).order('day_date'),
      supabase.from('trip_places').select('*').eq('trip_id', trip.id),
      supabase.from('trip_try_items').select('*').eq('trip_id', trip.id).order('created_at'),
      supabase.from('trip_activities').select('*').eq('trip_id', trip.id).order('planned_order'),
      supabase.from('trip_connections').select('*').eq('trip_id', trip.id),
    ])
    for (const result of [tripResult, daysResult, relationsResult, tryResult, activityResult, connectionResult]) {
      if (result.error) throw result.error
    }
    const ids = [...new Set((relationsResult.data || []).map(row => row.place_id).filter((id): id is string => typeof id === 'string'))]
    let dbPlaces: Record<string, unknown>[] = []
    if (ids.length) {
      const result = await supabase.from('places').select('*').in('id', ids).order('name')
      if (result.error) throw result.error
      dbPlaces = result.data || []
    }
    const payload = {
      app: 'Travel Planner',
      backupVersion: 2,
      backupType: 'supabase-trip',
      appVersion: '3',
      exportedAt: new Date().toISOString(),
      supabase: {
        trip: tripResult.data,
        tripDays: daysResult.data || [],
        tripPlaces: relationsResult.data || [],
        places: dbPlaces,
        tryItems: tryResult.data || [],
        activities: activityResult.data || [],
        connections: connectionResult.data || [],
      },
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    try {
      const link = document.createElement('a')
      link.href = url
      const safeName = (trip.name || 'reise').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'reise'
      link.download = safeName + '-backup-' + new Date().toISOString().slice(0, 10) + '.json'
      document.body.appendChild(link)
      link.click()
      link.remove()
    } finally { window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
    backupExportMessage.value = 'Backup erstellt: ' + dbPlaces.length + ' Orte, ' + (tryResult.data || []).length + ' Probierlisten-Einträge.'
  } catch (cause) {
    backupExportError.value = cause instanceof Error ? cause.message : 'Backup konnte nicht erstellt werden.'
  } finally { backupExporting.value = false }
}

type TryItem = { id: string; trip_id: string; name: string; category: string; note: string | null; tried: boolean; created_at?: string }
const tryItems = ref<TryItem[]>([])
const tryListExpanded = ref(false)
const tryLoading = ref(false)
const trySaving = ref(false)
const tryError = ref('')
const tryEditingId = ref<string | null>(null)
const tryFormOpen = ref(false)
const tryName = ref('')
const tryCategory = ref('food')
const tryNote = ref('')
const tryTried = ref(false)
const tryCompletedCount = computed(() => tryItems.value.filter(item => item.tried).length)
async function loadTryItems() {
  const trip = trips.currentTrip
  if (!trip) return
  tryLoading.value = true
  try {
    const { data, error } = await supabase.from('trip_try_items').select('id,trip_id,name,category,note,tried,created_at').eq('trip_id', trip.id).order('created_at', { ascending: true })
    if (error) throw error
    tryItems.value = (data || []) as TryItem[]
    tryError.value = ''
  } catch (cause) {
    tryError.value = cause instanceof Error ? cause.message : 'Probierliste konnte nicht geladen werden.'
  } finally { tryLoading.value = false }
}
function editTryItem(item?: TryItem) {
  if (!trips.canEditContent) return
  tryEditingId.value = item?.id || null
  tryName.value = item?.name || ''
  tryCategory.value = item?.category || 'food'
  tryNote.value = item?.note || ''
  tryTried.value = Boolean(item?.tried)
  tryError.value = ''
  tryFormOpen.value = true
}
async function saveTryItem() {
  const trip = trips.currentTrip
  const name = tryName.value.trim()
  if (!trip || !trips.canEditContent || !name || trySaving.value) return
  trySaving.value = true
  tryError.value = ''
  const payload = { name, category: tryCategory.value, note: tryNote.value.trim() || null, tried: tryTried.value, updated_at: new Date().toISOString() }
  try {
    const result = tryEditingId.value
      ? await supabase.from('trip_try_items').update(payload).eq('id', tryEditingId.value).eq('trip_id', trip.id)
      : await supabase.from('trip_try_items').insert({ ...payload, trip_id: trip.id })
    if (result.error) throw result.error
    tryFormOpen.value = false
    await loadTryItems()
  } catch (cause) { tryError.value = cause instanceof Error ? cause.message : 'Eintrag konnte nicht gespeichert werden.' }
  finally { trySaving.value = false }
}
async function setTryItemTried(item: TryItem, tried: boolean) {
  const trip = trips.currentTrip
  if (!trip || !trips.canEditContent) return
  const previous = item.tried
  item.tried = tried
  const { error } = await supabase.from('trip_try_items').update({ tried, updated_at: new Date().toISOString() }).eq('id', item.id).eq('trip_id', trip.id)
  if (error) { item.tried = previous; tryError.value = error.message }
}
async function deleteTryItem() {
  const trip = trips.currentTrip
  if (!trip || !trips.canEditContent || !tryEditingId.value || !window.confirm('Eintrag wirklich löschen?')) return
  trySaving.value = true
  const { error } = await supabase.from('trip_try_items').delete().eq('id', tryEditingId.value).eq('trip_id', trip.id)
  trySaving.value = false
  if (error) { tryError.value = error.message; return }
  tryFormOpen.value = false
  await loadTryItems()
}

type WeatherForecast = { timezone?: string; current?: { time?: string; temperature_2m?: number; apparent_temperature?: number; weather_code?: number; wind_speed_10m?: number }; hourly?: { time?: string[]; temperature_2m?: number[]; apparent_temperature?: number[]; precipitation_probability?: number[]; weather_code?: number[]; wind_speed_10m?: number[] }; daily?: { time?: string[]; weather_code?: number[]; temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[] } }
const weatherForecast = ref<WeatherForecast | null>(null)
const weatherLoading = ref(false)
const weatherError = ref('')
let weatherRequestId = 0
const weatherSavedAt = ref('')
const weatherFromCache = ref(false)
function weatherCacheKey(tripId: string) { return 'travel-planner-v3-weather:' + auth.user?.id + ':' + tripId }
function restoreCachedWeather(): boolean {
  const trip = trips.currentTrip
  if (!trip || !auth.user || offlineCacheDisabled.value) return false
  try {
    const cached = JSON.parse(localStorage.getItem(weatherCacheKey(trip.id)) || 'null')
    if (!cached || cached.destination !== trip.destination || !Number.isFinite(Date.parse(cached.savedAt)) ||
        !Array.isArray(cached.data?.daily?.time) || !Array.isArray(cached.data?.hourly?.time)) return false
    weatherForecast.value = cached.data
    weatherSavedAt.value = cached.savedAt
    weatherFromCache.value = true
    return true
  } catch { return false }
}
function weatherIcon(code: number | undefined): string {
  if (code === 0) return '☀️'
  if (code === 1 || code === 2) return '🌤️'
  if (code === 3) return '☁️'
  if (code === 45 || code === 48) return '🌫️'
  if ([51,53,55,56,57].includes(code ?? -1)) return '🌦️'
  if ([61,63,65,66,67,80,81,82].includes(code ?? -1)) return '🌧️'
  if ([71,73,75,77,85,86].includes(code ?? -1)) return '🌨️'
  if ([95,96,99].includes(code ?? -1)) return '⛈️'
  return '🌤️'
}
const currentWeather = computed(() => {
  const value = weatherForecast.value?.current
  if (!value || !Number.isFinite(value.temperature_2m)) return null
  return { ...value, icon: weatherIcon(value.weather_code) }
})
const dayWeatherPeriods = computed(() => [
  { label: 'Morgens', time: '09:00' },
  { label: 'Mittags', time: '13:00' },
  { label: 'Abends', time: '18:00' },
].flatMap(period => {
  const weather = stopWeather({ start_time: period.time, end_time: null })
  return weather && Number.isFinite(weather.temp) ? [{ ...weather, label: period.label }] : []
}))
const selectedDayWeather = computed(() => {
  const daily = weatherForecast.value?.daily
  const index = daily?.time?.indexOf(selectedDay.value) ?? -1
  if (index < 0) return null
  return { icon: weatherIcon(daily?.weather_code?.[index]), max: daily?.temperature_2m_max?.[index], min: daily?.temperature_2m_min?.[index], rain: daily?.precipitation_probability_max?.[index] }
})
function stopWeather(stop: { start_time: string | null; end_time: string | null }) {
  const time = stop.start_time || stop.end_time
  const hours = weatherForecast.value?.hourly
  if (!time || !hours?.time?.length || !/^([01]\d|2[0-3]):[0-5]\d/.test(time)) return null
  const target = selectedDay.value + 'T' + time.slice(0, 2) + ':00'
  const index = hours.time.indexOf(target)
  if (index < 0) return null
  return { time: time.slice(0, 5), icon: weatherIcon(hours.weather_code?.[index]), temp: hours.temperature_2m?.[index], rain: hours.precipitation_probability?.[index], feels: hours.apparent_temperature?.[index], wind: hours.wind_speed_10m?.[index] }
}
async function loadTripWeather() {
  const requestId = ++weatherRequestId
  const trip = trips.currentTrip
  if (!trip || !auth.user) return
  const userId = auth.user.id
  weatherLoading.value = false
  weatherError.value = ''
  if (!navigator.onLine) {
    if (!restoreCachedWeather()) weatherError.value = 'Offline keine gespeicherte Wettervorhersage verfügbar.'
    return
  }
  weatherLoading.value = true
  const current = () => requestId === weatherRequestId && trips.currentTrip?.id === trip.id && auth.user?.id === userId
  try {
    const params = new URLSearchParams({
      latitude: String(tripCenter.lat), longitude: String(tripCenter.lng),
      current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      hourly: 'temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m',
      timezone: 'auto', forecast_days: '16',
    })
    const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params)
    if (!response.ok) throw new Error('HTTP ' + response.status)
    const data = await response.json() as WeatherForecast
    if (!Array.isArray(data?.daily?.time) || !Array.isArray(data?.hourly?.time)) throw new Error('Ungültige Wetterdaten.')
    if (current()) {
      weatherForecast.value = data
      weatherSavedAt.value = new Date().toISOString()
      weatherFromCache.value = false
      if (!offlineCacheDisabled.value) try { localStorage.setItem(weatherCacheKey(trip.id), JSON.stringify({ destination: trip.destination, savedAt: weatherSavedAt.value, data })) } catch { /* Live forecast remains usable. */ }
    }
  } catch {
    if (current() && !restoreCachedWeather()) {
      weatherForecast.value = null
      weatherSavedAt.value = ''
      weatherFromCache.value = false
      weatherError.value = 'Wettervorhersage derzeit nicht verfügbar.'
    }
  } finally {
    if (requestId === weatherRequestId) weatherLoading.value = false
  }
}

type Activity = { completed?: boolean; status?: string | null; booking_url?: string | null; id: string; trip_day_id: string; name: string; start_time: string | null; end_time: string | null; meeting_place_name: string | null; note: string | null; planned_order: number | null; address: string | null; google_place_id: string | null; latitude: number | null; longitude: number | null }
const activities = ref<Activity[]>([])
const bookingTargets = computed<BookingTarget[]>(()=>[
  ...places.value.map(place=>({
    kind:'place' as const,id:place.id,name:place.name,label:(place.category==='hotel'?'Unterkunft: ':'Ort: ')+place.name,
    bookingKind:place.category==='hotel'?'hotel' as const:['culture','sight','museum','activity'].includes(place.category||'')?'activity' as const:undefined,
    date:place.category==='hotel'?place.stay_from:place.planned_day,dateEnd:place.category==='hotel'?place.stay_until:place.planned_day,
  })),
  ...activities.value.map(activity=>{
    const date=tripDays.value.find(day=>day.id===activity.trip_day_id)?.day_date||null
    return {kind:'activity' as const,id:activity.id,name:activity.name,label:'Aktivität: '+activity.name+(date?' · '+new Date(date+'T12:00:00').toLocaleDateString('de-DE'):''),bookingKind:'activity' as const,date}
  }),
  ...connections.value.map(connection=>({
    kind:'connection' as const,id:connection.id,label:'Verbindung: '+connection.origin+' → '+connection.destination+(connection.connection_number?' · '+connection.connection_number:'')+' · '+new Date(connection.departure_date+'T12:00:00').toLocaleDateString('de-DE')+' '+connection.departure_time.slice(0,5),
    name:connection.origin+' '+connection.destination,origin:connection.origin,destination:connection.destination,connectionNumber:connection.connection_number,
    bookingKind:connection.mode==='flight'?'flight' as const:connection.mode==='train'?'train' as const:'transfer' as const,date:connection.departure_date,dateEnd:connection.arrival_date,
  })),
])
const activityName = ref('')
const activityStart = ref('')
const activityEnd = ref('')
const activityStatus = ref<'planned' | 'booked'>('planned')
const activityNote = ref('')
const activityBookingUrl = ref('')
const activityMeeting = ref('')
const activityDayId = ref('')
const activityError = ref('')
const activitySaving = ref(false)
const activityCompletionUpdating = ref<string[]>([])
const activityCompletionError = ref('')
let activityCompletionRevision = 0
function activityCompletionUnavailable(activity: Activity) {
  if (typeof activity.completed !== 'boolean') return 'Abschlussstatus benötigt die Datenbankerweiterung.'
  if (!offlineNetworkOnline.value || offlineVisible.value) return 'Zum Speichern ist eine Internetverbindung erforderlich.'
  return ''
}
function canToggleActivityCompletion(activity: Activity) {
  return trips.canEditContent && !activityCompletionUnavailable(activity) && !activitySaving.value && !activityCompletionUpdating.value.includes(activity.id)
}
async function toggleActivityCompleted(activity: Activity) {
  const trip = trips.currentTrip
  if (!trip || !canToggleActivityCompletion(activity)) return
  const desired = !activity.completed
  const id = activity.id
  activityCompletionRevision++
  activityCompletionUpdating.value = [...activityCompletionUpdating.value, id]
  activityCompletionError.value = ''
  try {
    const { data, error } = await supabase.from('trip_activities').update({ completed: desired }).eq('id', id).eq('trip_id', trip.id).select('id,completed').maybeSingle()
    if (error || !data || data.completed !== desired) throw new Error(error?.message || 'Der Abschlussstatus konnte nicht bestätigt werden.')
    if (trips.currentTrip?.id !== trip.id || realtimeDisposed) return
    activityCompletionRevision++
    activities.value = activities.value.map(row => row.id === id ? { ...row, completed: desired } : row)
    if (activeActivity.value?.id === id) activeActivity.value = activities.value.find(row => row.id === id) || null
    saveTripSnapshot()
    syncOfflinePinVisibility()
    await refreshActivityMarkers()
  } catch (cause) {
    if (trips.currentTrip?.id === trip.id) activityCompletionError.value = cause instanceof Error ? cause.message : 'Abschlussstatus konnte nicht gespeichert werden.'
  } finally { activityCompletionUpdating.value = activityCompletionUpdating.value.filter(row => row !== id) }
}
watch(() => trips.currentTrip?.id, () => { activityCompletionError.value = '' })
const activityOpen = ref(false)
const editingActivityId = ref<string | null>(null)
async function deleteActivity() {
  const trip = trips.currentTrip
  if (!trip || !editingActivityId.value || !trips.canEditContent || !confirm('Aktivität wirklich löschen?')) return
  activitySaving.value = true
  try {
    const { error } = await supabase.from('trip_activities').delete().eq('id',editingActivityId.value).eq('trip_id',trip.id)
    if (error) throw error
    await loadActivities()
    activityOpen.value = false
  } catch (e) { activityError.value = e instanceof Error ? e.message : 'Löschen fehlgeschlagen.' }
  finally { activitySaving.value = false }
}
const activityPlaceHost = ref<HTMLElement | null>(null)
const activityPlaceError = ref('')
const activityAddress = ref('')
const activityGooglePlaceId = ref<string | null>(null)
const activityLatitude = ref<number | null>(null)
const activityLongitude = ref<number | null>(null)
async function openActivityDialog(activity?: Activity) {
  if (!trips.canEditContent || activityCompletionUpdating.value.length) return
  editingActivityId.value = activity?.id || null
  activityName.value = activity?.name || ''
  activityStart.value = activity?.start_time?.slice(0,5) || ''
  manualTimeDraft.activityStart = activityStart.value
  manualTimeInvalid.activityStart = false
  activityError.value = ''
  activityEnd.value = activity?.end_time?.slice(0,5) || ''
  activityStatus.value = activity?.status === 'booked' ? 'booked' : 'planned'
  activityNote.value = activity?.note || ''
  activityBookingUrl.value = activity?.booking_url || ''
  activityMeetingFromGoogle = activity?.meeting_place_name || ''
  activityMeeting.value = activityMeetingFromGoogle
  activityDayId.value = activity?.trip_day_id || selectedDayRecord.value?.id || tripDays.value[0]?.id || ''
  activityPlaceError.value = ''
  activityAddress.value = activity?.address || ''
  activityGooglePlaceId.value = activity?.google_place_id || null
  activityLatitude.value = activity?.latitude ?? null
  activityLongitude.value = activity?.longitude ?? null
  activityOpen.value = true
  await nextTick()
  const host = activityPlaceHost.value
  if (!host) return
  host.replaceChildren()
  try {
    await loadGoogleMaps()
    const { PlaceAutocompleteElement } = await getPlacesLibrary()
    const autocomplete = new PlaceAutocompleteElement({
      locationRestriction: { west: tripCenter.lng - 0.65, east: tripCenter.lng + 0.65, south: tripCenter.lat - 0.45, north: tripCenter.lat + 0.45 },
    })
    autocomplete.placeholder = 'Treffpunkt auf Google Maps suchen …'
    autocomplete.addEventListener('gmp-select', async event => {
      try {
        const prediction = event.placePrediction
        if (!prediction) return
        const place = prediction.toPlace()
        await place.fetchFields({ fields: ['id', 'displayName', 'formattedAddress', 'location'] })
        activityMeetingFromGoogle = place.displayName || place.formattedAddress || ''
        activityMeeting.value = activityMeetingFromGoogle
        activityAddress.value = place.formattedAddress || ''
        activityGooglePlaceId.value = place.id || null
        activityLatitude.value = place.location ? place.location.lat() : null
        activityLongitude.value = place.location ? place.location.lng() : null
        activityPlaceError.value = ''
      } catch (cause) {
        activityPlaceError.value = cause instanceof Error ? cause.message : 'Treffpunkt konnte nicht geladen werden.'
      }
    })
    host.appendChild(autocomplete)
  } catch (cause) {
    activityPlaceError.value = cause instanceof Error ? cause.message : 'Google-Suche nicht verfügbar. Treffpunkt manuell eingeben.'
  }
}
watch(activityMeeting, value => {
  if (activityGooglePlaceId.value && value !== activityMeetingFromGoogle) {
    activityGooglePlaceId.value = null
    activityLatitude.value = null
    activityLongitude.value = null
    activityAddress.value = ''
  }
})
let activityMeetingFromGoogle = ''
async function loadActivities() {
  const trip = trips.currentTrip
  if (!trip) return
  const revision = activityCompletionRevision
  const { data, error } = await supabase.from('trip_activities').select('*').eq('trip_id', trip.id).order('planned_order')
  if (error) throw error
  if (trips.currentTrip?.id !== trip.id || revision !== activityCompletionRevision || activityCompletionUpdating.value.length) { scheduleRealtimeRefresh(); return }
  activities.value = (data || []) as Activity[]
  syncOfflinePinVisibility()
  if (activeActivity.value) activeActivity.value = activities.value.find(item => item.id === activeActivity.value?.id) || null
  await refreshActivityMarkers()
}
async function createActivity() {
  const trip = trips.currentTrip
  if (!trip || !trips.canEditContent || activitySaving.value) return
  activitySaving.value = true
  activityError.value = ''
  try {
    if (!commitManualTime('activityStart', manualTimeDraft.activityStart)) throw new Error('Bitte eine gültige Beginnzeit eingeben (z. B. 11:30 Uhr).')
    const day = tripDays.value.find(d => d.id === activityDayId.value)
    if (!day || !activityName.value.trim() || !activityStart.value || !activityMeeting.value.trim()) throw new Error('Name, Tag, Beginn und Treffpunkt sind erforderlich.')
    if (activityEnd.value && activityEnd.value < activityStart.value) throw new Error('Das Ende darf nicht vor dem Beginn liegen.')
    const order = Math.max(0, ...places.value.filter(p => p.planned_day === day.day_date).map(p => p.planned_order || 0), ...activities.value.filter(a => a.trip_day_id === day.id).map(a => a.planned_order || 0)) + 1
    const payload = { trip_id: trip.id, trip_day_id: day.id, name: activityName.value.trim(), start_time: activityStart.value, end_time: activityEnd.value || null, note: activityNote.value.trim() || null, booking_url: activityBookingUrl.value.trim() || null, meeting_place_name: activityMeeting.value.trim(), address: activityAddress.value || null, google_place_id: activityGooglePlaceId.value, latitude: activityLatitude.value, longitude: activityLongitude.value, planned_order: editingActivityId.value ? activities.value.find(a => a.id === editingActivityId.value)?.planned_order || order : order, status: activityStatus.value }
    const request = editingActivityId.value ? supabase.from('trip_activities').update(payload).eq('id',editingActivityId.value).eq('trip_id',trip.id) : supabase.from('trip_activities').insert(payload)
    const { error } = await request
    if (error) throw error
    await loadActivities()
    activityOpen.value = false
    activityName.value = ''
    activityStart.value = ''
    activityMeeting.value = ''
  } catch (e) { activityError.value = e instanceof Error ? e.message : 'Aktivität konnte nicht gespeichert werden.' }
  finally { activitySaving.value = false }
}
const loading = ref(true)
const error = ref('')
const mapHost = ref<HTMLElement | null>(null)
const selectedCategory = ref('all')
const unvisitedOnly = ref(false)
const localOnly = ref(false)
const selectedDay = ref('unplanned')
const dayPlanSaving = ref(false)
const dayPlanError = ref('')
const selectedDayRecord = computed(() => tripDays.value.find(day => day.day_date === selectedDay.value))
const dayConnections = computed(() => connectionsForDay(connections.value,selectedDay.value))
function openConnectionOverview() { openWorkspaceTab('tools'); openMoreSection('connections') }
const stopTravelModes = ref<Record<string,StopTravelMode>>({})
function stopModeStorageKey(tripId: string) { return 'travelPlanner:trip:' + tripId + ':stopTravelModesV2' }
function loadStopTravelModes() {
  const id = trips.currentTrip?.id
  if (!id) { stopTravelModes.value = {}; return }
  try {
    const data = JSON.parse(localStorage.getItem(stopModeStorageKey(id)) || '{}')
    stopTravelModes.value = data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  } catch { stopTravelModes.value = {} }
}
function stopTravelMode(stopId: string): StopTravelMode {
  const mode = stopTravelModes.value[stopId]
  return mode === 'walk' || mode === 'transit' || mode === 'car' ? mode : 'auto'
}
let stopModeLoadVersion = 0
let stopModeWrites = 0
const stopModeSaving = ref<Record<string, boolean>>({})
const stopModeErrors = ref<Record<string, string>>({})
async function syncStopTravelModes() {
  const id = trips.currentTrip?.id
  if (!id || !navigator.onLine || stopModeWrites) return
  const version = ++stopModeLoadVersion
  const next = await readStopTravelModes(id)
  if (version !== stopModeLoadVersion || trips.currentTrip?.id !== id || stopModeWrites || !next) return
  if (JSON.stringify(next) === JSON.stringify(stopTravelModes.value)) return
  if (dayStops.value.some(stop => (next[stop.id] || 'auto') !== stopTravelMode(stop.id))) invalidateIndependentLegResults()
  stopTravelModes.value = next
  try { localStorage.setItem(stopModeStorageKey(id), JSON.stringify(next)) } catch { /* remote data remains available */ }
  clearRouteCache()
  if (routeVisible.value && !offlineVisible.value) void showWalkingRoute()
}
async function setStopTravelMode(stopId: string, select: HTMLSelectElement) {
  await changeStopTravelMode(stopId,select.value as StopTravelMode,()=>{select.value=stopTravelMode(stopId)})
}
async function changeStopTravelMode(stopId:string,mode:StopTravelMode,reset:()=>void=()=>{}) {
  const id = trips.currentTrip?.id
  if (!id || !trips.canEditContent || stopModeSaving.value[stopId]) { reset(); return }
  if (!navigator.onLine) { stopModeErrors.value = { ...stopModeErrors.value, [stopId]: 'Verkehrsmittel können nur online geändert werden.' }; reset(); return }
  if (!['auto','walk','transit','car'].includes(mode)) { reset(); return }
  ++stopModeLoadVersion
  stopModeWrites++
  stopModeSaving.value = { ...stopModeSaving.value, [stopId]: true }
  stopModeErrors.value = { ...stopModeErrors.value, [stopId]: '' }
  try {
    await writeStopTravelMode(id, stopId, mode)
    if (trips.currentTrip?.id !== id) return
    if (stopTravelMode(stopId) !== mode) {
      if (dayStops.value.some(stop => stop.id === stopId)) invalidateIndependentLegResults()
      stopTravelModes.value = { ...stopTravelModes.value, [stopId]: mode }
      clearRouteCache()
      if (routeVisible.value && navigator.onLine && !offlineVisible.value) void showWalkingRoute()
      else if (routeVisible.value && offlineMapInstance) renderOfflineRoute(offlineMapInstance)
    }
    try { localStorage.setItem(stopModeStorageKey(id),JSON.stringify(stopTravelModes.value)) }
    catch { stopModeErrors.value = { ...stopModeErrors.value, [stopId]: 'Verkehrsmittel gespeichert, lokaler Cache nicht verfügbar.' } }
  } catch (error) {
    if (trips.currentTrip?.id === id) {
      reset()
      stopModeErrors.value = { ...stopModeErrors.value, [stopId]: 'Verkehrsmittel konnte nicht gespeichert werden: ' + (error instanceof Error ? error.message : String(error)) }
    }
  } finally {
    stopModeWrites--
    stopModeSaving.value = { ...stopModeSaving.value, [stopId]: false }
    if (!stopModeWrites && trips.currentTrip?.id === id) scheduleRealtimeRefresh()
  }
}
watch(() => trips.currentTrip?.id, loadStopTravelModes, { immediate: true })
type DayStop = { id: string; name: string; start_time: string | null; end_time: string | null; planned_order: number | null; kind: 'place' | 'activity'; place?: TripPlace; activity?: Activity; directCoordinates?: RoutePoint }
const dayStops = computed<DayStop[]>(() => {
  const ps: DayStop[] = places.value.filter(p => p.category !== 'hotel' && p.planned_day === selectedDay.value).map(p => ({ id: 'place:' + p.id, name: p.name, start_time: p.start_time, end_time: p.end_time, planned_order: p.planned_order, kind: 'place', place: p }))
  const as: DayStop[] = activities.value.filter(a => a.trip_day_id === selectedDayRecord.value?.id).map(a => ({ id: 'activity:' + a.id, name: a.name, start_time: a.start_time, end_time: a.end_time, planned_order: a.planned_order, kind: 'activity', activity: a }))
  return [...ps,...as].sort((a,b) => (a.planned_order || 999999) - (b.planned_order || 999999) || a.name.localeCompare(b.name,'de'))
})
function stopCompleted(stop: DayStop | undefined | null) { return !!(stop?.place?.visited || stop?.activity?.completed) }
const remainingDayStops = computed(() => dayStops.value.filter(stop => !stopCompleted(stop)))
const activeRouteStops = computed(() => activeTab.value === 'today' ? remainingDayStops.value : dayStops.value)
const todayCompletedCount = computed(() => dayStops.value.filter(stopCompleted).length)
const tripOverview = computed(() => {
  const all = places.value.filter(p => p.category !== 'hotel')
  const planned = all.filter(p => !!p.planned_day)
  const visited = planned.filter(p => p.visited).length + activities.value.filter(a => a.completed).length
  const daily = weatherForecast.value?.daily
  const days = [...tripDays.value].sort((a,b) => a.day_date.localeCompare(b.day_date)).map(day => {
    const ps = planned.filter(p => p.planned_day === day.day_date)
    const acts = activities.value.filter(a => a.trip_day_id === day.id)
    const stops = offlineDayStops(day.day_date)
    const minutes = (clock: string | null | undefined) => clock && /^\d{2}:\d{2}/.test(clock) ? Number(clock.slice(0,2))*60 + Number(clock.slice(3,5)) : null
    const saved = currentOfflineRoute(day.day_date,'auto')
    const keys = savedRouteKeys(day.day_date)
    let status: 'ok' | 'tight' | 'conflict' | 'unknown' = 'unknown'
    let checked = 0, tight = ps.some(p => plannedOpeningCheck(p.opening_hours,day.day_date,p.start_time,p.end_time).kind === 'warning'), conflict = false
    for (let i=1;i<stops.length;i++) {
      const from = stops[i-1]!, to = stops[i]!
      const end = minutes(from.end), start = minutes(to.start)
      if (end === null || start === null) continue
      if (start < end) { conflict = true; continue }
      const index = savedLegIndex(keys,from.id,to.id)
      const metric = day.day_date === selectedDay.value ? plannedLegMetric(to.id) || saved?.metrics?.[index] : saved?.metrics?.[index]
      if (!metric) continue
      checked++
      const buffer = start-end-metric.durationMillis/60000
      if (buffer < 0) conflict = true
      else if (buffer < todaySafetyMinutes.value) tight = true
    }
    if (conflict) status = 'conflict'
    else if (tight) status = 'tight'
    else if (stops.length > 1 && checked === stops.length-1) status = 'ok'
    const wi = daily?.time?.indexOf(day.day_date) ?? -1
    return { date: day.day_date, places: ps.length, activities: acts.length, visited: ps.filter(p => p.visited).length + acts.filter(a => a.completed).length, status, weather: wi >= 0 ? weatherIcon(daily?.weather_code?.[wi])+' '+(daily?.temperature_2m_max?.[wi] ?? '–')+' °C' : '–' }
  })
  return { planned: planned.length, unplanned: all.length-planned.length, activities: activities.value.length, visited, percent: planned.length + activities.value.length ? Math.round(visited/(planned.length + activities.value.length)*100) : 0, days }
})
function selectOverviewDay(date: string) {
  selectedDay.value = date
  lastPlanDay = date
}
const openingClockTick = ref(0)
const localToday = computed(() => { void openingClockTick.value; return localTripDate(new Date(), transitTimeZone()) })
const todayPreview = computed(() => selectedDay.value !== localToday.value)
const todayRecommendation = computed(() => {
  void openingClockTick.value
  const stops = remainingDayStops.value
  const [hours, mins] = transitClock(new Date()).split(':').map(Number)
  const minutes = (hours ?? 0) * 60 + (mins ?? 0)
  const parse = (value: string | null) => { const match = value?.match(/^(\d{1,2}):(\d{2})/); return match ? Number(match[1]) * 60 + Number(match[2]) : null }
  const candidates = stops.filter(stop => {
    if (stop.place) return true
    if (todayPreview.value) return true
    const end = parse(stop.end_time), start = parse(stop.start_time)
    return end !== null ? end >= minutes - 10 : start !== null ? start >= minutes - 30 : true
  })
  const urgent = !todayPreview.value ? candidates.find(stop => {
    if (!stop.activity) return false
    const start = parse(stop.start_time), end = parse(stop.end_time)
    return start !== null && start - minutes <= 45 && (end === null || end >= minutes - 10)
  }) : null
  const stop = urgent || (!todayPreview.value ? candidates.find(item => item.activity || (item.place && openingDetail(item.place.opening_hours, trips.currentTrip?.destination).status !== 'closed')) : null) || candidates[0] || stops[0] || null
  if (!stop) return { stop: null as DayStop | null, status: '', tone: 'info' }
  const start = parse(stop.start_time), end = parse(stop.end_time)
  if (todayPreview.value) return { stop, status: stop.start_time ? 'Geplant für ' + stop.start_time.slice(0, 5) + ' Uhr' : 'Erster Programmpunkt', tone: 'info' }
  if (stop.activity && (end !== null ? end < minutes : start !== null && start < minutes - 30)) return { stop, status: 'Terminzeit vorbei · noch offen', tone: 'warning' }
  if (stop.activity && start !== null && start <= minutes && (end === null || end >= minutes)) return { stop, status: 'Jetzt · Termin läuft', tone: 'urgent' }
  if (start !== null) {
    const delta = start - minutes
    if (delta > 0 && delta <= 90) return { stop, status: 'In ' + delta + ' Min. geplant', tone: delta <= 30 ? 'urgent' : 'info' }
    if (delta > 90) return { stop, status: 'Um ' + stop.start_time?.slice(0, 5) + ' Uhr geplant', tone: 'info' }
    if (delta <= 0 && stop.place) return { stop, status: 'Seit ' + Math.abs(delta) + ' Min. geplant', tone: delta === 0 ? 'urgent' : 'warning' }
  }
  return { stop, status: stop.activity ? 'Nächster Termin' : 'Nächster offener Stopp', tone: 'info' }
})
const todayNextStop = computed(() => todayRecommendation.value.stop)
const todayOpeningLabel = computed(() => {
  void openingClockTick.value
  const place = todayNextStop.value?.place
  return place ? openingDetail(place.opening_hours, trips.currentTrip?.destination, todayPreview.value ? selectedDay.value : undefined, todayPreview.value ? place.start_time || '12:00' : undefined).label : ''
})
const todayTravelHint = computed(() => {
  const stop = todayNextStop.value
  if (!stop || todayPreview.value || !userLocation.value) return ''
  if (navigationTarget.value?.id === stop.id && navigationState.value === 'active' && navigationRemainingDuration.value !== null) return 'Aktuelle Route: ' + legDuration(navigationRemainingDuration.value)
  const point = stopCoordinates(stop)
  if (!point) return ''
  const meters = distanceBetween(userLocation.value, point)
  const mode = stopTravelMode(stop.id)
  if (mode === 'car') return 'Autoroute ab Standort beim Navigationsstart berechnen'
  if (mode === 'transit' || meters > 2000) return 'Aktuelle ÖPNV-Verbindung beim Navigationsstart prüfen'
  return 'Gehzeit grob geschätzt: ' + Math.max(1, Math.ceil(meters / 65)) + ' Min. (Luftlinie)'
})
const todayAdvice = computed(() => {
  const stop = todayNextStop.value
  if (!stop) return ''
  const forecast = todayScheduleForecast.value
  const late = remainingDayStops.value.find(item => (forecast[item.id]?.deltaMinutes ?? 0) > 2)
  if (late) return 'Planprognose: ' + late.name + ' voraussichtlich ' + forecast[late.id].deltaMinutes + ' Min. später. Aufenthaltsdauer oder Reihenfolge im Tagesplan prüfen.'
  if (stop.place && plannedOpeningCheck(stop.place.opening_hours, selectedDay.value, stop.start_time, stop.end_time).kind === 'warning') return 'Geplante Besuchszeit prüfen: ' + plannedOpeningCheck(stop.place.opening_hours, selectedDay.value, stop.start_time, stop.end_time).label + '.'
  if (todayOpeningLabel.value.startsWith('Geschlossen') || todayOpeningLabel.value === 'Heute geschlossen' || todayOpeningLabel.value.startsWith('Öffnet um')) return 'Öffnungszeiten prüfen oder einen geöffneten Ort unter „In der Nähe“ auswählen.'
  return ''
})
const weatherPlanBItems=computed(()=>{
  void openingClockTick.value
  if(weatherLoading.value||!weatherForecast.value||!weatherSavedAt.value)return []
  const now=new Date()
  const toCandidate=(place:TripPlace)=>({
    id:place.id,name:place.name,category:place.category,point:validCoordinates(place.latitude,place.longitude)?{lat:Number(place.latitude),lng:Number(place.longitude)}:null,day:place.planned_day,visited:place.visited,start:place.start_time,end:place.end_time,hours:place.opening_hours
  })
  return buildWeatherPlanB({
    day:selectedDay.value,localToday:now.toLocaleDateString('sv-SE',{timeZone:transitTimeZone()}),localClock:transitClock(now),now:now.getTime(),
    savedAt:weatherSavedAt.value,hourly:weatherForecast.value.hourly,
    stops:dayStops.value.flatMap(stop=>stop.place?[toCandidate(stop.place)]:[]),places:places.value.map(toCandidate),
  })
})
const openingPlanBItems=computed(()=>{
  void openingClockTick.value
  const now=new Date()
  const convert=(place:TripPlace)=>({
    id:place.id,name:place.name,category:place.category,point:validCoordinates(place.latitude,place.longitude)?{lat:Number(place.latitude),lng:Number(place.longitude)}:null,day:place.planned_day,visited:place.visited,start:place.start_time,end:place.end_time,hours:place.opening_hours
  })
  return buildOpeningPlanB({
    day:selectedDay.value,localToday:now.toLocaleDateString('sv-SE',{timeZone:transitTimeZone()}),localClock:transitClock(now),safetyMinutes:todaySafetyMinutes.value,
    stops:dayStops.value.flatMap(stop=>stop.place?[convert(stop.place)]:[]),
    agenda:activeRouteStops.value.map(stop=>({id:stop.place?.id||stop.id,start:stop.start_time,end:stop.end_time})),
    places:places.value.map(convert),
  })
})
const todayProgressPercent = computed(() => {
  const total = dayStops.value.length
  return total ? Math.round(todayCompletedCount.value / total * 100) : 0
})
function todayStopDistance(stop: DayStop): string | null {
  const from = userLocation.value, lat = stop.place?.latitude ?? stop.activity?.latitude, lng = stop.place?.longitude ?? stop.activity?.longitude
  if (!from || lat == null || lng == null) return null
  const rad = Math.PI / 180, dLat = (Number(lat) - from.lat) * rad, dLng = (Number(lng) - from.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(from.lat * rad) * Math.cos(Number(lat) * rad) * Math.sin(dLng / 2) ** 2
  const meters = 12742000 * Math.asin(Math.min(1, Math.sqrt(h)))
  return meters < 1000 ? Math.round(meters) + ' m' : (meters / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' km'
}
const todayIsTripDay = computed(() => tripDays.value.some(day => day.day_date === selectedDay.value))
type NearbySuggestion = { place: TripPlace; distanceKm: number; status: string; openingLabel: string; rank: number }
const nearbySuggestions = computed<NearbySuggestion[]>(() => {
  void openingClockTick.value
  const origin = userLocation.value
  if (!origin) return []
  const radius = Math.PI / 180
  return places.value
    .filter(place => place.latitude != null && place.longitude != null && Number.isFinite(Number(place.latitude)) && Number.isFinite(Number(place.longitude)) && Math.abs(Number(place.latitude)) <= 90 && Math.abs(Number(place.longitude)) <= 180)
    .map(place => {
      const latitude = Number(place.latitude) * radius
      const longitude = Number(place.longitude) * radius
      const deltaLat = latitude - origin.lat * radius
      const deltaLng = longitude - origin.lng * radius
      const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(origin.lat * radius) * Math.cos(latitude) * Math.sin(deltaLng / 2) ** 2
      const distanceKm = 12742 * Math.asin(Math.min(1, Math.sqrt(a)))
      const detail = openingDetail(place.opening_hours, trips.currentTrip?.destination)
      return { place, distanceKm, status: detail.status, openingLabel: detail.label, rank: detail.rank }
    })
    .filter(item => Number.isFinite(item.distanceKm) && item.distanceKm <= nearbyRadius.value)
    .sort((a, b) => a.distanceKm - b.distanceKm || a.place.name.localeCompare(b.place.name, 'de'))
})
const todayFreeTime = computed(() => {
  void openingClockTick.value
  if (!todayIsTripDay.value || todayPreview.value || !userLocation.value) return null
  return freeTimeSuggestion({
    now: Date.now(),
    origin: userLocation.value,
    day: selectedDay.value,
    safetyMinutes: Math.max(15, todaySafetyMinutes.value),
    stops: remainingDayStops.value.map(stop => ({
      id: stop.id,
      name: stop.name,
      point: stopCoordinates(stop),
      start: dayScheduleTimestamp(stop.start_time),
      end: dayScheduleTimestamp(stop.end_time),
      mode: stopTravelMode(stop.id),
    })),
    places: places.value.map(place => ({
      id: place.id,
      name: place.name,
      point: place.latitude == null || place.longitude == null ? null : { lat: Number(place.latitude), lng: Number(place.longitude) },
      day: place.planned_day,
      visited: place.visited,
      category: place.category,
      timed: Boolean(place.start_time || place.end_time),
      openingHours: place.opening_hours,
    })),
    formatClock: time => transitClock(new Date(time)),
  })
})
function openFreeTimePlace(id: string) {
  const place = places.value.find(item => item.id === id)
  if (place) openNearbySuggestion(place)
}
function openNearbyList() {
  nearbyScrollTop = workspacePanel.value?.scrollTop || 0
  nearbyMode.value = 'list'
  mobilePlacesOpen.value = true
  void nextTick(() => { if (workspacePanel.value) workspacePanel.value.scrollTop = 0 })
}
function showNearbyMap() {
  if (!userLocation.value || !nearbySuggestions.value.length || navigationState.value !== 'idle') return
  if (nearbyMode.value === 'preview') nearbyScrollTop = workspacePanel.value?.scrollTop || 0
  closePlacePopup()
  mapAllMenuOpen.value = false
  nearbyMode.value = 'map'
  mobilePlacesOpen.value = false
  void nextTick(() => { if (nearbyMapActive.value) fitAllPlaces() })
}
function closeNearbyOverview(showPanel = true) {
  const wasMap = nearbyMapActive.value
  nearbyMode.value = 'preview'
  mobilePlacesOpen.value = showPanel
  if (wasMap) closePlacePopup()
  void nextTick(() => {
    if (showPanel && workspacePanel.value) workspacePanel.value.scrollTop = nearbyScrollTop
    if (wasMap && !nearbyMapActive.value) fitMapToSelectedDay()
  })
}
function openNearbySuggestion(place: TripPlace) {
  focusDayPlace(place)
  mobilePlacesOpen.value = false
}

function focusTodayStop(stop: DayStop) {
  if (stop.activity) void focusActivity(stop.activity)
  else if (stop.place) focusDayPlace(stop.place)
  mobilePlacesOpen.value = false
}

// Planned routes keep the day-stop order. Transit uses one Google Routes request per leg.
type RoutePoint = { lat: number; lng: number }
type RoutesPolyline = { setMap: (map: MapInstance | null) => void }
type TransitStopLocation = { lat?: number | (()=>number); lng?: number | (()=>number) }
function transitStopPosition(location?:TransitStopLocation):{lat:number;lng:number}|undefined {
 const lat=typeof location?.lat==='function'?location.lat():location?.lat
 const lng=typeof location?.lng==='function'?location.lng():location?.lng
 return typeof lat==='number'&&typeof lng==='number'&&Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180?{lat,lng}:undefined
}
type TransitDetails = { transitLine?: { shortName?: string; name?: string; vehicle?: { type?: string; vehicleType?:string } }; headsign?: string; departureStop?: { name?: string; location?: TransitStopLocation }; arrivalStop?: { name?: string }; departureTime?: Date | string; arrivalTime?: Date | string; stopCount?: number }
type TransitStep = { transitDetails?: TransitDetails; distanceMeters?: number; instructions?: string; navigationInstruction?: { instructions?: string } }
type TransitLeg = { steps?: TransitStep[] }
type TransitConnection = { position?: {lat:number;lng:number}; vehicleType?:string; departureEpoch?: number; section: number; fromStop: string; toStop: string; line: string; icon: string; headsign: string; from: string; to: string; departure: string; arrival: string; stops: number }
type ComputedRoute = { legs?: TransitLeg[]; path?: RoutePoint[]; distanceMeters?: number; durationMillis?: number; createPolylines: (options: { polylineOptions: Record<string, unknown> }) => RoutesPolyline[] }
type RoutesClass = { computeRoutes: (request: Record<string, unknown>) => Promise<{ routes?: ComputedRoute[] }> }
const routeStart = ref<'location' | 'first' | 'hotel' | 'place'>('first')
const routeEnd = ref<'location' | 'hotel' | 'last' | 'place'>('last')
const anchorModes = ref<Record<string, string>>({})
function anchorModeKey(dayId: string, role: 'start' | 'end') { return 'travel-planner-v3-anchor:' + auth.user?.id + ':' + trips.currentTrip?.id + ':' + dayId + ':' + role }
function storedAnchorMode(role: 'start' | 'end', date = selectedDay.value): 'place' | 'hotel' | 'location' | 'first' | 'last' {
  const day = tripDays.value.find(d => d.day_date === date)
  if (role === 'start' ? day?.start_place_id : day?.end_place_id) return 'place'
  const fallback = role === 'start' ? 'first' : 'last'
  if (!day) return fallback
  const key = anchorModeKey(day.id, role)
  let mode = anchorModes.value[key]
  if (!mode) { try { mode = localStorage.getItem(key) || '' } catch { /* Local storage may be unavailable. */ } }
  return mode === 'hotel' || mode === 'location' ? mode : fallback
}
function fixedAnchor(role: 'start' | 'end', date: string) {
  const mode = storedAnchorMode(role,date)
  return mode === 'place' ? anchorPlace(role,date) : mode === 'hotel' ? dayHotel(role,date) : undefined
}
const anchorSaving = ref(false)
const anchorError = ref('')
const anchorPlaces = computed(() => places.value.filter(p => p.latitude != null && p.longitude != null && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude))).sort((a,b) => a.name.localeCompare(b.name,'de')))
function anchorPlace(role: 'start' | 'end', date = selectedDay.value) {
  const day = tripDays.value.find(d => d.day_date === date)
  return anchorPlaces.value.find(p => p.id === (role === 'start' ? day?.start_place_id : day?.end_place_id))
}
watch(() => [trips.currentTrip?.id, selectedDayRecord.value?.id, selectedDayRecord.value?.start_place_id, selectedDayRecord.value?.end_place_id], () => {
  routeStart.value = storedAnchorMode('start') as typeof routeStart.value
  routeEnd.value = storedAnchorMode('end') as typeof routeEnd.value
}, { immediate: true })
async function changeAnchor(role: 'start' | 'end', value: string) {
  const day = selectedDayRecord.value, trip = trips.currentTrip
  if (!day || !trip || !trips.canEditContent || anchorSaving.value) return
  const previous = role === 'start' ? day.start_place_id : day.end_place_id
  const placeId = value.startsWith('place:') ? value.slice(6) : null
  if (placeId && !anchorPlaces.value.some(p => p.id === placeId)) return
  anchorError.value = ''
  anchorSaving.value = true
  try {
    if ((previous || null) !== placeId) {
      await updateDayAnchor(trip.id, day.id, role, placeId)
      if (role === 'start') day.start_place_id = placeId
      else day.end_place_id = placeId
      saveTripSnapshot()
    }
    const key = anchorModeKey(day.id, role)
    localStorage.setItem(key, placeId ? 'place' : value)
    anchorModes.value = { ...anchorModes.value, [key]: placeId ? 'place' : value }
    await nextTick()
    if (selectedDayRecord.value?.id === day.id) {
      if (role === 'start') routeStart.value = placeId ? 'place' : value as 'first' | 'hotel' | 'location'
      else routeEnd.value = placeId ? 'place' : value as 'last' | 'hotel' | 'location'
    }
  } catch (error) { anchorError.value = 'Start-/Endpunkt konnte nicht gespeichert werden: ' + (error instanceof Error ? error.message : String(error)) }
  finally { anchorSaving.value = false }
}
const routeMode = ref<'walking' | 'transit' | 'auto'>('auto')
const routeVisible = ref(false)
const routeBusy = ref(false)
const transitRefreshBusy = ref(false)
const transitLastUpdated = ref<Date | null>(null)
const transitRefreshNotice = ref('')
const transitChangeWarnings = ref<Record<number, string>>({})
const routeError = ref('')
const routeSummary = ref('')
const transitConnections = ref<TransitConnection[]>([])
type RouteLegMetric = { distanceMeters: number; durationMillis: number; mode: 'walking' | 'transit' | 'driving' }
const transitMetrics = ref<RouteLegMetric[]>([])
const independentLegMetrics = ref<Record<string, RouteLegMetric>>({})
const independentLegRoutes = new Map<string, ComputedRoute>()
const independentLegAlternatives = ref<Record<string, { walk: number | null; transit: number | null }>>({})
const independentLegBusy = ref(false)
function independentLegComparison(id: string): string {
  const a = independentLegAlternatives.value[id]
  if (!a) return ''
  const parts = [a.walk !== null ? '🚶 ' + legDuration(a.walk) : '🚶 nicht verfügbar', a.transit !== null ? '🚆 ' + legDuration(a.transit) : '🚆 nicht verfügbar']
  if (a.walk !== null && a.transit !== null) parts.push(a.transit + 300000 < a.walk ? 'ÖPNV empfohlen' : 'Fußweg empfohlen')
  return parts.join(' · ')
}
const independentLegErrors = ref<Record<string, string>>({})
let independentLegRequest = 0
function invalidateIndependentLegResults() {
  ++independentLegRequest
  independentLegRoutes.clear()
  independentLegMetrics.value = {}
  independentLegAlternatives.value = {}
  independentLegErrors.value = {}
  independentLegBusy.value = true
}
const plannedRouteCache = new RequestCache<ComputedRoute|null>(500)
function requestPlannedRoute(library:RoutesClass,request:Record<string,unknown>,day:string,force=false):Promise<ComputedRoute|null> {
  const scope=JSON.stringify([trips.currentTrip?.id,day,transitTimeZone()])
  const key=plannedRouteKey(request,scope)
  const ttl=request.travelMode==='WALKING'?86400000:request.travelMode==='DRIVING'?300000:120000
  return plannedRouteCache.get(key,ttl,()=>library.computeRoutes(request).then(result=>result.routes?.[0]||null),{force,valid:route=>!!route&&Number.isFinite(route.durationMillis)&&!!route.path?.length&&(request.travelMode!=='TRANSIT'||!expiredTransitRoute(route))})
}
function setPlannedTransitRequest(request:Record<string,unknown>,day:string,arrivalClock?:string|null,departureClock?:string|null,dynamic=false) {
  request.transitPreference={allowedTransitModes:['BUS','SUBWAY','TRAIN','LIGHT_RAIL','RAIL'],routingPreference:'FEWER_TRANSFERS'}
  const arrival=arrivalClock?tripWallTime(day,arrivalClock):null
  const departure=departureClock?tripWallTime(day,departureClock):null
  if(!dynamic&&arrival&&arrival.getTime()>Date.now()+60000)request.arrivalTime=arrival
  else request.departureTime=!dynamic&&departure&&departure.getTime()>Date.now()?departure:new Date(Date.now()+60000)
}
function independentLeg(stopId: string): RouteLegMetric | undefined { return plannedLegMetric(stopId) }
async function calculateIndependentLegs(forceTarget?: string) {
  if (forceTarget && independentLegBusy.value) return
  const requestId = ++independentLegRequest
  const stops = dayStops.value
  if (!forceTarget) {
    independentLegRoutes.clear()
    independentLegMetrics.value = {}
    independentLegAlternatives.value = {}
    independentLegErrors.value = {}
  }
  if (stops.length < 2 || !navigator.onLine) { independentLegBusy.value = false; return }
  independentLegBusy.value = true
  try {
    await loadGoogleMaps()
    const library = await getGoogleMaps().importLibrary('routes') as { Route?: RoutesClass }
    if (!library.Route) throw new Error('Google Routes ist nicht verfügbar.')
    for (let i = 1; i < stops.length; i++) {
      if (requestId !== independentLegRequest) return
      const from = stopCoordinates(stops[i - 1]!), to = stopCoordinates(stops[i]!)
      const target = stops[i]!
      if (forceTarget && target.id !== forceTarget) continue
      if (!from || !to) { independentLegErrors.value = { ...independentLegErrors.value, [target.id]: 'Koordinaten fehlen' }; continue }
      const selected = stopTravelMode(target.id)
      const compute = async (mode: 'WALKING' | 'TRANSIT' | 'DRIVING'): Promise<ComputedRoute | null> => {
        const query: Record<string, unknown> = { origin: from, destination: to, travelMode: mode, fields: ['path', 'distanceMeters', 'durationMillis', 'legs'] }
        if (mode === 'TRANSIT') setPlannedTransitRequest(query,selectedDay.value,target.start_time||target.end_time,stops[i-1]!.end_time||stops[i-1]!.start_time)
        return requestPlannedRoute(library.Route!,query,selectedDay.value,Boolean(forceTarget))
      }
      let walk: ComputedRoute | null = null, transit: ComputedRoute | null = null, car: ComputedRoute | null = null
      if (selected === 'car') { try { car = await compute('DRIVING') } catch { /* show leg error below */ } }
      else {
        ;[walk, transit] = await Promise.all([compute('WALKING').catch(() => null), compute('TRANSIT').catch(() => null)])
      }
      if (requestId !== independentLegRequest) return
      if (selected !== 'car') independentLegAlternatives.value = { ...independentLegAlternatives.value, [target.id]: { walk: walk?.durationMillis ?? null, transit: transit?.durationMillis ?? null } }
      const useTransit = selected === 'transit' || (selected === 'auto' && !!transit && (!walk || (transit.durationMillis ?? Infinity) + 300000 < (walk.durationMillis ?? Infinity)))
      const chosen = selected === 'car' ? car : useTransit ? transit : walk
      if (!chosen || chosen.durationMillis == null) { independentLegErrors.value = { ...independentLegErrors.value, [target.id]: 'Keine Verbindung gefunden' }; continue }
      independentLegRoutes.set(target.id, chosen)
      independentLegMetrics.value = { ...independentLegMetrics.value, [target.id]: { distanceMeters: chosen.distanceMeters || 0, durationMillis: chosen.durationMillis || 0, mode: selected === 'car' ? 'driving' : useTransit ? 'transit' : 'walking' } }
    }
  } catch {
    if (requestId === independentLegRequest) independentLegErrors.value = { ...independentLegErrors.value, ...Object.fromEntries(stops.slice(1).filter(stop => !forceTarget || stop.id === forceTarget).map(stop => [stop.id, 'Routenberechnung derzeit nicht verfügbar'])) }
  } finally {
    if (requestId === independentLegRequest) {
      independentLegBusy.value = false
      if (offlineReady.value && !offlineBusy.value && !offlineRoutesBusy.value && offlineRouteDayStatus.value.some(day => day.date === selectedDay.value && day.count >= 2 && !day.ready)) void prepareOfflineDayRoutes(true)
    }
  }
}
watch(() => JSON.stringify([trips.currentTrip?.id, destinationCountry.value, selectedDay.value, ...dayStops.value.flatMap(stop => [stop.id, stop.planned_order, stop.start_time, stop.end_time, stop.place?.latitude, stop.place?.longitude, stop.activity?.latitude, stop.activity?.longitude, stopTravelMode(stop.id)]) ]), () => { void calculateIndependentLegs() }, { immediate: true })

function legDistance(meters: number): string { return meters < 1000 ? Math.round(meters) + ' m' : (meters / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' km' }
function legDuration(millis: number): string {
  const minutes = Math.max(0, Math.round(millis / 60000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  return 'ca. ' + [days ? days + ' Tage' : '', hours ? hours + ' Std.' : '', mins || (!days && !hours) ? mins + ' Min.' : ''].filter(Boolean).join(' ')
}
const transitLegs = computed(() => {
  const groups = new Map<number, TransitConnection[]>()
  for (const connection of transitConnections.value) {
    const existing = groups.get(connection.section) || []
    existing.push(connection)
    groups.set(connection.section, existing)
  }
  return groups
})
const routeAgendaStops = computed(() => {
  const stops: { key: string; name: string; stop?: DayStop }[] = activeRouteStops.value.map(stop => ({ key: stop.id, name: stop.name, stop }))
  if (routeStart.value === 'place') stops.unshift({ key: 'start-place', name: anchorPlace('start')?.name || 'Startort' })
  if (routeEnd.value === 'place') stops.push({ key: 'end-place', name: anchorPlace('end')?.name || 'Zielort' })
  if (routeStart.value === 'location') stops.unshift({ key: 'start-location', name: 'Aktueller Standort' })
  if (routeStart.value === 'hotel') stops.unshift({ key: 'start-hotel', name: dayHotel('start')?.name || 'Unterkunft' })
  if (routeEnd.value === 'location') stops.push({ key: 'end-location', name: 'Aktueller Ort' })
  if (routeEnd.value === 'hotel') stops.push({ key: 'end-hotel', name: dayHotel('end')?.name || 'Unterkunft' })
  return stops
})

function dayScheduleTimestamp(clock: string | null | undefined): number | null {
  if (!clock || !/^\d{1,2}:\d{2}/.test(clock) || !/^\d{4}-\d{2}-\d{2}$/.test(selectedDay.value)) return null
  const [hour, minute] = clock.split(':').map(Number)
  if (hour > 23 || minute > 59) return null
  const date = tripWallTime(selectedDay.value,clock)
  return Number.isFinite(date.getTime()) ? date.getTime() : null
}
// Offline forecasts use saved per-leg durations where available; older walking
// packages receive a conservative straight-line estimate, never live transit data.
function plannedLegMetric(stopId: string): RouteLegMetric | undefined {
  if (!offlineVisible.value && offlineNetworkOnline.value) {
    const metric = independentLegMetrics.value[stopId]
    return metric && legModeMatches(offlineLegMode('auto',stopTravelMode(stopId),true),metric.mode) ? metric : undefined
  }
  const index = dayStops.value.findIndex(stop => stop.id === stopId)
  if (index < 1) return undefined
  const saved = currentOfflineRoute(selectedDay.value,'auto')
  const leg = savedLegIndex(savedRouteKeys(selectedDay.value),dayStops.value[index-1]!.id,stopId)
  return leg >= 0 ? saved?.metrics?.[leg] : undefined
}
function agendaIndexFromStop(from: string): number {
  const index = routeAgendaStops.value.findIndex(entry => entry.key === from)
  return index >= 0 && index < routeAgendaStops.value.length - 1 ? index : -1
}
function agendaLegProps(index: number) {
  const from = routeAgendaStops.value[index]
  const to = routeAgendaStops.value[index + 1]
  const metric = index >= 0 && from && to ? agendaLegMetric(index) : undefined
  const adjacent = from?.stop && to?.stop && dayStops.value.findIndex(stop => stop.id === to.key) === dayStops.value.findIndex(stop => stop.id === from.key) + 1
  const offline = offlineVisible.value || !offlineNetworkOnline.value
  return {
    metric,
    duration: metric ? legDuration(metric.durationMillis) : '',
    distance: metric ? legDistance(metric.distanceMeters) : '',
    connections: metric?.mode === 'transit' ? agendaTransitConnections(index) : [],
    warning: routeVisible.value && !routeBusy.value ? transitChangeWarnings.value[index + 1] : undefined,
    busy: independentLegBusy.value || routeBusy.value,
    offline,
    mapsUrl: metric && !offline ? transitMapsUrl(index) : '',
    country: destinationCountry.value,
    tripPreview: todayPreview.value,
    contextKey: JSON.stringify([auth.user?.id, trips.currentTrip?.id, selectedDay.value, from?.key, to?.key]),
    specialLabel: from && to && !adjacent ? from.name + ' → ' + to.name : undefined,
  }
}
function agendaIndexForPair(from: string, to: string): number {
  return routeAgendaStops.value.findIndex((entry, index) => entry.key === from && routeAgendaStops.value[index + 1]?.key === to)
}
function agendaLegMetric(index: number): RouteLegMetric | undefined {
  if (index < 0) return undefined
  if (offlineVisible.value || !offlineNetworkOnline.value) {
    const pair = offlineAgendaLeg(index)
    return pair?.row.metrics?.[pair.index]
  }
  const from = routeAgendaStops.value[index]?.stop
  const to = routeAgendaStops.value[index + 1]?.stop
  if (activeTab.value === 'today' && routeVisible.value && !routeBusy.value && !offlineVisible.value && navigator.onLine && transitMetrics.value[index]) return transitMetrics.value[index]
  if (from && to) {
    if (dayStops.value.findIndex(s => s.id === to.id) !== dayStops.value.findIndex(s => s.id === from.id) + 1) return undefined
    return plannedLegMetric(to.id)
  }
  if (!offlineVisible.value && routeVisible.value && !routeBusy.value) return transitMetrics.value[index]
  return undefined
}
function offlineAgendaLeg(index: number) {
  const from = routeAgendaStops.value[index], to = routeAgendaStops.value[index+1]
  if (!from || !to) return undefined
  const mode: OfflineMode = activeTab.value === 'today' || !from.stop || !to.stop ? routeMode.value : 'auto'
  const row = currentOfflineRoute(selectedDay.value,mode)
  const leg = savedLegIndex(savedRouteKeys(selectedDay.value),from.key,to.key)
  return row && leg >= 0 ? {row,index:leg} : undefined
}
// Use the same source and stop pair as the displayed leg metric.
function agendaTransitConnections(index: number): TransitConnection[] {
  const metric = agendaLegMetric(index)
  if (metric?.mode !== 'transit') return []
  if (offlineVisible.value || !offlineNetworkOnline.value) {
    const pair = offlineAgendaLeg(index)
    return pair ? (pair.row.connections || []).filter(connection=>connection.section===pair.index+1) : []
  }
  const from = routeAgendaStops.value[index], to = routeAgendaStops.value[index+1]
  if (!from || !to) return []
  if (routeVisible.value && !routeBusy.value && transitMetrics.value[index] && (activeTab.value==='today'||!from.stop||!to.stop)) return transitLegs.value.get(index+1) || []
  const sourceIndex = dayStops.value.findIndex(stop=>stop.id===from.key)
  if (sourceIndex>=0 && dayStops.value[sourceIndex+1]?.id===to.key) {
    const route = independentLegRoutes.get(to.key)
    return route ? extractOfflineTransitConnections([route],[from.name,to.name]) : []
  }
  return []
}
async function reloadAgendaTransitLeg(index: number) {
  if (offlineVisible.value || !navigator.onLine || independentLegBusy.value || routeBusy.value) return
  const from = routeAgendaStops.value[index]
  const to = routeAgendaStops.value[index + 1]
  if (!from || !to) return
  const day = selectedDay.value
  const trip = trips.currentTrip?.id
  const sourceIndex = dayStops.value.findIndex(stop => stop.id === from.key)
  if (sourceIndex >= 0 && dayStops.value[sourceIndex + 1]?.id === to.key) await calculateIndependentLegs(to.key)
  if (day !== selectedDay.value || trip !== trips.currentTrip?.id) return
  if (routeVisible.value) {
    cachedRoute = null
    await showWalkingRoute(true)
  }
}
const todaySafetyMinutes = ref(10)
type DayLegBuffer = { kind: 'conflict' | 'tight' | 'ok' | 'unknown'; buffer: number | null; text: string; recommendation?: string }
const todayLegBuffers = computed<Record<number, DayLegBuffer>>(() => {
  const result: Record<number, DayLegBuffer> = {}
  for (let index = 0; index < routeAgendaStops.value.length - 1; index++) {
    const from = routeAgendaStops.value[index].stop
    const to = routeAgendaStops.value[index + 1].stop
    if (!from || !to) continue
    const departure = dayScheduleTimestamp(from.end_time)
    const deadline = dayScheduleTimestamp(to.start_time)
    const leg = agendaLegMetric(index)
    if (departure === null || deadline === null || !leg) {
      result[index] = { kind: 'unknown', buffer: null, text: 'Zeitpuffer nicht berechenbar · Zeitangaben oder Route fehlen' }
      continue
    }
    const buffer = Math.floor((deadline - departure - leg.durationMillis) / 60000)
    const missingMinutes = Math.max(0, todaySafetyMinutes.value - buffer)
    const latestDeparture = transitClock(new Date(deadline - leg.durationMillis - todaySafetyMinutes.value * 60000))
    const fixedActivity = from.kind === 'activity'
    const recommendation = missingMinutes > 0
      ? 'Empfehlung: Spätestens ' + latestDeparture + ' Uhr am vorherigen Stopp aufbrechen. ' +
        (fixedActivity
          ? 'Bei einer gebuchten Aktivität die Endzeit prüfen; andernfalls Reiseweg oder folgenden Termin anpassen.'
          : 'Falls möglich, Aufenthalt um ' + missingMinutes + ' Min. verkürzen oder eine schnellere Verbindung wählen.')
      : undefined
    result[index] = buffer < 0
      ? { kind: 'conflict', buffer, text: 'Zeitkonflikt · ' + Math.abs(buffer) + ' Min. zu wenig Zeit', recommendation }
      : buffer < todaySafetyMinutes.value
        ? { kind: 'tight', buffer, text: 'Knapp · ' + buffer + ' Min. Puffer (Ziel: ' + todaySafetyMinutes.value + ' Min.)', recommendation }
        : { kind: 'ok', buffer, text: buffer + ' Min. Zeitpuffer' }
  }
  return result
})
function stopOpeningCheck(stop: DayStop) {
  return stop.place ? plannedOpeningCheck(stop.place.opening_hours,selectedDay.value,stop.start_time,stop.end_time) : null
}
const plannedOpeningWarnings = computed(() => dayStops.value.flatMap(stop => {
  const check = stopOpeningCheck(stop)
  return check?.kind === 'warning' && (activeTab.value !== 'today' || !stop.place?.visited) ? [{ id: stop.id, name: stop.name, label: check.label }] : []
}))
const todayFeasibility = computed(() => {
  let checked = 0
  let unknown = 0
  let conflicts = 0
  let reserveShortfalls = 0
  let minimumBuffer: number | null = null
  let totalBuffer = 0
  for (let index = 0; index < routeAgendaStops.value.length - 1; index++) {
    const from = routeAgendaStops.value[index].stop
    const to = routeAgendaStops.value[index + 1].stop
    if (!from || !to) continue
    const departure = dayScheduleTimestamp(from.end_time)
    const deadline = dayScheduleTimestamp(to.start_time)
    const leg = activeTab.value === 'today' ? agendaLegMetric(index) : plannedLegMetric(to.id)
    if (departure === null || deadline === null || !leg) { unknown++; continue }
    const buffer = Math.floor((deadline - departure - leg.durationMillis) / 60000)
    checked++
    totalBuffer += buffer
    minimumBuffer = minimumBuffer === null ? buffer : Math.min(minimumBuffer, buffer)
    if (buffer < 0) conflicts++
    else if (buffer < todaySafetyMinutes.value) reserveShortfalls++
  }
  // Check overlaps even when no route has been calculated yet.
  const overlaps = activeRouteStops.value.slice(1).filter((to, i) => {
    const from = activeRouteStops.value[i]!
    const end = dayScheduleTimestamp(from.end_time), start = dayScheduleTimestamp(to.start_time)
    return end !== null && start !== null && end > start
  }).length
  const count = Math.max(0, activeRouteStops.value.length - 1)
  const openingWarnings = plannedOpeningWarnings.value.length
  const status = conflicts || overlaps ? 'conflict' : openingWarnings ? 'tight' : unknown || !checked ? 'unknown' : reserveShortfalls ? 'tight' : 'ok'
  return {
    status,
    headline: conflicts || overlaps ? Math.max(conflicts, overlaps) + ' zeitliche Konflikte erkannt' : openingWarnings ? (openingWarnings === 1 ? '1 Hinweis zu Öffnungszeiten' : openingWarnings + ' Hinweise zu Öffnungszeiten') : !count ? 'Mindestens zwei Stopps erforderlich' : status === 'ok' ? 'Alle geprüften Übergänge mit Sicherheitspuffer machbar' : status === 'tight' ? reserveShortfalls + ' Übergänge mit zu wenig Reserve' : 'Tagesplan nicht vollständig prüfbar',
    detail: checked + ' von ' + count + ' Übergängen geprüft' + (unknown ? ' · ' + unknown + ' ohne ausreichende Zeitangaben' : ''),
    minimumBuffer,
    reserveShortfalls,
    conflicts: Math.max(conflicts, overlaps),
    averageBuffer: checked ? Math.round(totalBuffer / checked) : null,
  }
})
type TodayConflictDetail = { key: string; kind: 'conflict' | 'tight' | 'unknown'; title: string; explanation: string; suggestion: string }
const todayConflictDetails = computed<TodayConflictDetail[]>(() => {
  const results: TodayConflictDetail[] = []
  const stops = activeRouteStops.value
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1]!, to = stops[i]!
    const departure = dayScheduleTimestamp(from.end_time)
    const arrival = dayScheduleTimestamp(to.start_time)
    const leg = activeTab.value === 'today' ? agendaLegMetric(agendaIndexForPair(from.id, to.id)) : plannedLegMetric(to.id)
    if (departure === null || arrival === null) continue
    const available = Math.round((arrival - departure) / 60000)
    const mode = leg?.mode === 'driving' ? 'Auto' : leg?.mode === 'transit' ? 'ÖPNV' : 'Fußweg'
    const travel = leg ? Math.ceil(leg.durationMillis / 60000) : null
    const title = from.name + ' → ' + to.name
    const times = 'Ende ' + from.end_time?.slice(0, 5) + ' Uhr · Beginn ' + to.start_time?.slice(0, 5) + ' Uhr'
    if (available < 0) {
      results.push({ key: to.id, kind: 'conflict', title, explanation: times + '. Die Termine überschneiden sich um ' + Math.abs(available) + ' Min.' + (travel !== null ? ' Zusätzlich werden für ' + mode + ' etwa ' + travel + ' Min. Wegzeit benötigt.' : ' Die Wegzeit ist noch nicht berechnet.'), suggestion: 'Zeiten oder Reihenfolge ändern; die beiden Stopps können so nicht nacheinander stattfinden.' })
    } else if (travel !== null && available < travel) {
      results.push({ key: to.id, kind: 'conflict', title, explanation: times + '. Verfügbar: ' + available + ' Min. · ' + mode + ': ca. ' + travel + ' Min. · Es fehlen ' + (travel - available) + ' Min.', suggestion: 'Früher aufbrechen, Aufenthalt verkürzen oder eine schnellere Verbindung auswählen.' })
    } else if (travel !== null && available - travel < todaySafetyMinutes.value) {
      results.push({ key: to.id, kind: 'tight', title, explanation: times + '. Verfügbar: ' + available + ' Min. · ' + mode + ': ca. ' + travel + ' Min. · Nur ' + (available - travel) + ' Min. Puffer.', suggestion: 'Mehr Zeitreserve einplanen (Ziel: ' + todaySafetyMinutes.value + ' Min.).' })
    } else if (travel === null) {
      results.push({ key: to.id, kind: 'unknown', title, explanation: times + '. ' + available + ' Min. zwischen den Stopps; die tatsächliche Wegzeit fehlt noch.', suggestion: 'Verbindung berechnen, um die Machbarkeit zu prüfen.' })
    }
  }
  return results
})
const todayScheduleForecast = computed(() => calculateScheduleForecast(
  activeRouteStops.value,
  dayScheduleTimestamp,
  stopId => activeTab.value === 'today' ? agendaLegMetric(routeAgendaStops.value.findIndex(entry => entry.key === stopId) - 1)?.durationMillis : plannedLegMetric(stopId)?.durationMillis,
  arrival => transitClock(new Date(arrival)),
))
const planBApplying=ref(false)
const planBMessage=ref('')
const planBError=ref('')
const planBProposals=computed(()=>{
  void openingClockTick.value
  if(independentLegBusy.value)return []
  const online=offlineNetworkOnline.value&&!offlineVisible.value
  // Use only known durations for the original adjacent pair, not a skipped/visited route.
  return buildPlanB(dayStops.value.map(stop=>{
    const start=dayScheduleTimestamp(stop.start_time)
    const delay=Math.max(0,todayScheduleForecast.value[stop.id]?.deltaMinutes??0)
    return {id:stop.id,name:stop.name,start,earliestVisitStart:start===null?null:start+delay*60000,end:dayScheduleTimestamp(stop.end_time),flexible:!!stop.place&&!['hotel','parking'].includes(stop.place.category||''),visited:stopCompleted(stop)}
  }),id=>{
    const metric=plannedLegMetric(id)
    return metric?{...metric,alternatives:online?independentLegAlternatives.value[id]:undefined}:undefined
  },todaySafetyMinutes.value,Date.now())
})
const planBCanApply=computed(()=>trips.canEditContent&&offlineNetworkOnline.value&&!offlineVisible.value&&!planBApplying.value&&!planningSaving.value&&!dayPlanSaving.value&&!editingPlace.value&&!independentLegBusy.value&&navigationState.value==='idle'&&!Object.values(stopModeSaving.value).some(Boolean))
watch(()=>[trips.currentTrip?.id,selectedDay.value],()=>{planBMessage.value='';planBError.value=''})
async function applyPlanB(proposal:PlanBProposal){
  if(!planBCanApply.value)return
  const trip=trips.currentTrip,day=selectedDayRecord.value
  if(!trip||!day)return
  const current=planBProposals.value.find(item=>item.id===proposal.id)
  if(!current||JSON.stringify(current)!==JSON.stringify(proposal)){planBError.value='Der Vorschlag hat sich geändert. Bitte erneut prüfen.';return}
  planBApplying.value=true;dayPlanSaving.value=true;planBMessage.value='';planBError.value=''
  try{
    if(current.kind==='mode'){
      await changeStopTravelMode(current.toId,current.mode)
      if(trips.currentTrip?.id!==trip.id)return
      if(stopTravelMode(current.toId)!==current.mode)throw new Error(stopModeErrors.value[current.toId]||'Verkehrsmittel konnte nicht gespeichert werden.')
      planBMessage.value='Verkehrsmittel übernommen. Die Tagesprognose wird neu berechnet.'
    }else{
      const place=dayStops.value.find(stop=>stop.id===current.fromId)?.place
      if(!place)throw new Error('Der Stopp wurde inzwischen geändert.')
      if(!await persistPlanBEnd(trip.id,day,place,transitClock(new Date(current.newEnd))))return
      planBMessage.value='Neue Endzeit gespeichert. Die Tagesprognose wird neu berechnet.'
    }
  }catch(cause){
    if(trips.currentTrip?.id===trip.id)planBError.value=cause instanceof Error?cause.message:'Vorschlag konnte nicht übernommen werden. Bitte Planung aktualisieren.'
  }finally{
    planBApplying.value=false;dayPlanSaving.value=false
    if(trips.currentTrip?.id===trip.id)scheduleRealtimeRefresh()
  }
}
async function persistPlanBEnd(tripId:string,day:TripDay,place:TripPlace,end:string):Promise<boolean>{
  if(place.visited||!place.start_time||!place.end_time||place.planned_day!==day.day_date)throw new Error('Der Stopp wurde inzwischen geändert.')
  await updateTripPlaceEndTime(tripId,place.id,day.id,place.start_time,place.end_time,end)
  if(trips.currentTrip?.id!==tripId)return false
  place.end_time=end
  if(activePlace.value?.id===place.id){
    initializingPlaceTime=true
    try{popupEnd.value=end}finally{initializingPlaceTime=false}
  }
  offlineRoutesRevision.value++
  refreshMarkerAppearances()
  saveTripSnapshot()
  clearRouteCache()
  if(routeVisible.value&&navigator.onLine&&!offlineVisible.value)void showWalkingRoute()
  return true
}
const openingPlanBApplying=ref(false)
const openingPlanBMessage=ref('')
const openingPlanBError=ref('')
watch(()=>[trips.currentTrip?.id,selectedDay.value],()=>{openingPlanBMessage.value='';openingPlanBError.value=''})
async function applyOpeningPlanBEnd(item:OpeningPlanBItem){
  if(!planBCanApply.value||openingPlanBApplying.value||!item.shortenEnd)return
  const trip=trips.currentTrip,day=selectedDayRecord.value
  if(!trip||!day)return
  const current=openingPlanBItems.value.find(option=>option.id===item.id)
  if(!current||current.shortenEnd!==item.shortenEnd||current.end!==item.end||current.start!==item.start){openingPlanBError.value='Der Vorschlag hat sich geändert. Bitte erneut prüfen.';return}
  const place=dayStops.value.find(stop=>stop.place?.id===item.id)?.place
  if(!place)return
  openingPlanBApplying.value=true;dayPlanSaving.value=true;openingPlanBMessage.value='';openingPlanBError.value=''
  try{
    if(await persistPlanBEnd(trip.id,day,place,item.shortenEnd))openingPlanBMessage.value='Neue Endzeit gespeichert. Die Tagesprognose wird neu berechnet.'
  }catch(cause){
    if(trips.currentTrip?.id===trip.id)openingPlanBError.value=cause instanceof Error?cause.message:'Endzeit konnte nicht gespeichert werden. Bitte Planung aktualisieren.'
  }finally{
    openingPlanBApplying.value=false;dayPlanSaving.value=false
    if(trips.currentTrip?.id===trip.id)scheduleRealtimeRefresh()
  }
}
function plannedTransitTime(clock: string | null | undefined): Date | null {
  if (!clock || !/^\d{1,2}:\d{2}/.test(clock) || !/^\d{4}-\d{2}-\d{2}$/.test(selectedDay.value)) return null
  const [year, month, day] = selectedDay.value.split('-').map(Number)
  const [hour, minute] = clock.split(':').map(Number)
  if (!year || !month || !day || hour == null || minute == null || hour > 23 || minute > 59) return null
  const value = tripWallTime(selectedDay.value,clock)
  const delta = value.getTime() - Date.now()
  return delta >= -7 * 86400000 && delta <= 100 * 86400000 ? value : null
}
function transitTimeZone(): string | undefined {
  const zone = weatherForecast.value?.timezone
  if (zone) try { new Intl.DateTimeFormat('de-DE',{ timeZone: zone }); return zone } catch { /* use destination fallback */ }
  const country=destinationCountry.value.trim().toUpperCase()
  if (['GB','UK'].includes(country)) return 'Europe/London'
  if (country==='DE') return 'Europe/Berlin'
  return destinationTimeZone(trips.currentTrip?.destination) || undefined
}
function tripWallTime(day:string,clock:string): Date {
  const [year,month,date]=day.split('-').map(Number)
  const [hour,minute]=clock.split(':').map(Number)
  const zone=transitTimeZone()
  if(!zone)return new Date(year,month-1,date,hour,minute)
  const wall=Date.UTC(year,month-1,date,hour,minute)
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  let epoch=wall
  for(let i=0;i<3;i++){
    const parts=Object.fromEntries(fmt.formatToParts(new Date(epoch)).map(p=>[p.type,p.value]))
    const observed=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute))
    epoch+=wall-observed
  }
  return new Date(epoch)
}
function transitClock(value?: Date | string): string {
  if (!value) return ''
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: transitTimeZone() }).format(date)
}
function transitIcon(type?: string): string {
  const value = (type || '').toUpperCase()
  if (value.includes('BUS')) return '🚌'
  if (value.includes('TRAM') || value.includes('LIGHT_RAIL')) return '🚊'
  if (value.includes('TRAIN') || value.includes('RAIL')) return '🚆'
  return '🚇'
}


type OfflineRouteSegment = { mode: 'walking' | 'transit' | 'driving'; coordinates: [number, number][]; instructions?: { text: string; distance: number }[] }
type OfflineRouteEntry = { schema?: number; day: string; mode: string; savedAt: string; segments: OfflineRouteSegment[]; metrics?: RouteLegMetric[]; connections?: TransitConnection[]; planSignature?: string }
function offlineRouteStorageKey(tripId: string) { return 'travel-planner-v3-offline-routes:' + tripId }
function loadOfflineRoutes(tripId: string): OfflineRouteEntry[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(offlineRouteStorageKey(tripId)) || '[]')
    return Array.isArray(rows) ? rows.filter(row => row && typeof row === 'object' && typeof row.day === 'string' && typeof row.mode === 'string' && Array.isArray(row.segments)) as OfflineRouteEntry[] : []
  } catch { return [] }
}
function offlineDayStops(day: string) {
  const dayId = tripDays.value.find(item => item.day_date === day)?.id
  return [
    ...places.value.filter(place => place.category !== 'hotel' && place.planned_day === day)
      .map(place => ({ id: 'place:' + place.id, name: place.name, order: place.planned_order || 999999, lat: place.latitude, lng: place.longitude, start: place.start_time, end: place.end_time })),
    ...activities.value.filter(activity => activity.trip_day_id === dayId)
      .map(activity => ({ id: 'activity:' + activity.id, name: activity.name, order: activity.planned_order || 999999, lat: activity.latitude, lng: activity.longitude, start: activity.start_time, end: activity.end_time }))
  ].sort((a,b) => a.order - b.order || a.name.localeCompare(b.name,'de'))
}
function offlinePlanSignature(day: string): string {
  return JSON.stringify({ stops: offlineDayStops(day).map(stop => ({ ...stop, mode: stopTravelMode(stop.id) })), anchors: ['start','end'].map(role => { const r = role as 'start' | 'end'; const p = fixedAnchor(r, day); return [storedAnchorMode(r,day), p ? [p.id,p.latitude,p.longitude] : null] }) })
}
function savedRouteKeys(day: string): string[] {
  return [...(fixedAnchor('start',day) ? ['start-' + storedAnchorMode('start',day)] : []), ...offlineDayStops(day).map(stop=>stop.id), ...(fixedAnchor('end',day) ? ['end-' + storedAnchorMode('end',day)] : [])]
}
function currentOfflineRoute(day: string, mode: string, requireInstructions = false): OfflineRouteEntry | undefined {
  void offlineRoutesRevision.value
  const id = trips.currentTrip?.id
  if (!id) return undefined
  const row = loadOfflineRoutes(id).find(row=>row.day===day && row.mode===mode)
  return validOfflineRoute(row,offlinePlanSignature(day),savedRouteKeys(day).length-1,requireInstructions) ? row : undefined
}
function extractOfflineTransitConnections(segments: ComputedRoute[], stopNames: string[]): TransitConnection[] {
  return segments.flatMap((segment, section) => (segment.legs || []).flatMap(leg => (leg.steps || []).flatMap(step => {
    const details = step.transitDetails
    if (!details) return []
    const line = details.transitLine
    return [{
      section: section + 1,
      fromStop: stopNames[section] || 'Start',
      toStop: stopNames[section + 1] || 'Ziel',
      line: line?.shortName || line?.name || 'ÖPNV',
      icon: transitIcon(line?.vehicle?.vehicleType || line?.vehicle?.type),
      position: transitStopPosition(details.departureStop?.location),
      vehicleType: line?.vehicle?.vehicleType || line?.vehicle?.type,
      headsign: details.headsign || '',
      from: details.departureStop?.name || '',
      to: details.arrivalStop?.name || '',
      departure: transitClock(details.departureTime),
      departureEpoch: details.departureTime ? new Date(details.departureTime).getTime() : undefined,
      arrival: transitClock(details.arrivalTime),
      stops: details.stopCount || 0
    }]
  })))
}
function saveOfflineRoute(segments: ComputedRoute[], metrics: RouteLegMetric[], connections: TransitConnection[] = []) {
  const id = trips.currentTrip?.id
  if (!id || offlineCacheDisabled.value || selectedDay.value === 'unplanned' || activeTab.value === 'today') return
  if (routeStart.value === 'location' || routeEnd.value === 'location') return
  const savedSegments: OfflineRouteSegment[] = segments.map((segment, index) => ({
    mode: (metrics[index]?.mode === 'transit' ? 'transit' : metrics[index]?.mode === 'driving' ? 'driving' : 'walking') as OfflineRouteSegment['mode'],
    coordinates: (segment.path || []).map(point => {
      const position = point as unknown as { lat: number | (() => number); lng: number | (() => number) }
      const lat = typeof position.lat === 'function' ? position.lat() : position.lat
      const lng = typeof position.lng === 'function' ? position.lng() : position.lng
      return [Number(lng), Number(lat)] as [number, number]
    }).filter(point => point.every(Number.isFinite)),
    instructions: (segment.legs || []).flatMap(leg => (leg.steps || []).map(step => ({ text: (step.navigationInstruction?.instructions || step.instructions || '').replace(/<[^>]*>/g, ' ').trim(), distance: step.distanceMeters || 0 })))
  }))
  const candidate: OfflineRouteEntry = { schema: offlineSchema, day: selectedDay.value, mode: routeMode.value, savedAt: new Date().toISOString(), planSignature: offlinePlanSignature(selectedDay.value), segments: savedSegments, metrics, connections }
  if (!validOfflineRoute(candidate,offlinePlanSignature(selectedDay.value),savedRouteKeys(selectedDay.value).length-1)) {
    offlineStatus.value = 'Die Online-Route enthält keine speicherbaren Wegpunkte. Offline-Routenpaket fehlt.'
    console.warn('Offline-Routenspeicherung: Google Routes lieferte keine verwendbaren Wegpunkte.')
    return
  }
  try {
    const previous = currentOfflineRoute(selectedDay.value,routeMode.value,true)
    if (previous && candidate.segments.some((segment,index) => !segment.instructions?.length && previous.segments[index]?.instructions?.length)) return
    const rows = loadOfflineRoutes(id).filter(row => row.day !== selectedDay.value || row.mode !== routeMode.value)
    rows.push(candidate)
    localStorage.setItem(offlineRouteStorageKey(id), JSON.stringify(rows))
    offlineRoutesRevision.value++
  } catch { offlineStatus.value = 'Offline-Route konnte nicht gespeichert werden. Gerätespeicher prüfen.' }
}
const offlineRouteNotice = ref('')
const offlineRoutesRevision = ref(0)
const offlineRoutesBusy = ref(false)
const offlineRoutesProgress = ref('')
const offlineDayErrors = ref<Record<string, string>>({})
const staleOfflineRouteCount = computed(() => {
  void offlineRoutesRevision.value
  const id = trips.currentTrip?.id
  if (!id) return 0
  return loadOfflineRoutes(id).filter(row => !validOfflineRoute(row,offlinePlanSignature(row.day),savedRouteKeys(row.day).length-1)).length
})
// Recalculate only outdated, already prepared routes after itinerary edits.
let offlineRefreshTimer: ReturnType<typeof setTimeout> | null = null
const offlinePlanningState = computed(() => JSON.stringify({
  trip: trips.currentTrip?.id,
  days: tripDays.value.map(day => [day.day_date, offlinePlanSignature(day.day_date)])
}))
watch(offlinePlanningState, () => {
  if (offlineRefreshTimer) clearTimeout(offlineRefreshTimer)
  offlineRefreshTimer = setTimeout(async () => {
    offlineRefreshTimer = null
    const id = trips.currentTrip?.id
    if (!id || !navigator.onLine || offlineBusy.value || offlineRoutesBusy.value) return
    const rows = loadOfflineRoutes(id)
    if (!offlineReady.value && !rows.length) return
    if (!offlineRouteDayStatus.value.some(day => day.count >= 2 && !day.ready)) return
    await prepareOfflineDayRoutes(true)
  }, 1500)
})
const offlineRouteModeCounts = computed(() => {
  void offlineRoutesRevision.value
  const rows = trips.currentTrip?.id ? loadOfflineRoutes(trips.currentTrip.id) : []
  const count = (mode: string) => rows.filter(row => row.mode === mode && tripDays.value.some(day=>day.day_date===row.day) && validOfflineRoute(row,offlinePlanSignature(row.day),savedRouteKeys(row.day).length-1)).length
  return { walking: count('walking'), auto: count('auto'), transit: count('transit') }
})
const offlineRouteDayStatus = computed(() => {
  void offlineRoutesRevision.value
  const tripId = trips.currentTrip?.id
  const saved = tripId ? loadOfflineRoutes(tripId) : []
  return tripDays.value.map(day => {
    const stops = [
      ...places.value.filter(place => place.category !== 'hotel' && place.planned_day === day.day_date)
        .map(place => ({ lat: place.latitude, lng: place.longitude })),
      ...activities.value.filter(activity => activity.trip_day_id === day.id)
        .map(activity => ({ lat: activity.latitude, lng: activity.longitude }))
    ]
    const dynamic = ['start','end'].some(r => storedAnchorMode(r as 'start' | 'end',day.day_date) === 'location')
    const missing = ['start','end'].some(r => { const role = r as 'start' | 'end'; return ['hotel','place'].includes(storedAnchorMode(role,day.day_date)) && !fixedAnchor(role,day.day_date) })
    for (const role of ['start','end'] as const) { const p = fixedAnchor(role,day.day_date); if (p) stops.push({lat:p.latitude,lng:p.longitude}) }
    const count = stops.length
    const located = stops.filter(stop => validCoordinates(stop.lat,stop.lng)).length
    const row = saved.find(row => row.day === day.day_date && row.mode === 'auto')
    const modeCount = offlineModes.filter(mode=>validOfflineRoute(saved.find(row=>row.day===day.day_date&&row.mode===mode),offlinePlanSignature(day.day_date),count-1,true)).length
    const ready = !missing && count >= 2 && located === count && modeCount === offlineModes.length
    return { date: day.day_date, count, ready, partial: dynamic && ready, modeCount, status: missing ? 'Start-/Zielort fehlt' : located < count ? 'Koordinaten fehlen' : count < 2 ? (dynamic ? 'Nur dynamischer Abschnitt' : 'Keine Strecke erforderlich') : ready ? (dynamic ? 'Teilweise bereit · Standort online' : 'Aktuell') : modeCount ? modeCount + '/3 Verkehrsarten verfügbar' : row ? 'Veraltet oder unvollständig' : 'Noch nicht gespeichert' }
  })
})
async function prepareOfflineDayRoutes(onlyMissing = false) {
  const tripId = trips.currentTrip?.id
  if (!tripId || offlineRoutesBusy.value || offlinePreparationPaused || offlineCacheDisabled.value) return
  if (!navigator.onLine) { offlineRoutesProgress.value = 'Für die Routenvorbereitung ist eine Internetverbindung erforderlich.'; return }
  offlineRoutesBusy.value = true
  let savedCount = 0, skipped = 0, failed = 0
  const cancelled = () => offlinePreparationPaused || trips.currentTrip?.id !== tripId || !navigator.onLine
  try {
    await loadGoogleMaps()
    const library = await getGoogleMaps().importLibrary('routes') as { Route?: RoutesClass }
    if (!library.Route) throw new Error('Google Routes ist nicht verfügbar.')
    for (const day of tripDays.value) {
      if (cancelled()) return
      const plannedStops = offlineDayStops(day.day_date)
      if (plannedStops.some(stop=>!validCoordinates(stop.lat,stop.lng))) { skipped++; continue }
      const stops = plannedStops.map(stop=>({...stop,lat:Number(stop.lat),lng:Number(stop.lng)}))
      if (['start','end'].some(r => { const role = r as 'start' | 'end'; const mode = storedAnchorMode(role,day.day_date); return ['hotel','place'].includes(mode) && !fixedAnchor(role,day.day_date) })) { skipped++; continue }
      for (const role of ['start','end'] as const) { const p = fixedAnchor(role,day.day_date); if (!p) continue; const point = { id: 'anchor:' + role + ':' + p.id, name: p.name, lat: Number(p.latitude), lng: Number(p.longitude), order: role === 'start' ? -1 : 1000000, start: null, end: null }; if (role === 'start') stops.unshift(point); else stops.push(point) }
      if (stops.length < 2 || stops.length > 24) { skipped++; continue }
      const signature = offlinePlanSignature(day.day_date)
      const cached = loadOfflineRoutes(tripId)
      const modes = offlineModes.filter(mode=>!onlyMissing || !validOfflineRoute(cached.find(row=>row.day===day.day_date&&row.mode===mode),signature,stops.length-1,true))
      if (!modes.length) continue
      const computed = new Map<string,Promise<ComputedRoute|null>>()
      for (const mode of modes) {
        if (mode === modes[0]) offlineDayErrors.value = { ...offlineDayErrors.value, [day.day_date]: '' }
        offlineRoutesProgress.value = 'Route für ' + day.day_date + ' · ' + (mode==='auto'?'Kombi':mode==='transit'?'ÖPNV':'Fuß') + ' wird vorbereitet …'
        try {
          const segments: OfflineRouteSegment[] = []
          const metrics: RouteLegMetric[] = []
          const connections: TransitConnection[] = []
          for (let index = 0; index < stops.length - 1; index++) {
            if (cancelled()) return
            const from = stops[index]!, to = stops[index + 1]!
            const compute = (travelMode: 'WALKING' | 'TRANSIT' | 'DRIVING'): Promise<ComputedRoute | null> => {
              const localKey = index + ':' + travelMode
              const previous = computed.get(localKey)
              if (previous) return previous
              const promise = (async () => {
              if (cancelled()) return null
              const request: Record<string, unknown> = {
                origin: { lat: from.lat, lng: from.lng },
                destination: { lat: to.lat, lng: to.lng },
                travelMode,
                fields: ['path', 'distanceMeters', 'durationMillis', 'legs']
              }
              if (travelMode === 'TRANSIT') setPlannedTransitRequest(request,day.day_date,to.start||to.end,from.end||from.start)
              return requestPlannedRoute(library.Route!,request,day.day_date)
              })()
              computed.set(localKey,promise)
              return promise
            }
            const targetIndex = plannedStops.findIndex(stop=>stop.id===to.id)
            const legMode = offlineLegMode(mode,stopTravelMode(to.id),targetIndex>0)
            let walking: ComputedRoute | null = null, transit: ComputedRoute | null = null, driving: ComputedRoute | null = null
            if (legMode === 'driving') driving = await compute('DRIVING')
            if (legMode !== 'driving' && legMode !== 'transit') {
              try { walking = await compute('WALKING') } catch (error) { if (legMode === 'walking') throw error }
            }
            if (legMode !== 'driving' && legMode !== 'walking') {
              try { transit = await compute('TRANSIT') } catch (error) { if (legMode === 'transit') throw error }
            }
            const useTransit = legMode === 'transit' || (legMode === 'auto' && !!transit && (!walking || (transit.durationMillis ?? Infinity) + 300000 < (walking.durationMillis ?? Infinity)))
            const chosen = legMode === 'driving' ? driving : useTransit ? transit : walking
            if (!chosen || chosen.durationMillis == null) throw new Error('Keine Verbindung für Abschnitt ' + (index + 1))
            const coordinates = (chosen.path || []).map(point => {
              const p = point as unknown as { lat: number | (() => number); lng: number | (() => number) }
              return [Number(typeof p.lng === 'function' ? p.lng() : p.lng), Number(typeof p.lat === 'function' ? p.lat() : p.lat)] as [number, number]
            }).filter(point => point.every(Number.isFinite))
            if (coordinates.length < 2) throw new Error('Keine Routengeometrie für Abschnitt ' + (index + 1))
            segments.push({ mode: legMode === 'driving' ? 'driving' : useTransit ? 'transit' : 'walking', coordinates, instructions: (chosen.legs || []).flatMap(leg => (leg.steps || []).map(step => ({ text: (step.navigationInstruction?.instructions || step.instructions || '').replace(/<[^>]*>/g, ' ').trim(), distance: step.distanceMeters || 0 }))) })
            if (useTransit) connections.push(...extractOfflineTransitConnections([chosen], [from.name, to.name]).map(connection => ({ ...connection, section: index + 1 })))
            metrics.push({ mode: legMode === 'driving' ? 'driving' : useTransit ? 'transit' : 'walking', distanceMeters: chosen.distanceMeters || 0, durationMillis: chosen.durationMillis || 0 })
          }
          if (cancelled()) return
          if (trips.currentTrip?.id !== tripId || signature !== offlinePlanSignature(day.day_date)) throw new Error('Tagesplan wurde während der Berechnung geändert.')
          const candidate: OfflineRouteEntry = { schema:offlineSchema, day:day.day_date, mode, savedAt:new Date().toISOString(), planSignature:signature, segments, metrics, connections }
          if (!validOfflineRoute(candidate,signature,stops.length-1,true)) throw new Error('Unvollständige Route; bisheriges Paket bleibt erhalten.')
          const rows = loadOfflineRoutes(tripId).filter(row => row.day !== day.day_date || row.mode !== mode)
          rows.push(candidate)
          localStorage.setItem(offlineRouteStorageKey(tripId), JSON.stringify(rows))
          offlineRoutesRevision.value++
          savedCount++
        } catch (error) {
          if (cancelled()) return
          failed++
          offlineDayErrors.value = { ...offlineDayErrors.value, [day.day_date]: error instanceof Error ? error.message : String(error) }
          console.warn('Offline-Route ' + day.day_date, error)
        }
      }
    }
    offlineRoutesProgress.value = savedCount + ' Routenpaket(e) gespeichert, ' + skipped + ' übersprungen, ' + failed + ' fehlgeschlagen.'
    if (offlineVisible.value && offlineMapInstance) renderOfflineRoute(offlineMapInstance)
  } catch (error) {
    offlineRoutesProgress.value = error instanceof Error ? error.message : 'Routenvorbereitung fehlgeschlagen.'
  } finally { offlineRoutesBusy.value = false }
}
function renderOfflineRoute(map: OfflineMap) {
  const style = map.getStyle?.()
  if (!style) return
  const previous = style.layers?.filter((layer: { id: string }) => layer.id.startsWith('offline-route-')) || []
  for (const layer of previous) map.removeLayer(layer.id)
  const sources = Object.keys(style.sources || {}).filter(key => key.startsWith('offline-route-'))
  for (const source of sources) map.removeSource(source)
  offlineRouteNotice.value = ''
  if (directNavigationActive.value || !routeVisible.value) { if (offlineVisible.value) { transitConnections.value = []; transitMetrics.value = [] }; return }
  const id = trips.currentTrip?.id
  if (!id) return
  const dynamicStart = routeStart.value === 'location'
  const dynamicEnd = routeEnd.value === 'location'
  const rows = loadOfflineRoutes(id)
  const previousRoute = rows.find(row => row.day === selectedDay.value && row.mode === routeMode.value)
  const selected = currentOfflineRoute(selectedDay.value,routeMode.value)
  if (!selected) {
    transitConnections.value = []
    transitMetrics.value = []
    offlineRouteNotice.value = previousRoute ? 'Die gespeicherte Offline-Route ist nach einer Änderung der Tagesplanung veraltet. Bitte online aktualisieren.' : 'Für ' + (routeMode.value === 'auto' ? 'Kombi' : routeMode.value === 'transit' ? 'ÖPNV' : 'Fuß') + ' ist an diesem Tag keine Offline-Route gespeichert. Bitte diese Route vorher online berechnen.'
    return
  }
  const fullKeys = savedRouteKeys(selectedDay.value)
  const activeKeys = routeAgendaStops.value.filter(stop => stop.key !== 'start-location' && stop.key !== 'end-location').map(stop => stop.key)
  const indices = activeKeys.slice(1).map((key,i) => savedLegIndex(fullKeys,activeKeys[i]!,key))
  const visibleIndices = activeTab.value === 'today' ? indices.filter(i => i >= 0) : selected.segments.map((_,i) => i)
  transitConnections.value = (selected.connections || []).filter(c => visibleIndices.includes(c.section-1)).map(c => ({ ...c, section: (activeTab.value === 'today' ? indices.indexOf(c.section-1)+1 : c.section) + (dynamicStart ? 1 : 0) }))
  transitMetrics.value = selected.metrics || []
  if (dynamicStart || dynamicEnd) offlineRouteNotice.value = 'Teilweise bereit: bekannte Strecken sind offline verfügbar. Der Abschnitt vom oder zum aktuellen Standort benötigt Internet.'
  if (activeTab.value === 'today' && indices.some(i => i < 0)) offlineRouteNotice.value = (offlineRouteNotice.value ? offlineRouteNotice.value + ' ' : '') + 'Neue Verbindungen zwischen verbleibenden Stopps benötigen Internet.'
  for (const [index, segment] of selected.segments.entries()) {
    if (!visibleIndices.includes(index)) continue
    const sourceId = 'offline-route-' + index
    map.addSource(sourceId, { type: 'geojson', data: {
      type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: segment.coordinates }
    } })
    map.addLayer({ id: sourceId, type: 'line', source: sourceId,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': segment.mode === 'transit' ? '#2563eb' : segment.mode === 'driving' ? '#d97706' : '#2f625d', 'line-width': 5, 'line-opacity': .95 }
    })
  }
  const points = selected.segments.filter((_,i) => visibleIndices.includes(i)).flatMap(segment => segment.coordinates)
  if (points.length > 1 && !normalMapFollowing.value) {
    const lngs = points.map(point => point[0])
    const lats = points.map(point => point[1])
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 65, maxZoom: 16, duration: 650 })
  }
  offlineStatus.value = 'Gespeicherte Route vom ' + new Date(selected.savedAt).toLocaleString('de-DE') + ' angezeigt.'
}

let routePolylines: RoutesPolyline[] = []
let routeRequestId = 0
let cachedRoute: { key: string; segments: ComputedRoute[]; metrics: RouteLegMetric[]; connections: TransitConnection[]; summary: string } | null = null
function routeCacheKey(): string { return JSON.stringify({ scope: activeTab.value === 'today' ? 'remaining' : 'full', timeZone: transitTimeZone(), trip: trips.currentTrip?.id, day: selectedDay.value, start: routeStart.value, end: routeEnd.value, anchors: [anchorPlace('start'), anchorPlace('end')], mode: routeMode.value, travelModes: activeRouteStops.value.map(stop => [stop.id,stopTravelMode(stop.id)]), stops: activeRouteStops.value.map(stop => [stop.id, stop.planned_order, stop.start_time, stop.end_time, stopCoordinates(stop)]), hotelStart: dayHotel('start')?.id, hotelEnd: dayHotel('end')?.id, location: routeStart.value === 'location' || routeEnd.value === 'location' ? userLocation.value : null }) }
function hideRouteDisplay() { routeRequestId++; routeVisible.value = false; routeBusy.value = false; clearRoutePolylines(); if (offlineVisible.value && offlineMapInstance) renderOfflineRoute(offlineMapInstance) }
function clearRouteCache() { cachedRoute = null; transitMetrics.value = []; transitConnections.value = []; routeSummary.value = ''; transitLastUpdated.value = null; transitChangeWarnings.value = {}; transitRefreshNotice.value = '' }
function getCachedRoute() { return cachedRoute }
function expiredTransitRoute(route: ComputedRoute): boolean {
  const departures = (route.legs || []).flatMap(leg => leg.steps || [])
    .map(step => step.transitDetails?.departureTime)
    .filter((time): time is Date | string => Boolean(time))
    .map(time => new Date(time).getTime()).filter(Number.isFinite)
  return departures.length > 0 && Math.min(...departures) < Date.now() - 60000
}
function currentTransitConnections(connections: TransitConnection[]): TransitConnection[] {
  return connections.filter(connection => !connection.departureEpoch || connection.departureEpoch >= Date.now() - 60000)
}
function transitSignature(connections: TransitConnection[], section: number): string { return JSON.stringify(connections.filter(connection => connection.section === section).map(connection => [connection.line, connection.headsign, connection.from, connection.to, connection.departure, connection.arrival])) }
function transitMapsUrl(index: number): string {
  const from = routeAgendaStops.value[index]?.stop
  const to = routeAgendaStops.value[index + 1]?.stop
  const point = (entry: typeof from, fallback: string) => { const coords = entry ? stopCoordinates(entry) : null; return coords ? coords.lat + ',' + coords.lng : fallback }
  const origin = point(from, routeAgendaStops.value[index]?.name || '')
  const destination = point(to, routeAgendaStops.value[index + 1]?.name || '')
  return 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(origin) + '&destination=' + encodeURIComponent(destination) + '&travelmode=transit'
}
async function refreshTransitConnections() {
  if (directNavigationActive.value || transitRefreshBusy.value || routeBusy.value || !cachedRoute || routeMode.value === 'walking') return
  const snapshot = cachedRoute
  transitRefreshBusy.value = true
  transitRefreshNotice.value = ''
  // Preserve the last valid connections if the fresh request fails.
  cachedRoute = null
  routeVisible.value = true
  try {
    await showWalkingRoute(true)
    if (directNavigationActive.value) return
    if (routeError.value || !cachedRoute) {
      cachedRoute = snapshot
      transitConnections.value = currentTransitConnections(snapshot.connections)
      transitMetrics.value = snapshot.metrics
      routeSummary.value = snapshot.summary
      transitRefreshNotice.value = 'Aktualisierung fehlgeschlagen. Alte Verbindungen werden nicht als aktuell angezeigt. Bitte erneut versuchen.'
      routeError.value = ''
      renderRoute(snapshot.segments, snapshot.metrics, currentTransitConnections(snapshot.connections), snapshot.summary)
      return
    }
    const refreshed = getCachedRoute()
    if (!refreshed) return
    const warnings: Record<number, string> = {}
    for (const metric of refreshed.metrics.entries()) {
      const [index, leg] = metric
      if (leg.mode !== 'transit') continue
      const previous = transitSignature(snapshot.connections, index + 1)
      const current = transitSignature(refreshed.connections, index + 1)
      if (previous && current && previous !== current) warnings[index + 1] = '⚠️ Die Verbindung hat sich seit der letzten Abfrage geändert. Bitte Linie und Abfahrtszeit prüfen.'
    }
    transitChangeWarnings.value = warnings
    transitLastUpdated.value = new Date()
    transitRefreshNotice.value = Object.keys(warnings).length ? 'Verbindungen aktualisiert – Änderungen erkannt.' : 'Verbindungen aktualisiert – keine Änderungen erkannt.'
  } finally { transitRefreshBusy.value = false }
}
function renderRoute(segments: ComputedRoute[], metrics: RouteLegMetric[], connections: TransitConnection[], summary: string) {
  if (!map || !routeVisible.value || directNavigationActive.value) return
  clearRoutePolylines()
  transitMetrics.value = metrics
  transitConnections.value = connections
  routeSummary.value = summary
  const bounds = new (getGoogleMaps().LatLngBounds)()
  for (const [index, segment] of segments.entries()) {
    const lines = segment.createPolylines({ polylineOptions: { strokeColor: metrics[index]?.mode === 'transit' ? '#2563eb' : metrics[index]?.mode === 'driving' ? '#d97706' : '#2f625d', strokeOpacity: 0.95, strokeWeight: 6, zIndex: 10 } })
    for (const line of lines) { line.setMap(map); routePolylines.push(line) }
    for (const point of segment.path || []) bounds.extend(point)
  }
  if (!normalMapFollowing.value && segments.some(segment => segment.path?.length)) map.fitBounds(bounds, 70)
}
function clearRoutePolylines() {
  for (const line of routePolylines) line.setMap(null)
  routePolylines = []
}
function stopCoordinates(stop: DayStop): RoutePoint | null {
  if (stop.directCoordinates) return stop.directCoordinates
  const lat = stop.place?.latitude ?? stop.activity?.latitude
  const lng = stop.place?.longitude ?? stop.activity?.longitude
  return lat == null || lng == null || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)) ? null : { lat: Number(lat), lng: Number(lng) }
}
function dayHotel(role: 'start' | 'end' = 'start', date = selectedDay.value): TripPlace | undefined {
  const hotels = places.value.filter(p => p.category === 'hotel' && p.stay_from && p.stay_until && p.stay_from <= date && p.stay_until >= date && p.latitude != null && p.longitude != null).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  if (hotels.length < 2) return hotels[0]
  return role === 'end' ? hotels.find(h => h.stay_from === date) || hotels[hotels.length - 1] : hotels.find(h => h.stay_until === date) || hotels[0]
}
function hideWalkingRoute() {
  routeRequestId++
  routeVisible.value = false
  routeBusy.value = false
  routeError.value = ''
  clearRouteCache()
  clearRoutePolylines()
  // MapLibre uses independent layers, not Google polylines.
  if (offlineVisible.value && offlineMapInstance) {
    try { renderOfflineRoute(offlineMapInstance) } catch (error) { console.warn('Offline-Route konnte nicht ausgeblendet werden', error) }
  }
}
async function showWalkingRoute(forceTransit=false) {
  if (directNavigationActive.value) return
  if (offlineVisible.value || !navigator.onLine) {
    routeBusy.value = false
    routeError.value = ''
    if (offlineVisible.value && offlineMapInstance) {
      try { renderOfflineRoute(offlineMapInstance) } catch (error) { console.warn('Offline-Route konnte nicht geladen werden', error) }
    }
    return
  }
  if (!map) return
  const requestId = ++routeRequestId
  routeBusy.value = true
  routeError.value = ''
  transitRefreshNotice.value = ''
  routeSummary.value = ''
  transitConnections.value = []
  transitMetrics.value = []
  clearRoutePolylines()
  const key = routeCacheKey()
  if (!forceTransit && cachedRoute?.key === key && !cachedRoute.segments.some((segment,index)=>cachedRoute?.metrics[index]?.mode==='transit'&&expiredTransitRoute(segment))) {
    saveOfflineRoute(cachedRoute.segments, cachedRoute.metrics, cachedRoute.connections)
    renderRoute(cachedRoute.segments, cachedRoute.metrics, cachedRoute.connections, cachedRoute.summary)
    routeBusy.value = false
    return
  }
  const stops = activeRouteStops.value.map(stopCoordinates)
  if (stops.some(p => !p)) {
    routeError.value = 'Mindestens ein Stopp hat keine Kartenkoordinaten.'
    routeBusy.value = false
    return
  }
  const points = stops as RoutePoint[]
  if (!points.length) { routeError.value = activeTab.value === 'today' ? 'Alle geplanten Orte sind besucht oder keine Stopps vorhanden.' : 'Für diesen Tag sind keine Stopps vorhanden.'; routeBusy.value = false; return }
  if (points.length > 24) { routeError.value = 'Maximal 24 Stopps können in einer Route berechnet werden.'; routeBusy.value = false; return }
  let origin: RoutePoint
  if (routeStart.value === 'location') {
    if (!userLocation.value) { routeError.value = 'Aktueller Standort nicht verfügbar. Bitte Standortfreigabe prüfen.'; routeBusy.value = false; return }
    origin = userLocation.value
  } else if (routeStart.value === 'place') {
    const p = anchorPlace('start'); if (!p) { routeError.value = 'Startort fehlt.'; routeBusy.value = false; return }; origin = { lat: Number(p.latitude), lng: Number(p.longitude) }
  } else if (routeStart.value === 'hotel') {
    const hotel = dayHotel()
    if (!hotel) { routeError.value = 'Für diesen Tag ist keine Unterkunft mit Standort hinterlegt.'; routeBusy.value = false; return }
    origin = { lat: Number(hotel.latitude), lng: Number(hotel.longitude) }
  } else origin = points[0]!
  const destinations = routeStart.value === 'first' ? points.slice(1) : [...points]
  if (routeEnd.value === 'location') {
    if (!userLocation.value) { routeError.value = 'Aktueller Standort als Endpunkt nicht verfügbar.'; routeBusy.value = false; return }
    destinations.push(userLocation.value)
  } else if (routeEnd.value === 'place') {
    const p = anchorPlace('end'); if (!p) { routeError.value = 'Zielort fehlt.'; routeBusy.value = false; return }; destinations.push({ lat: Number(p.latitude), lng: Number(p.longitude) })
  } else if (routeEnd.value === 'hotel') {
    const hotel = dayHotel('end')
    if (!hotel) { routeError.value = 'Für diesen Tag ist keine Unterkunft als Endpunkt hinterlegt.'; routeBusy.value = false; return }
    destinations.push({ lat: Number(hotel.latitude), lng: Number(hotel.longitude) })
  }
  const stopNames = [routeStart.value === 'place' ? anchorPlace('start')?.name || 'Startort' : routeStart.value === 'location' ? 'Aktueller Standort' : routeStart.value === 'hotel' ? 'Unterkunft' : activeRouteStops.value[0]?.name || 'Erster Stopp', ...activeRouteStops.value.slice(routeStart.value === 'first' ? 1 : 0).map(stop => stop.name)]
  if (routeEnd.value !== 'last') stopNames.push(routeEnd.value === 'place' ? anchorPlace('end')?.name || 'Zielort' : routeEnd.value === 'hotel' ? 'Unterkunft' : 'Aktueller Standort')
  if (!destinations.length) { routeError.value = 'Für eine Route werden mindestens zwei unterschiedliche Punkte benötigt.'; routeBusy.value = false; return }
  try {
    await loadGoogleMaps()
    const routesLibrary = await getGoogleMaps().importLibrary('routes') as { Route?: RoutesClass }
    if (!routesLibrary.Route) throw new Error('Google Routes Library konnte nicht geladen werden.')
    const mode = routeMode.value
    const segments: ComputedRoute[] = []
    const metrics: RouteLegMetric[] = []
    const routePoints = [origin, ...destinations]
    for (let index = 0; index < routePoints.length - 1; index++) {
      if (requestId !== routeRequestId || !routeVisible.value) return
      const from = routePoints[index]!
      const to = routePoints[index + 1]!
      const compute = async (travelMode: 'WALKING' | 'TRANSIT' | 'DRIVING'): Promise<ComputedRoute | null> => {
        const request: Record<string, unknown> = {
          origin: from, destination: to, travelMode,
          fields: ['path', 'distanceMeters', 'durationMillis', 'legs'],
        }
        if (travelMode === 'TRANSIT') {
          const targetStop = activeRouteStops.value[index + (routeStart.value === 'first' ? 1 : 0)]
          const sourceStop = activeRouteStops.value[index - (routeStart.value === 'first' ? 0 : 1)]
          setPlannedTransitRequest(request,selectedDay.value,targetStop?.start_time||targetStop?.end_time,sourceStop?.end_time||sourceStop?.start_time,routeStart.value==='location'&&index===0)
        }
        return requestPlannedRoute(routesLibrary.Route!,request,selectedDay.value,forceTransit&&travelMode==='TRANSIT')
      }
      // The selector describes the journey TO a stop. A hotel/location start
      // has no preceding day stop, so its first leg uses the global route mode.
      const targetIndex = index + (routeStart.value === 'first' ? 1 : 0)
      const override = targetIndex > 0 && targetIndex < activeRouteStops.value.length
        ? stopTravelMode(activeRouteStops.value[targetIndex]!.id) : 'auto'
      const plannedTarget = targetIndex > 0 && targetIndex < activeRouteStops.value.length ? activeRouteStops.value[targetIndex] : undefined
      const adjacent = plannedTarget && dayStops.value.findIndex(stop => stop.id === plannedTarget.id) === dayStops.value.findIndex(stop => stop.id === activeRouteStops.value[targetIndex - 1]?.id) + 1
      const plannedRoute = plannedTarget && adjacent && (override !== 'auto' || mode === 'auto') ? independentLegRoutes.get(plannedTarget.id) : undefined
      const plannedMetric = plannedTarget ? independentLegMetrics.value[plannedTarget.id] : undefined
      const legMode = offlineLegMode(mode,override,true)
      if (plannedRoute && plannedMetric && legModeMatches(legMode,plannedMetric.mode) && !(plannedMetric.mode === 'transit' && (forceTransit || expiredTransitRoute(plannedRoute)))) {
        segments.push(plannedRoute)
        metrics.push(plannedMetric)
        continue
      }
      let walking: ComputedRoute | null = null
      let transit: ComputedRoute | null = null
      let driving: ComputedRoute | null = null
      if (legMode === 'driving') driving = await compute('DRIVING')
      else {
        if (legMode !== 'transit') {
          try { walking = await compute('WALKING') } catch (cause) { if (legMode === 'walking') throw cause }
        }
        if (legMode !== 'walking') {
          try { transit = await compute('TRANSIT') } catch (cause) { if (legMode === 'transit') throw cause }
        }
      }
      const walkMinutes = walking?.durationMillis != null ? walking.durationMillis / 60000 : Infinity
      const transitMinutes = transit?.durationMillis != null ? transit.durationMillis / 60000 : Infinity
      const useTransit = legMode === 'transit' || (legMode === 'auto' && !!transit && (!walking || transitMinutes + 5 < walkMinutes))
      const chosen = legMode === 'driving' ? driving : useTransit ? transit : walking
      if (!chosen) throw new Error('Für Abschnitt ' + (index + 1) + ' wurde keine ' + (legMode === 'driving' ? 'Autoroute' : legMode === 'walking' ? 'Fußroute' : legMode === 'transit' ? 'ÖPNV-Verbindung' : 'Route') + ' gefunden.')
      if (useTransit && expiredTransitRoute(chosen)) throw new Error('Die ermittelte ÖPNV-Verbindung ist bereits abgefahren. Bitte aktualisieren.')
      segments.push(chosen)
      metrics.push({ distanceMeters: chosen.distanceMeters || 0, durationMillis: chosen.durationMillis || 0, mode: legMode === 'driving' ? 'driving' : useTransit ? 'transit' : 'walking' })
    }
    if (requestId !== routeRequestId || !routeVisible.value || !map) return
    let connections: TransitConnection[] = []
    if (metrics.some(metric => metric.mode === 'transit')) {
      connections = segments.flatMap((segment, section) =>
        (segment.legs || []).flatMap(leg => (leg.steps || []).flatMap(step => {
          const details = step.transitDetails
          if (!details) return []
          const line = details.transitLine
          return [{
            section: section + 1,
            fromStop: stopNames[section] || 'Start',
            toStop: stopNames[section + 1] || 'Ziel',
            line: line?.shortName || line?.name || 'ÖPNV',
            icon: transitIcon(line?.vehicle?.vehicleType || line?.vehicle?.type),
      position: transitStopPosition(details.departureStop?.location),
      vehicleType: line?.vehicle?.vehicleType || line?.vehicle?.type,
            headsign: details.headsign || '',
            from: details.departureStop?.name || '',
            to: details.arrivalStop?.name || '',
            departure: transitClock(details.departureTime),
            departureEpoch: details.departureTime ? new Date(details.departureTime).getTime() : undefined,
            arrival: transitClock(details.arrivalTime),
            stops: details.stopCount || 0,
          }]
        }))
      )
    }
    const distance = segments.reduce((sum, segment) => sum + (segment.distanceMeters || 0), 0)
    const duration = segments.reduce((sum, segment) => sum + (segment.durationMillis || 0), 0)
    const summary = legDistance(distance) + ' · ' + legDuration(duration) + ' · 🚶 ' + metrics.filter(item => item.mode === 'walking').length + ' · 🚇 ' + metrics.filter(item => item.mode === 'transit').length + ' · 🚗 ' + metrics.filter(item => item.mode === 'driving').length
    cachedRoute = { key, segments, metrics, connections, summary }
    saveOfflineRoute(segments, metrics, connections)
    transitLastUpdated.value = new Date()
    renderRoute(segments, metrics, connections, summary)
  } catch (cause) {
    if (requestId === routeRequestId) {
      clearRoutePolylines()
      routeError.value = cause instanceof Error ? cause.message : 'Routenberechnung fehlgeschlagen.'
    }
  } finally {
    if (requestId === routeRequestId) routeBusy.value = false
  }
}
function toggleWalkingRoute() {
  if (directNavigationActive.value) return
  mobilePlacesOpen.value = false
  if (routeVisible.value) hideWalkingRoute()
  else { pauseMapLocationFollow(); routeVisible.value = true; void showWalkingRoute() }
}
let routeRefreshTimer: ReturnType<typeof setTimeout> | null = null
watch([selectedDay, routeStart, routeEnd, routeMode, activeRouteStops, activeTab, destinationCountry, () => JSON.stringify([routeStart.value === 'hotel' ? dayHotel('start') : null, routeEnd.value === 'hotel' ? dayHotel('end') : null].map(hotel => hotel ? [hotel.id, hotel.latitude, hotel.longitude] : null))], () => {
  if (offlineVisible.value && offlineMapInstance) {
    try { renderOfflineRoute(offlineMapInstance) } catch (error) { console.warn('Offline-Routenwechsel fehlgeschlagen', error) }
  } else if (routeVisible.value && navigator.onLine) {
    routeRequestId++
    if (routeRefreshTimer) clearTimeout(routeRefreshTimer)
    routeRefreshTimer=setTimeout(()=>{routeRefreshTimer=null;if(routeVisible.value&&navigator.onLine)void showWalkingRoute()},120)
  }
})

const dayPlanList = ref<HTMLElement | null>(null)
const activityMarkers = new Map<string, AdvancedMarkerInstance>()
const activeActivity = ref<Activity | null>(null)
const activityPosition = ref<{ lat: number; lng: number } | null>(null)
function dayStopNumber(id: string) {
  const index = dayStops.value.findIndex(stop => stop.id === id)
  return index < 0 ? null : index + 1
}
async function focusActivity(activity: Activity) {
  pauseMapLocationFollow()
  closePlacePopup()
  const sequence = placeFocusSequence
  activeActivity.value = activity
  let lat = activity.latitude
  let lng = activity.longitude
  if (lat == null || lng == null) {
    try {
      const position = await geocodeDestination(activity.address || activity.meeting_place_name || '')
      lat = position.lat
      lng = position.lng
    } catch { /* no geocodable meeting point */ }
  }
  if (sequence !== placeFocusSequence || activeActivity.value?.id !== activity.id) return
  activityPosition.value = lat != null && lng != null ? { lat: Number(lat), lng: Number(lng) } : null
  if (activityPosition.value && offlineVisible.value && offlineMapInstance) {
    offlineMapInstance.flyTo({ center: [activityPosition.value.lng, activityPosition.value.lat], zoom: Math.max(offlineMapInstance.getZoom(), 16) })
  } else if (activityPosition.value && map) {
    map.panTo(activityPosition.value)
    map.setZoom(Math.max(map.getZoom() || 0, 16))
  }
}
let activityMarkerRefreshRevision = 0
async function refreshActivityMarkers() {
  const revision = ++activityMarkerRefreshRevision
  const targetMap = map
  if (!targetMap) {
    for (const marker of activityMarkers.values()) marker.map = null
    activityMarkers.clear()
    return
  }
  const { AdvancedMarkerElement } = await getMarkerLibrary()
  // Tab changes, realtime updates and completion can refresh concurrently.
  // Only the latest request may replace the markers, after the library resolves.
  if (revision !== activityMarkerRefreshRevision || map !== targetMap || realtimeDisposed) return
  for (const marker of activityMarkers.values()) marker.map = null
  activityMarkers.clear()
  for (const activity of activities.value) {
    // Activities belong to a specific day; never show markers from other days.
    if (nearbyMapActive.value || activeTab.value === 'places' || !selectedDayRecord.value || activity.trip_day_id !== selectedDayRecord.value.id) continue
    if (activity.latitude == null || activity.longitude == null) continue
    const element = document.createElement('div')
    element.className = 'v3-activity-pin' + (activity.completed ? ' v3-activity-pin--completed' : '')
    element.dataset.activityId = activity.id
    const day = tripDays.value.find(item => item.id === activity.trip_day_id)
    const number = day?.day_date === selectedDay.value ? dayStopNumber('activity:' + activity.id) : null
    element.textContent = activity.completed ? '✓' : number ? String(number) : '🎟'
    const marker = new AdvancedMarkerElement({ map: targetMap, position: { lat: Number(activity.latitude), lng: Number(activity.longitude) }, title: activity.name, content: element, gmpClickable: true, zIndex: number ? 500 + number : 80 })
    marker.addEventListener('gmp-click', () => { void focusActivity(activity) })
    activityMarkers.set(activity.id, marker)
  }
}
const dragOrder = ref<string[] | null>(null)
const renderedDayStops = computed(() => {
  if (!dragOrder.value) return dayStops.value
  const byId = new Map(dayStops.value.map(stop => [stop.id, stop]))
  return dragOrder.value.map(id => byId.get(id)).filter((stop): stop is DayStop => !!stop)
})
type StopDrag = { pointerId: number; sourceId: string; startY: number; ghost: HTMLElement | null; handle: HTMLElement; original: string[] }
let stopDrag: StopDrag | null = null
function clearStopDrag() {
  const drag = stopDrag
  stopDrag = null
  dragOrder.value = null
  if (drag) {
    try { if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId) } catch { /* Element may already be detached */ }
    drag.ghost?.remove()
  }
  document.querySelectorAll('.day-plan-ghost').forEach(ghost => ghost.remove())
}
function onStopPointerDown(event: PointerEvent, id: string) {
  if (!trips.canEditContent || dayPlanSaving.value || (event.button !== undefined && event.button !== 0)) return
  const handle = event.currentTarget as HTMLElement
  const row = handle.closest<HTMLElement>('.day-plan-stop')
  if (!row) return
  event.preventDefault()
  removeStopPointerListeners()
  clearStopDrag()
  const rect = row.getBoundingClientRect()
  const ghost = row.cloneNode(true) as HTMLElement
  ghost.classList.add('day-plan-ghost')
  ghost.style.left = rect.left + 'px'
  ghost.style.top = rect.top + 'px'
  ghost.style.width = rect.width + 'px'
  ghost.style.height = rect.height + 'px'
  // The floating clone lives outside the scoped Vue component. Preserve the
  // computed typography explicitly so it looks identical while dragging.
  const copyTypography = (source: Element, target: HTMLElement) => {
    const style = window.getComputedStyle(source)
    target.style.fontFamily = style.fontFamily
    target.style.fontSize = style.fontSize
    target.style.fontWeight = style.fontWeight
    target.style.fontStyle = style.fontStyle
    target.style.lineHeight = style.lineHeight
    target.style.letterSpacing = style.letterSpacing
    target.style.color = style.color
  }
  copyTypography(row, ghost)
  const originalText = row.querySelector<HTMLElement>('.day-plan-stop__place')
  const ghostText = ghost.querySelector<HTMLElement>('.day-plan-stop__place')
  if (originalText && ghostText) {
    copyTypography(originalText, ghostText)
    const originalChildren = originalText.querySelectorAll<HTMLElement>('span, small, strong')
    const ghostChildren = ghostText.querySelectorAll<HTMLElement>('span, small, strong')
    originalChildren.forEach((child, index) => {
      if (ghostChildren[index]) copyTypography(child, ghostChildren[index])
    })
  }
  document.body.appendChild(ghost)
  row.classList.add('day-plan-stop--dragging')
  const original = dayStops.value.map(stop => stop.id)
  dragOrder.value = [...original]
  stopDrag = { pointerId: event.pointerId, sourceId: id, startY: event.clientY, ghost, handle, original }
  handle.setPointerCapture(event.pointerId)
  window.addEventListener('pointerup', onGlobalStopPointerUp, { once: true })
  window.addEventListener('pointercancel', onGlobalStopPointerCancel, { once: true })
}
function onGlobalStopPointerUp(event: PointerEvent) { void onStopPointerEnd(event) }
function onGlobalStopPointerCancel(event: PointerEvent) { void onStopPointerEnd(event, true) }
function removeStopPointerListeners() {
  window.removeEventListener('pointerup', onGlobalStopPointerUp)
  window.removeEventListener('pointercancel', onGlobalStopPointerCancel)
}
async function onStopPointerMove(event: PointerEvent) {
  const drag = stopDrag
  if (!drag || drag.pointerId !== event.pointerId) return
  event.preventDefault()
  if (drag.ghost) drag.ghost.style.transform = 'translateY(' + (event.clientY - drag.startY) + 'px)'
  const rows = [...(dayPlanList.value?.querySelectorAll<HTMLElement>('.day-plan-stop') || [])]
  const ordered = dragOrder.value
  if (!ordered) return
  const candidates = rows.filter(row => row.dataset.dayStopId !== drag.sourceId)
  let targetIndex = candidates.findIndex(row => event.clientY < row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2)
  if (targetIndex < 0) targetIndex = candidates.length
  const next = ordered.filter(id => id !== drag.sourceId)
  next.splice(targetIndex, 0, drag.sourceId)
  if (next.some((id, index) => id !== ordered[index])) {
    const before = new Map(rows.map(row => [row.dataset.dayStopId, row.getBoundingClientRect().top]))
    dragOrder.value = next
    await nextTick()
    if (stopDrag !== drag) return
    dayPlanList.value?.querySelectorAll<HTMLElement>('.day-plan-stop').forEach(row => {
      if (row.dataset.dayStopId === drag.sourceId) return
      const previous = before.get(row.dataset.dayStopId)
      if (previous == null) return
      const delta = previous - row.getBoundingClientRect().top
      if (Math.abs(delta) > 1) row.animate([{ transform: 'translateY(' + delta + 'px)' }, { transform: 'translateY(0)' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' })
    })
  }
}
async function onStopPointerEnd(event: PointerEvent, cancelled = false) {
  const drag = stopDrag
  if (!drag || drag.pointerId !== event.pointerId) return
  const newOrder = dragOrder.value ? [...dragOrder.value] : null
  removeStopPointerListeners()
  clearStopDrag()
  if (cancelled || !newOrder || newOrder.every((id, i) => id === drag.original[i])) return
  const trip = trips.currentTrip
  const day = selectedDayRecord.value
  if (!trip || !day) return
  dayPlanSaving.value = true
  dayPlanError.value = ''
  try {
    for (let i = 0; i < newOrder.length; i++) {
      const key = newOrder[i]
      if (key.startsWith('activity:')) {
        const activity = activities.value.find(a => a.id === key.slice(9))
        if (!activity || activity.planned_order === i + 1) continue
        const { error } = await supabase.from('trip_activities').update({ planned_order: i + 1 }).eq('id',activity.id).eq('trip_id',trip.id)
        if (error) throw error
        activity.planned_order = i + 1
      } else {
        const stop = places.value.find(p => p.id === key.slice(6))
        if (!stop || stop.planned_order === i + 1) continue
        await updateTripPlacePlanning(trip.id, stop, day.id, i + 1, stop.start_time, stop.end_time)
        stop.planned_order = i + 1
      }
    }
    offlineRoutesRevision.value++
    refreshMarkerAppearances()
    await refreshActivityMarkers()
  } catch (cause) {
    dayPlanError.value = cause instanceof Error ? cause.message : 'Reihenfolge konnte nicht gespeichert werden.'
    places.value = await listTripPlaces(trip.id)
    await loadActivities()
  } finally { dayPlanSaving.value = false }
}
const searchQuery = ref('')
const mobilePlacesOpen = ref(initialMore)

let lastPlanDay = 'unplanned'
let todaySelectionDate: string | null = null
let restoreTodayRoute = false
function firstTripDay() {
  return [...tripDays.value].sort((a, b) => a.day_date.localeCompare(b.day_date))[0]?.day_date || 'unplanned'
}
const orderedTripDays = computed(() => [...tripDays.value].sort((a, b) => a.day_date.localeCompare(b.day_date)))
function selectDefaultTodayDay() {
  todaySelectionDate = localToday.value
  selectedDay.value = defaultTodayTripDay(tripDays.value.map(day => day.day_date), localToday.value)
}
function refreshTodayClock() {
  if (document.visibilityState !== 'hidden') openingClockTick.value++
}
const todayDayIndex = computed(() => orderedTripDays.value.findIndex(day => day.day_date === selectedDay.value))
function moveTodayDay(direction: -1 | 1) {
  if (activeTab.value !== 'today') return
  const next = orderedTripDays.value[todayDayIndex.value + direction]
  if (next) { pauseMapLocationFollow(); selectedDay.value = next.day_date }
}
function openTodayPlan() {
  lastPlanDay = selectedDay.value
  openWorkspaceTab('plan')
}
function openWorkspaceTab(tab: WorkspaceTab) {
  if (nearbyOverview.value) {
    if (tab === 'today') { closeNearbyOverview(); return }
    nearbyMode.value = 'preview'
    closePlacePopup()
  }
  if (tab === 'tools' && (activeTab.value !== 'tools' || moreSection.value !== 'menu')) {
    if (activeTab.value === 'tools') { mobilePlacesOpen.value = true; openMoreSection('menu'); return }
    openMoreSection('menu')
  }
  if (activeTab.value === tab && mobilePlacesOpen.value) { mobilePlacesOpen.value = false; return }
  if (activeTab.value === 'plan' && tab !== 'plan') { removeStopPointerListeners(); clearStopDrag() }
  if (activeTab.value === 'today' && tab !== 'today') {
    restoreTodayRoute = routeVisible.value
    hideRouteDisplay()
  }
  if (activeTab.value === 'plan') lastPlanDay = selectedDay.value
  const enteringToday = activeTab.value !== 'today' && tab === 'today'
  if (activeTab.value !== tab && tab !== 'today') pauseMapLocationFollow()
  activeTab.value = tab
  mobilePlacesOpen.value = true
  if (tab === 'today') {
    refreshTodayClock()
    if (navigationState.value === 'idle' || !selectedDayRecord.value) selectDefaultTodayDay()
    if (enteringToday && navigationState.value === 'idle' && !todayPreview.value && !restoreTodayRoute) enableMapLocationFollow()
    if (restoreTodayRoute) {
      pauseMapLocationFollow()
      restoreTodayRoute = false
      routeVisible.value = true
      void nextTick(() => showWalkingRoute())
    }
  } else if (tab === 'plan') selectedDay.value = lastPlanDay
}

const selectedPlaceId = ref<string | null>(null)
const placePopup = ref<HTMLElement | null>(null)
const activePlace = ref<TripPlace | null>(null)
const editingPlace = ref(false)
const editOriginalAddress = ref('')
const popupDay = ref('')
const popupStart = ref('')
const popupEnd = ref('')
function openTimePicker(event: MouseEvent) {
  const input = (event.currentTarget as HTMLElement).parentElement?.querySelector<HTMLInputElement>('input[type="time"]')
  if (!input) return
  // The native Android picker commits on change, not on intermediate input events.
  // Keep the text input blur from overwriting the picker selection.
  suppressManualTimeBlur = true
  try { input.showPicker() } catch { input.focus(); input.click() }
  window.setTimeout(() => { suppressManualTimeBlur = false }, 500)
}
let suppressManualTimeBlur = false
let initializingPlaceTime = false
type ManualTimeField = 'popupStart' | 'popupEnd' | 'activityStart'
const manualTimeDraft = reactive({ popupStart: '', popupEnd: '', activityStart: '' })
const manualTimeInvalid = reactive({ popupStart: false, popupEnd: false, activityStart: false })
function commitPickerTime(field: ManualTimeField, event: Event) {
  const raw = (event.target as HTMLInputElement).value
  const previous = field === 'popupStart' ? popupStart.value : field === 'popupEnd' ? popupEnd.value : activityStart.value
  if (!commitManualTime(field, raw)) return
  const current = field === 'popupStart' ? popupStart.value : field === 'popupEnd' ? popupEnd.value : activityStart.value
  // A native picker may fire after the popup loses focus. Explicitly persist its final value.
  if (field !== 'activityStart' && current === previous && activePlace.value && !editingPlace.value && !offlineVisible.value) savePlanning()
}
function commitManualTime(field: ManualTimeField, raw: string): boolean {
  const value = normalizeManualTime(raw)
  if (value === null) {
    manualTimeInvalid[field] = true
    return false
  }
  manualTimeInvalid[field] = false
  manualTimeDraft[field] = value
  if (field === 'popupStart') popupStart.value = value
  else if (field === 'popupEnd') popupEnd.value = value
  else activityStart.value = value
  return true
}
function resetPlaceTimeDrafts() {
  manualTimeDraft.popupStart = popupStart.value
  manualTimeDraft.popupEnd = popupEnd.value
  manualTimeInvalid.popupStart = false
  manualTimeInvalid.popupEnd = false
}

const userLocation = ref<{ lat: number; lng: number } | null>(null)
const navigationState = ref<'idle' | 'preview' | 'active' | 'paused'>('idle')
// Separate map following from actual navigation. GPS keeps tracking in free-map mode.
const mapLocationFollow = ref(true)
const normalMapFollowing = computed(() => mapLocationFollow.value && navigationState.value === 'idle')
let lastMapFollowCenter: RoutePoint | null = null
const navigationScreenAwake = ref(false)
const navigationWakeLock = new NavigationWakeLock(
  navigator.wakeLock ? () => navigator.wakeLock.request('screen') : undefined,
  held => { navigationScreenAwake.value = held },
)
function syncNavigationWakeLock() {
  void navigationWakeLock.setWanted(navigationState.value === 'active' && document.visibilityState === 'visible')
}
function releaseNavigationWakeLock() {
  void navigationWakeLock.setWanted(false)
}
watch(navigationState, syncNavigationWakeLock, { flush: 'sync' })
const navigationTargetIndex = ref(0)
const navigationDirectPlaceId = ref<string | null>(null)
const navigationDirectPoi = ref<{ id: string; name: string; position: RoutePoint } | null>(null)
const navigationIsDirect = computed(() => Boolean(navigationDirectPlaceId.value || navigationDirectPoi.value))
const directNavigationActive = computed(() => navigationState.value !== 'idle' && navigationIsDirect.value)
const directNavigationAvailable = computed(() => navigationState.value === 'idle' && offlineNetworkOnline.value && !offlineVisible.value && Boolean(navigator.geolocation))
const navigationOverlay = ref<HTMLElement | null>(null)
const navigationPreviewOrigin = ref<RoutePoint | null>(null)
const navigationPreviewLoading = ref(false)
const navigationPreviewCalculatedAt = ref<number | null>(null)
let navigationPreviewRevision = 0
const isRoutePreview = computed(() => navigationState.value === 'preview')
watch(offlineNetworkOnline, online => {
  if (online || !isRoutePreview.value) return
  navigationPreviewRevision++
  navigationPreviewLoading.value = false
  navigationPreviewOrigin.value = null
  navigationPreviewCalculatedAt.value = null
  clearNavigationRouteV3()
  navigationMessage.value = 'Offline: Zum Berechnen einer neuen Route bitte wieder verbinden und den Standort aktualisieren.'
})
function suspendDayRouteForDirectNavigation() {
  routeRequestId++
  routeBusy.value = false
  if (routeRefreshTimer) { clearTimeout(routeRefreshTimer); routeRefreshTimer = null }
  clearRoutePolylines()
  if (offlineMapInstance) renderOfflineRoute(offlineMapInstance)
}
const navigationAccuracy = ref<number | null>(null)
const navigationMessage = ref('')
let locationWatchId: number | null = null
let locationWatchRevision = 0
let locationTrackingEnabled = false
let navigationAwaitingFreshFix = false
let previewInterrupted = false
type PendingGpsMeasurement = {
  current: () => boolean
  success: (point: RoutePoint, fix: GeolocationPosition) => void
  failure: (message: string) => void
  timer: ReturnType<typeof setTimeout>
}
let pendingGpsMeasurement: PendingGpsMeasurement | null = null
let lastGpsFix: GeolocationPosition | null = null
let gpsLastRefreshAttempt = 0
let gpsPermissionDenied = false
let gpsClockTimer: ReturnType<typeof setInterval> | null = null
const gpsTracking = ref(false)
const gpsSuspended = ref(document.visibilityState === 'hidden')
const gpsLastFixAt = ref<number | null>(null)
const gpsClock = ref(Date.now())
const gpsError = ref('')
const gpsAge = computed(() => gpsAgeSeconds(gpsLastFixAt.value, gpsClock.value))
const gpsStatus = computed(() => describeGps({
  suspended: gpsSuspended.value, tracking: gpsTracking.value, error: gpsError.value,
  accuracy: navigationAccuracy.value, age: gpsAge.value,
}))
const gpsDelayed = computed(() => gpsSuspended.value || Boolean(gpsError.value) || gpsAge.value === null || gpsAge.value > 15)
const freshLocationOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
let navigationInitialZoomPending = false
let navigationRouteRequest = 0
let navigationLastRouteAt = 0
let navigationLastRouteOrigin: RoutePoint | null = null
let navigationLines: RoutesPolyline[] = []
const navigationDistance = ref<number | null>(null)
const navigationDuration = ref<number | null>(null)
const navigationRouting = ref(false)
const navigationOffline = ref(false)
const navigationConnectionWarning = ref('')
let navigationLastConnectionCheckAt = 0
function checkNavigationConnection() {
  if (navigationState.value !== 'active' || !navigationRouteUsesTransit || !navigationTransitItinerary.value.length) return
  const now = Date.now()
  if (now - navigationLastConnectionCheckAt < 15000) return
  navigationLastConnectionCheckAt = now
  const step = navigationCurrentTransitStep.value
  if (!step || step.type !== 'walk') {
    navigationConnectionWarning.value = ''
    return
  }
  const nextRide = navigationTransitItinerary.value.slice(navigationCurrentTransitIndex.value + 1).find(item => item.type === 'transit')
  if (!nextRide?.departureTimeMs) {
    navigationConnectionWarning.value = ''
    return
  }
  const remainingWalkMeters = Math.max(0, step.endMeters - navigationProgressMeters.value)
  const estimatedWalkMs = remainingWalkMeters / 1.2 * 1000
  const remainingUntilDepartureMs = nextRide.departureTimeMs - now
  navigationConnectionWarning.value = remainingUntilDepartureMs < estimatedWalkMs + 120000
    ? 'Anschluss möglicherweise knapp: ' + nextRide.label + '. Verbindung prüfen.'
    : ''
}
function refreshNavigationConnection() {
  if (navigationState.value !== 'active' || navigationRouting.value) return
  const step = navigationCurrentTransitStep.value
  if (navigationRouteUsesTransit && step?.type === 'transit') {
    navigationConnectionWarning.value = 'Während der Fahrt bleibt die aktuelle Verbindung erhalten. Bitte nach dem Ausstieg aktualisieren.'
    return
  }
  navigationConnectionWarning.value = ''
  navigationLastRouteAt = 0
  void updateNavigationRouteV3(true)
}
const navigationMapMode = ref<'follow' | 'overview' | 'free'>('follow')
const navigationTravelMode = ref<'walking' | 'transit' | 'auto' | 'driving'>('walking')
function plannedNavigationMode(): 'walking' | 'transit' | 'auto' | 'driving' {
  const target = navigationTarget.value
  if (!target || navigationTargetIndex.value === 0) return routeMode.value
  const mode = stopTravelMode(target.id)
  return mode === 'car' ? 'driving' : mode === 'walk' ? 'walking' : mode === 'transit' ? 'transit' : 'auto'
}
function setNavigationTravelMode(mode: 'walking' | 'transit' | 'auto' | 'driving') {
  if (navigationTravelMode.value === mode) return
  navigationTravelMode.value = mode
  if (isRoutePreview.value) navigationMapMode.value = 'overview'
  if (navigationIsDirect.value) clearNavigationRouteV3()
  navigationLastRouteAt = 0
  if (navigationState.value === 'active' || isRoutePreview.value) void updateNavigationRouteV3(true)
}
const navigationHeadingUp = ref(true)
const navigationGpsHeading = ref<number | null>(null)
const navigationDetailsOpen = ref(false)
const navigationInstructions = ref<{ text: string; distance: number; endMeters: number }[]>([])
const navigationInstructionIndex = ref(0)
const navigationManeuverDistance = ref<number | null>(null)
const navigationRemainingDistance = ref<number | null>(null)
const navigationRemainingDuration = ref<number | null>(null)
const navigationCurrentInstruction = computed(() => navigationInstructions.value[navigationInstructionIndex.value])
const navigationArrivalForecast = computed(() => {
  if (navigationRemainingDuration.value === null || navigationState.value === 'idle') return null
  return new Date((isRoutePreview.value ? navigationPreviewCalculatedAt.value ?? Date.now() : Date.now()) + navigationRemainingDuration.value)
})
const navigationScheduleStatus = computed(() => {
  const planned = plannedTransitTime(navigationTarget.value?.start_time)
  const arrival = navigationArrivalForecast.value
  if (!planned || !arrival) return null
  const deltaMinutes = Math.round((planned.getTime() - arrival.getTime()) / 60000)
  return {
    deltaMinutes,
    label: deltaMinutes < -2 ? Math.abs(deltaMinutes) + ' Min. nach geplanter Zeit'
      : deltaMinutes > 2 ? deltaMinutes + ' Min. Puffer'
      : 'Ankunft etwa zur geplanten Zeit',
    warning: deltaMinutes < -2,
  }
})
type DownstreamScheduleRisk = { id: string; name: string; planned: string; delayMinutes: number }
const navigationDownstreamRisks = computed<DownstreamScheduleRisk[]>(() => {
  const arrival = navigationArrivalForecast.value
  const current = navigationTarget.value
  if (!arrival || !current || navigationState.value === 'idle') return []
  const currentStart = plannedTransitTime(current.start_time)
  const currentEnd = plannedTransitTime(current.end_time)
  if (!currentStart || !currentEnd || currentEnd.getTime() < currentStart.getTime()) return []
  // Preserve the scheduled duration of the current stop; subsequent legs use
  // planned schedule gaps as a baseline, not unverified live routing estimates.
  let projectedEnd = Math.max(arrival.getTime(), currentStart.getTime()) + (currentEnd.getTime() - currentStart.getTime())
  let previousPlannedEnd = currentEnd.getTime()
  const risks: DownstreamScheduleRisk[] = []
  for (const stop of navigationStops.value.slice(navigationTargetIndex.value + 1)) {
    const start = plannedTransitTime(stop.start_time)
    const end = plannedTransitTime(stop.end_time)
    // Without both times we cannot safely propagate a schedule forecast.
    if (!start || !end || end.getTime() < start.getTime()) break
    const plannedGap = Math.max(0, start.getTime() - previousPlannedEnd)
    const projectedArrival = projectedEnd + plannedGap
    const delayMinutes = Math.max(0, Math.round((projectedArrival - start.getTime()) / 60000))
    if (delayMinutes > 2) risks.push({ id: stop.id, name: stop.name, planned: stop.start_time?.slice(0, 5) || '', delayMinutes })
    projectedEnd = Math.max(projectedArrival, start.getTime()) + (end.getTime() - start.getTime())
    previousPlannedEnd = end.getTime()
  }
  return risks
})
let navigationPath: RoutePoint[] = []
let navigationPathDistances: number[] = []
let navigationMaxProgress = 0
const navigationProgressMeters = ref(0)
let navigationTotalPathDistance = 0
let navigationOriginalDistance = 0
let navigationOriginalDuration = 0
let navigationTransitEstimatedArrivalMs: number | null = null
function updateNavigationTransitRemainingTime() {
  if (!navigationRouteUsesTransit || !navigationTransitEstimatedArrivalMs) return
  navigationRemainingDuration.value = Math.max(0, navigationTransitEstimatedArrivalMs - Date.now())
}
let navigationRouteUsesTransit = false
let navigationOffRouteSamples = 0
let navigationLastOffRouteDistance: number | null = null
let navigationLastRerouteAt = 0
let navigationLastDynamicZoom: number | null = null
function navigationDynamicZoom() {
  if (!map || navigationState.value !== 'active' || navigationMapMode.value !== 'follow' || navigationRouteUsesTransit || navigationManeuverDistance.value === null) return
  const distance = navigationManeuverDistance.value
  const zoom = distance <= 45 ? 19 : distance <= 120 ? 18 : distance >= 500 ? 16 : 17
  if (zoom !== navigationLastDynamicZoom) {
    navigationLastDynamicZoom = zoom
    map.setZoom(zoom)
  }
}
function checkNavigationDeviation(position: RoutePoint, accuracy: number) {
  if (navigationOffline.value || navigationRouteUsesTransit || navigationRouting.value || navigationState.value !== 'active' || navigationPath.length < 2 || accuracy > 40) return
  const metersPerDegree = 111195
  let nearest = Infinity
  for (let i = 1; i < navigationPath.length; i++) {
    const a = navigationPath[i - 1], b = navigationPath[i]
    const scale = metersPerDegree * Math.cos(a.lat * Math.PI / 180)
    const dx = (b.lng - a.lng) * scale, dy = (b.lat - a.lat) * metersPerDegree
    const px = (position.lng - a.lng) * scale, py = (position.lat - a.lat) * metersPerDegree
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / Math.max(0.00001, dx * dx + dy * dy)))
    nearest = Math.min(nearest, Math.hypot(px - t * dx, py - t * dy))
  }
  if (nearest > Math.max(45, accuracy * 1.5)) {
    navigationOffRouteSamples++
  } else navigationOffRouteSamples = 0
  const movingAway = navigationLastOffRouteDistance === null || nearest >= navigationLastOffRouteDistance - 2
  navigationLastOffRouteDistance = nearest
  if (navigationOffRouteSamples >= 3 && movingAway && Date.now() - navigationLastRerouteAt > 30000) {
    navigationOffRouteSamples = 0
    navigationLastRerouteAt = Date.now()
    void updateNavigationRouteV3(true)
  }
}
function updateNavigationProgress(position: RoutePoint, accuracy: number) {
  if (navigationPath.length < 2 || accuracy > 75) return
  const metersPerDegree = 111195
  let closestDistance = Infinity
  let closestProgress = 0
  for (let i = 1; i < navigationPath.length; i++) {
    const a = navigationPath[i - 1], b = navigationPath[i]
    const lngScale = metersPerDegree * Math.cos(a.lat * Math.PI / 180)
    const dx = (b.lng - a.lng) * lngScale, dy = (b.lat - a.lat) * metersPerDegree
    const px = (position.lng - a.lng) * lngScale, py = (position.lat - a.lat) * metersPerDegree
    const fraction = Math.max(0, Math.min(1, (px * dx + py * dy) / Math.max(0.00001, dx * dx + dy * dy)))
    const deviation = Math.hypot(px - fraction * dx, py - fraction * dy)
    if (deviation < closestDistance) {
      closestDistance = deviation
      closestProgress = navigationPathDistances[i - 1] + fraction * (navigationPathDistances[i] - navigationPathDistances[i - 1])
    }
  }
  if (closestDistance > Math.max(35, accuracy * 1.5) || closestProgress + 25 < navigationMaxProgress) { if (navigationOffline.value) { navigationMessage.value = 'Offline: Außerhalb der gespeicherten Route oder GPS-Fortschritt nicht eindeutig. Keine neue Wegweisung verfügbar.'; navigationRemainingDistance.value = null; navigationRemainingDuration.value = null; navigationManeuverDistance.value = null }; return }
  navigationMaxProgress = Math.max(navigationMaxProgress, closestProgress)
  navigationProgressMeters.value = navigationMaxProgress
  const fraction = Math.min(1, navigationMaxProgress / Math.max(1, navigationTotalPathDistance))
  navigationRemainingDistance.value = Math.max(0, navigationOriginalDistance * (1 - fraction))
  navigationRemainingDuration.value = Math.max(0, navigationOriginalDuration * (1 - fraction))
  updateNavigationTransitRemainingTime()
  const steps = navigationInstructions.value
  while (navigationInstructionIndex.value < steps.length - 1 && navigationMaxProgress >= steps[navigationInstructionIndex.value].endMeters - 12) navigationInstructionIndex.value++
  navigationManeuverDistance.value = steps.length ? Math.max(0, steps[navigationInstructionIndex.value].endMeters - navigationMaxProgress) : null
  navigationDynamicZoom()
}
const navigationTransitSteps = ref<{ line: string; direction: string; from: string; to: string; time: string }[]>([])
const navigationTransitItinerary = ref<{ type: 'walk' | 'transit'; label: string; description: string; time: string; endMeters: number; departureTimeMs?: number; arrivalTimeMs?: number; nextTransitStop?: string; liveConnection?: {line:string;from:string;to?:string;headsign:string;departureEpoch?:number;position?:{lat:number;lng:number};vehicleType?:string} }[]>([])
const navigationCurrentTransitIndex = computed(() => {
  const index = navigationTransitItinerary.value.findIndex(step => navigationProgressMeters.value < step.endMeters - 12)
  return index < 0 ? Math.max(0, navigationTransitItinerary.value.length - 1) : index
})
const navigationCurrentTransitStep = computed(() => navigationTransitItinerary.value[navigationCurrentTransitIndex.value])
const navigationTransitInstruction = computed(() => navigationCurrentTransitStep.value?.type === 'walk' ? navigationCurrentTransitStep.value.label : navigationCurrentTransitStep.value?.description || '')
const navigationTransitPhase = computed(() => {
  const step = navigationCurrentTransitStep.value
  if (!step) return ''
  if (step.type === 'walk') return step.nextTransitStop ? (navigationCurrentTransitIndex.value === 0 ? 'Zur Haltestelle gehen' : 'Umsteigen · Fußweg') : 'Fußweg zum Ziel'
  if (step.arrivalTimeMs && Date.now() >= step.arrivalTimeMs) return 'Ausstieg prüfen'
  if (step.departureTimeMs && Date.now() < step.departureTimeMs) return 'Auf Abfahrt warten'
  return 'Unterwegs · Ausstieg beachten'
})
let navigationPositionMarker: AdvancedMarkerInstance | null = null
let navigationPositionArrow: HTMLElement | null = null
let navigationPositionElement: HTMLElement | null = null
function navigationArrowHeading() {
  if (!navigationPositionArrow) return
  const idle = navigationState.value !== 'active'
  if (navigationPositionElement) {
    navigationPositionElement.style.width = idle ? '20px' : '42px'
    navigationPositionElement.style.height = idle ? '20px' : '42px'
    navigationPositionElement.style.boxShadow = idle ? '0 0 0 10px #1478ef26,0 2px 8px #0004' : '0 2px 10px #0006'
  }
  navigationPositionArrow.style.display = idle ? 'none' : 'block'
  navigationPositionArrow.style.transform = 'rotate(' + (navigationHeadingUp.value && navigationMapMode.value === 'follow' ? 0 : (navigationGpsHeading.value ?? 0)) + 'deg)'
}
async function updateNavigationPositionMarker(position: RoutePoint) {
  if (!map) return
  if (!navigationPositionMarker) {
    const { AdvancedMarkerElement } = await getMarkerLibrary()
    if (!map || !userLocation.value || realtimeDisposed) return
    // A second GPS callback may have created the marker while the library was loading.
    const existing = navigationPositionMarker as AdvancedMarkerInstance | null
    if (existing) {
      existing.position = userLocation.value
      navigationArrowHeading()
      return
    }
    const element = document.createElement('div')
    element.className = 'trip-navigation-position'
    element.style.cssText = 'width:42px;height:42px;border:3px solid white;border-radius:50%;background:#1478ef;box-shadow:0 2px 10px #0006;display:flex;justify-content:center;align-items:center;box-sizing:border-box;'
    navigationPositionElement = element
    element.innerHTML = '<div class="trip-navigation-position__arrow" style="color:white;font-size:27px;line-height:1;transform-origin:center;text-shadow:0 1px 2px #123b7a">▲</div>'
    navigationPositionArrow = element.firstElementChild as HTMLElement
    navigationPositionMarker = new AdvancedMarkerElement({ map, position: userLocation.value, content: element, title: 'Aktueller Standort', zIndex: 10000 })
  } else navigationPositionMarker.position = position
  navigationArrowHeading()
}
function clearNavigationPositionMarker() {
  if (navigationPositionMarker) navigationPositionMarker.map = null
  navigationPositionMarker = null
  navigationPositionArrow = null
  navigationPositionElement = null
}
let navigationPreviousPosition: RoutePoint | null = null
let navigationOrientationHandler: ((event: DeviceOrientationEvent) => void) | null = null
function stopNavigationOrientationTracking() {
  if (!navigationOrientationHandler) return
  window.removeEventListener('deviceorientationabsolute', navigationOrientationHandler, true)
  window.removeEventListener('deviceorientation', navigationOrientationHandler, true)
  navigationOrientationHandler = null
}
function startNavigationOrientationTracking() {
  stopNavigationOrientationTracking()
  navigationOrientationHandler = event => {
    const sensor = event as DeviceOrientationEvent & { webkitCompassHeading?: number }
    let heading: number | null = null
    if (typeof sensor.webkitCompassHeading === 'number' && Number.isFinite(sensor.webkitCompassHeading)) heading = sensor.webkitCompassHeading
    else if (event.absolute && typeof event.alpha === 'number' && Number.isFinite(event.alpha)) heading = 360 - event.alpha
    if (heading === null) return
    navigationGpsHeading.value = ((heading % 360) + 360) % 360
    applyNavigationBearing()
    navigationArrowHeading()
  }
  window.addEventListener('deviceorientationabsolute', navigationOrientationHandler, true)
  window.addEventListener('deviceorientation', navigationOrientationHandler, true)
}
function applyNavigationBearing() {
  if (!map || navigationState.value !== 'active' || navigationMapMode.value !== 'follow') return
  const heading = navigationHeadingUp.value ? (navigationGpsHeading.value ?? 0) : 0
  const camera = map as unknown as { moveCamera?: (options: { heading: number; tilt: number }) => void; setHeading: (heading: number) => void }
  if (camera.moveCamera) camera.moveCamera({ heading, tilt: 0 })
  else camera.setHeading(heading)
  navigationArrowHeading()
}
function toggleNavigationHeading() {
  navigationHeadingUp.value = !navigationHeadingUp.value
  if (navigationMapMode.value === 'overview') showNavigationMapMode('follow')
  else applyNavigationBearing()
  navigationArrowHeading()
}
function updateNavigationHeading(position: RoutePoint, gpsHeading: number | null, speed: number | null) {
  if (gpsHeading !== null && Number.isFinite(gpsHeading) && (speed === null || speed > 0.3)) navigationGpsHeading.value = gpsHeading
  else if (navigationPreviousPosition && distanceBetween(navigationPreviousPosition, position) >= 4) {
    const a = navigationPreviousPosition
    const rad = Math.PI / 180
    const y = Math.sin((position.lng - a.lng) * rad) * Math.cos(position.lat * rad)
    const x = Math.cos(a.lat * rad) * Math.sin(position.lat * rad) - Math.sin(a.lat * rad) * Math.cos(position.lat * rad) * Math.cos((position.lng - a.lng) * rad)
    navigationGpsHeading.value = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360
  }
  navigationPreviousPosition = position
  applyNavigationBearing()
  navigationArrowHeading()
}
function resetNavigationOrientation() {
  stopNavigationOrientationTracking()
  navigationGpsHeading.value = null
  navigationPreviousPosition = null
  navigationHeadingUp.value = true
  navigationDetailsOpen.value = false
  navigationArrowHeading()
  if (map) {
    const camera = map as unknown as { moveCamera?: (options: { heading: number; tilt: number }) => void; setHeading: (heading: number) => void }
    if (camera.moveCamera) camera.moveCamera({ heading: 0, tilt: 0 })
    else camera.setHeading(0)
  }
}
let navigationRouteBounds: { fit: () => void } | null = null
// The overlay sits on top of the map; fit the entire route into the uncovered viewport.
function previewMapPadding() {
  const host = mapHost.value?.getBoundingClientRect()
  const overlay = navigationOverlay.value?.getBoundingClientRect()
  const tabs = document.querySelector('.workspace-tabs')?.getBoundingClientRect()
  if (!host || !overlay) return { top: 65, right: 40, bottom: 65, left: 40 }
  const top = Math.max(0, overlay.bottom - host.top)
  const bottom = tabs && tabs.top > host.top && tabs.top < host.bottom ? host.bottom - tabs.top : 0
  return { top: Math.ceil(top + 24), right: 36, bottom: Math.ceil(bottom + 32), left: 36 }
}
watch([isRoutePreview, navigationOverlay, mapHost], ([preview, overlay, host], _old, onCleanup) => {
  if (!preview || !overlay || !host) return
  const refit = () => {
    if (isRoutePreview.value && navigationMapMode.value === 'overview') navigationRouteBounds?.fit()
  }
  if (typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(refit)
  observer.observe(overlay)
  observer.observe(host)
  const tabs = document.querySelector('.workspace-tabs')
  if (tabs) observer.observe(tabs)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })
watch(navigationDetailsOpen, () => {
  if (isRoutePreview.value && navigationMapMode.value === 'overview') navigationRouteBounds?.fit()
}, { flush: 'post' })
function showNavigationMapMode(mode: 'follow' | 'overview' | 'free') {
  navigationMapMode.value = mode
  if (!map || mode === 'free') return
  if (mode === 'overview') { (map as unknown as { setHeading: (value: number) => void }).setHeading(0); navigationRouteBounds?.fit(); navigationArrowHeading() }
  else if (userLocation.value) { (map as ClusterMap).setCenter(userLocation.value); (map as unknown as { setZoom: (zoom: number) => void }).setZoom(18); navigationLastDynamicZoom = 18; applyNavigationBearing() }
}
const navigationArrived = ref(false)
let navigationArrivalSamples = 0
function checkNavigationArrivalV3(position: RoutePoint, accuracy: number) {
  const destination = navigationTarget.value ? stopCoordinates(navigationTarget.value) : null
  if (!destination || navigationArrived.value || accuracy > 60) { navigationArrivalSamples = 0; return }
  if (distanceBetween(position, destination) <= Math.max(30, Math.min(60, accuracy))) {
    navigationArrivalSamples++
    if (navigationArrivalSamples >= 2) {
      navigationArrived.value = true
      navigationArrivalSamples = 0
      navigationMessage.value = 'Ziel erreicht: ' + navigationTarget.value?.name
    }
  } else navigationArrivalSamples = 0
}
function confirmNavigationArrivalV3() {
  if (navigationTargetIndex.value >= navigationStops.value.length - 1) stopDayNavigationV3()
  else nextNavigationStopV3()
}
function distanceBetween(a: RoutePoint, b: RoutePoint): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const v = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(v), Math.sqrt(1 - v))
}
function clearNavigationRouteV3() {
  navigationOffline.value = false
  navigationRouteUsesTransit = false
  navigationRouteRequest++
  navigationLines.forEach(line => line.setMap(null))
  navigationLines = []
  navigationRouteBounds = null
  navigationInstructions.value = []
  navigationInstructionIndex.value = 0
  navigationManeuverDistance.value = null
  navigationRemainingDistance.value = null
  navigationRemainingDuration.value = null
  navigationTransitEstimatedArrivalMs = null
  navigationConnectionWarning.value = ''
  navigationLastConnectionCheckAt = 0
  navigationPath = []
  navigationPathDistances = []
  navigationMaxProgress = 0
  navigationProgressMeters.value = 0
  navigationTotalPathDistance = 0
  navigationOffRouteSamples = 0
  navigationLastOffRouteDistance = null
  navigationLastDynamicZoom = null
  navigationTransitSteps.value = []
  navigationTransitItinerary.value = []
  navigationDistance.value = null
  navigationDuration.value = null
  navigationRouting.value = false
}
async function updateNavigationRouteV3(force = false) {
  const requestState = navigationState.value
  const preview = requestState === 'preview'
  const source = preview ? navigationPreviewOrigin.value : userLocation.value
  if ((!preview && (requestState !== 'active' || navigationAwaitingFreshFix || gpsSuspended.value)) || !source || !navigationTarget.value) return
  if (!navigator.onLine) {
    if (navigationIsDirect.value) {
      if (!navigationOffline.value || force) clearNavigationRouteV3()
      navigationOffline.value = true
      navigationMessage.value = 'Offline: Eine neue Route vom aktuellen Standort benötigt Internet.'
      return
    }
    if (!navigationOffline.value || force) {
      clearNavigationRouteV3()
      navigationOffline.value = true
      const row = currentOfflineRoute(selectedDay.value,'auto')
      const target = navigationTarget.value.id
      const previous = navigationStops.value[navigationTargetIndex.value-1]?.id
      const index = previous ? savedLegIndex(savedRouteKeys(selectedDay.value),previous,target) : -1
      const segment = index>=0 ? row?.segments[index] : undefined
      const metric = index>=0 ? row?.metrics?.[index] : undefined
      if (!segment || !metric || segment.coordinates.length < 2) { navigationMessage.value = 'Offline: Keine passende gespeicherte Strecke. GPS-Zielerkennung bleibt aktiv.'; return }
      navigationPath = segment.coordinates.map(([lng, lat]) => ({ lat, lng }))
      navigationPathDistances = [0]
      for (let i = 1; i < navigationPath.length; i++) navigationPathDistances.push(navigationPathDistances[i-1] + distanceBetween(navigationPath[i-1], navigationPath[i]))
      navigationTotalPathDistance = navigationPathDistances[navigationPathDistances.length-1]
      navigationOriginalDistance = metric.distanceMeters
      navigationOriginalDuration = metric.durationMillis
      navigationRouteUsesTransit = false
      navigationDistance.value = metric.distanceMeters
      navigationDuration.value = metric.durationMillis
      const steps = segment.instructions || []
      const total = steps.reduce((sum, step) => sum + step.distance, 0)
      let distance = 0
      navigationInstructions.value = segment.mode === 'transit' ? [] : steps.flatMap(step => {
        distance += step.distance
        return step.text && total > 0 ? [{ ...step, endMeters: distance / total * navigationTotalPathDistance }] : []
      })
      routeVisible.value = true
      if (offlineMapInstance) renderOfflineRoute(offlineMapInstance)
    }
    navigationMessage.value = navigationPath.length < 2 ? 'Offline: Keine passende gespeicherte Strecke. GPS-Zielerkennung bleibt aktiv.' : 'Offline: Gespeicherte Planroute · keine Live-Verbindung oder Neuberechnung.'
    updateNavigationProgress(source, navigationAccuracy.value ?? 75)
    return
  }
  if (navigationOffline.value) { clearNavigationRouteV3(); force = true }
  if (!map) return
  const origin = { ...source }
  const destination = stopCoordinates(navigationTarget.value)
  if (!destination) { navigationMessage.value = 'Für diesen Stopp fehlen die Kartenkoordinaten.'; return }
  if (!force && (navigationRouting.value || navigationPath.length >= 2)) return
  if (!force && navigationLastRouteOrigin && Date.now() - navigationLastRouteAt < 15000) return
  const requestId = ++navigationRouteRequest
  navigationLastRouteAt = Date.now()
  navigationLastRouteOrigin = origin
  navigationRouting.value = true
  try {
    await loadGoogleMaps()
    const library = await getGoogleMaps().importLibrary('routes') as { Route?: RoutesClass }
    if (!library.Route) throw new Error('Google Routes Library nicht verfügbar.')
    const fetchMode = async (mode: 'WALKING' | 'TRANSIT' | 'DRIVING'): Promise<ComputedRoute | null> => {
      const request: Record<string, unknown> = { origin, destination, travelMode: mode, fields: ['path', 'distanceMeters', 'durationMillis', 'legs'] }
      if (mode === 'TRANSIT') {
        // Live navigation starts at the current position: prefer the next reachable departure.
        request.departureTime = new Date(Date.now() + 60000)
      }
      const result = await library.Route!.computeRoutes(request)
      return result.routes?.[0] || null
    }
    let route: ComputedRoute | null = null
    let chosenTransit = navigationTravelMode.value === 'transit'
    if (navigationTravelMode.value === 'auto') {
      const [walking, transit] = await Promise.allSettled([fetchMode('WALKING'), fetchMode('TRANSIT')])
      const walk = walking.status === 'fulfilled' ? walking.value : null
      const publicTransport = transit.status === 'fulfilled' ? transit.value : null
      chosenTransit = Boolean(publicTransport && (!walk || (publicTransport.durationMillis ?? Infinity) + 300000 < (walk.durationMillis ?? Infinity)))
      route = chosenTransit ? publicTransport : walk || publicTransport
    } else route = await fetchMode(navigationTravelMode.value === 'driving' ? 'DRIVING' : navigationTravelMode.value === 'transit' ? 'TRANSIT' : 'WALKING')
    if (requestId !== navigationRouteRequest || navigationState.value !== requestState || !map) return
    if (!route) throw new Error('Keine Verbindung zum nächsten Stopp für diese Verkehrsart gefunden.')
    navigationLines.forEach(line => line.setMap(null))
    const path = (route.path || []).map(point => ({ lat: typeof point.lat === 'function' ? (point.lat as () => number)() : Number(point.lat), lng: typeof point.lng === 'function' ? (point.lng as () => number)() : Number(point.lng) })).filter(point => validCoordinates(point.lat, point.lng))
    const lineStyle = { strokeColor: '#e07b26', strokeWeight: 7, strokeOpacity: 0.95, zIndex: 30 }
    // Draw the returned geometry explicitly for previews, including transit routes.
    // The SDK's createPolylines helper alone may not supply a drawable line.
    navigationLines = preview && path.length >= 2
      ? [new (getGoogleMaps().Polyline)({ path, ...lineStyle, clickable: false })]
      : route.createPolylines({ polylineOptions: lineStyle })
    navigationLines.forEach(line => line.setMap(map))
    const distances = [0]
    for (let index = 1; index < path.length; index++) distances.push(distances[index - 1] + distanceBetween(path[index - 1], path[index]))
    const totalPath = distances[distances.length - 1] || 0
    const allSteps = (route.legs || []).flatMap(leg => leg.steps || [])
    const totalStepsDistance = allSteps.reduce((sum, step) => sum + (step.distanceMeters || 0), 0)
    const instructionList: { text: string; distance: number; endMeters: number }[] = []
    let stepDistance = 0
    for (const step of allSteps) {
      stepDistance += step.distanceMeters || 0
      const raw = step.navigationInstruction?.instructions || step.instructions
      if (raw) instructionList.push({ text: raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), distance: step.distanceMeters || 0, endMeters: totalStepsDistance ? totalPath * stepDistance / totalStepsDistance : totalPath })
    }
    const itinerary: typeof navigationTransitItinerary.value = []
    let itineraryMeters = 0
    for (const step of allSteps) {
      itineraryMeters += step.distanceMeters || 0
      const endMeters = totalStepsDistance ? totalPath * itineraryMeters / totalStepsDistance : totalPath
      const details = step.transitDetails
      if (details) {
        const clock = transitClock
        itinerary.push({
          type: 'transit',
          label: (details.transitLine?.shortName || details.transitLine?.name || 'ÖPNV') + (details.headsign ? ' Richtung ' + details.headsign : ''),
          description: (details.departureStop?.name || 'Einstieg') + ' → ' + (details.arrivalStop?.name || 'Ausstieg'),
          time: [clock(details.departureTime), clock(details.arrivalTime)].filter(Boolean).join('–'),
          liveConnection: {position:transitStopPosition(details.departureStop?.location),vehicleType:details.transitLine?.vehicle?.vehicleType || details.transitLine?.vehicle?.type,line:details.transitLine?.shortName || details.transitLine?.name || '',from:details.departureStop?.name || '',to:details.arrivalStop?.name || '',headsign:details.headsign || '',departureEpoch:details.departureTime ? new Date(details.departureTime).getTime() : undefined},
          departureTimeMs: details.departureTime ? new Date(details.departureTime).getTime() : undefined,
          arrivalTimeMs: details.arrivalTime ? new Date(details.arrivalTime).getTime() : undefined,
          endMeters,
        })
      } else if (step.distanceMeters || step.instructions || step.navigationInstruction?.instructions) {
        itinerary.push({
          type: 'walk',
          label: (step.navigationInstruction?.instructions || step.instructions || 'Fußweg').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
          description: Math.round(step.distanceMeters || 0) + ' m zu Fuß',
          time: '',
          endMeters,
        })
      }
    }
    for (let index = 0; index < itinerary.length; index++) {
      if (itinerary[index].type !== 'walk') continue
      const nextRide = itinerary.slice(index + 1).find(step => step.type === 'transit')
      if (nextRide) itinerary[index].nextTransitStop = nextRide.description.split(' → ')[0]
    }
    navigationTransitItinerary.value = chosenTransit ? itinerary : []
    const finalScheduledArrival = [...itinerary].reverse().find(step => step.arrivalTimeMs)?.arrivalTimeMs
    const scheduledDuration = finalScheduledArrival ? finalScheduledArrival - Date.now() : null
    navigationTransitEstimatedArrivalMs = chosenTransit
      ? (scheduledDuration !== null && scheduledDuration > 0 ? finalScheduledArrival! : Date.now() + (route.durationMillis ?? 0))
      : null
    navigationRouteUsesTransit = chosenTransit
    navigationConnectionWarning.value = ''
    navigationLastConnectionCheckAt = 0
    navigationOffRouteSamples = 0
    navigationLastOffRouteDistance = null
    navigationPath = path
    navigationPathDistances = distances
    navigationTotalPathDistance = totalPath
    navigationMaxProgress = 0
    navigationProgressMeters.value = 0
    navigationOriginalDistance = route.distanceMeters ?? 0
    navigationOriginalDuration = route.durationMillis ?? 0
    navigationInstructionIndex.value = 0
    navigationInstructions.value = instructionList
    navigationRemainingDistance.value = navigationOriginalDistance
    navigationRemainingDuration.value = navigationOriginalDuration
    if (preview) navigationPreviewCalculatedAt.value = Date.now()
    else updateNavigationTransitRemainingTime()
    navigationManeuverDistance.value = preview ? null : instructionList[0]?.endMeters ?? null
    if (!preview && userLocation.value) updateNavigationProgress(userLocation.value, navigationAccuracy.value ?? 30)
    if (!preview) navigationDynamicZoom()
    const transitSteps: { line: string; direction: string; from: string; to: string; time: string }[] = []
    for (const leg of route.legs || []) for (const step of leg.steps || []) {
      const details = step.transitDetails
      if (!details) continue
      const clock = transitClock
      transitSteps.push({ line: details.transitLine?.shortName || details.transitLine?.name || 'ÖPNV', direction: details.headsign || '', from: details.departureStop?.name || '', to: details.arrivalStop?.name || '', time: [clock(details.departureTime), clock(details.arrivalTime)].filter(Boolean).join('–') })
    }
    navigationTransitSteps.value = transitSteps
    navigationDistance.value = route.distanceMeters ?? 0
    navigationDuration.value = route.durationMillis ?? 0
    const bounds = new (getGoogleMaps().LatLngBounds)()
    bounds.extend(origin)
    bounds.extend(destination)
    for (const point of path) bounds.extend(point)
    navigationRouteBounds = { fit: () => map?.fitBounds(bounds, preview ? previewMapPadding() : 65) }
    if (preview) {
      // Wait for distance, directions and the responsive overlay to be laid out.
      void nextTick(() => {
        if (requestId === navigationRouteRequest && isRoutePreview.value && navigationMapMode.value === 'overview') showNavigationMapMode('overview')
      })
    } else if (navigationMapMode.value === 'overview') showNavigationMapMode('overview')
    navigationMessage.value = preview && !navigationLines.length ? 'Für diese Verbindung wurde keine Kartengeometrie geliefert. Die Wegbeschreibung bleibt verfügbar.' : ''
  } catch (cause) {
    if (requestId === navigationRouteRequest) navigationMessage.value = cause instanceof Error ? cause.message : 'Navigationsroute konnte nicht berechnet werden.'
  } finally {
    if (requestId === navigationRouteRequest) navigationRouting.value = false
  }
}

const todayHotels = computed(() => hotelPlaces.value.filter(p => stayDayLabel(p, selectedDay.value)))
function directPlaceNavigationStop(place: TripPlace): DayStop {
  return { id: 'place:' + place.id, name: place.name, start_time: null, end_time: null, planned_order: null, kind: 'place', place }
}
const navigationStops = computed<DayStop[]>(() => {
  const poi = navigationDirectPoi.value
  if (poi) return [{ id: 'poi:' + poi.id, name: poi.name, start_time: null, end_time: null, planned_order: null, kind: 'place', directCoordinates: poi.position }]
  if (!navigationDirectPlaceId.value) return dayStops.value.filter(stop => !stop.activity?.completed)
  const place = places.value.find(p => p.id === navigationDirectPlaceId.value)
  return place && validCoordinates(place.latitude,place.longitude) ? [directPlaceNavigationStop(place)] : []
})
const navigationTarget = computed(() => navigationStops.value[navigationTargetIndex.value] || null)
function startDirectPlaceNavigation(place: TripPlace) {
  if (!directNavigationAvailable.value || !validCoordinates(place.latitude,place.longitude)) return
  navigationDirectPlaceId.value = place.id
  beginDirectRoutePreview()
}
// Existing shortcuts explicitly start navigation, not a route preview.
function startHotelNavigation(hotel: TripPlace) {
  if (directNavigationAvailable.value && validCoordinates(hotel.latitude,hotel.longitude)) startDayNavigationV3('place:' + hotel.id, hotel.id)
}
function startParkingNavigation(parking: TripPlace) {
  if (directNavigationAvailable.value && validCoordinates(parking.latitude,parking.longitude)) startDayNavigationV3('place:' + parking.id, parking.id, 'walking')
}
function startDirectPoiNavigation(poi: { id: string; name: string; position: RoutePoint }) {
  if (!directNavigationAvailable.value || !validCoordinates(poi.position.lat,poi.position.lng)) return
  navigationDirectPoi.value = poi
  beginDirectRoutePreview()
}
function beginDirectRoutePreview() {
  navigationTargetIndex.value = 0
  if (!navigationTarget.value) { navigationDirectPlaceId.value = null; navigationDirectPoi.value = null; return }
  // The preview uses the shared map location, but does not create a navigation session or follow the user.
  pauseMapLocationFollow()
  closePlacePopup()
  mapAllMenuOpen.value = false
  mobilePlacesOpen.value = false
  navigationArrived.value = false
  navigationArrivalSamples = 0
  navigationTravelMode.value = routeMode.value
  navigationMapMode.value = 'overview'
  navigationInitialZoomPending = false
  navigationDetailsOpen.value = true
  navigationState.value = 'preview'
  suspendDayRouteForDirectNavigation()
  refreshDirectPreviewLocation()
}
function refreshDirectPreviewLocation() {
  if (!isRoutePreview.value) return
  const revision = ++navigationPreviewRevision
  const tripId = trips.currentTrip?.id
  // Invalidate pending one-shot fixes and routes, including ordinary nearby-position requests.
  ++locationRequestId
  locationLoading.value = false
  navigationPreviewOrigin.value = null
  navigationPreviewCalculatedAt.value = null
  navigationPreviewLoading.value = false
  clearNavigationRouteV3()
  if (!navigator.onLine || offlineVisible.value) { navigationMessage.value = 'Eine neue Route benötigt Internet.'; return }
  if (!navigator.geolocation) { navigationMessage.value = 'Standortbestimmung wird nicht unterstützt.'; return }
  navigationPreviewLoading.value = true
  navigationMessage.value = 'Aktueller Standort wird ermittelt …'
  const current = () => revision === navigationPreviewRevision && isRoutePreview.value && tripId === trips.currentTrip?.id && !realtimeDisposed
  requestFreshLocation(current, position => {
    navigationPreviewLoading.value = false
    navigationPreviewOrigin.value = position
    navigationMessage.value = ''
    navigationMapMode.value = 'overview'
    void updateNavigationRouteV3(true)
  }, message => {
    navigationPreviewLoading.value = false
    navigationMessage.value = message
  })
}
function launchPreviewNavigation() {
  if (!isRoutePreview.value || navigationPreviewLoading.value || navigationRouting.value || !navigator.onLine ||
      offlineVisible.value || navigationDistance.value === null || !navigationTarget.value) return
  // A new fix is required for live navigation; do not track the preview origin.
  navigationPreviewRevision++
  navigationPreviewOrigin.value = null
  navigationPreviewCalculatedAt.value = null
  ++locationRequestId
  locationLoading.value = false
  navigationLastRouteOrigin = null
  navigationLastRouteAt = 0
  navigationPreviousPosition = null
  clearNavigationRouteV3()
  if (!startNavigationTracking()) return
  discardSavedNavigation()
  navigationState.value = 'active'
  navigationMapMode.value = 'follow'
  navigationInitialZoomPending = true
  navigationHeadingUp.value = true
  navigationDetailsOpen.value = false
  navigationMessage.value = 'Aktueller Standort wird für die Navigation ermittelt …'
  startNavigationOrientationTracking()
}
// One foreground watch supplies the map, nearby distances and (only when active) navigation.
function gpsErrorMessage(error: GeolocationPositionError) {
  return error.code === 1 ? 'Standortfreigabe wurde abgelehnt.' : error.code === 3 ? 'Standortabfrage hat zu lange gedauert.' : 'Standort ist derzeit nicht verfügbar.'
}
function applyLocationFix(fix: GeolocationPosition) {
  const sample = gpsFix(fix)
  if (!sample || sample.timestamp > Date.now() + 5000 || (gpsLastFixAt.value !== null && sample.timestamp < gpsLastFixAt.value)) return
  const isNew = gpsLastFixAt.value !== sample.timestamp || userLocation.value?.lat !== sample.position.lat || userLocation.value?.lng !== sample.position.lng
  lastGpsFix = fix
  gpsLastFixAt.value = sample.timestamp
  gpsClock.value = Date.now()
  gpsError.value = ''
  gpsPermissionDenied = false
  navigationAccuracy.value = Math.round(sample.accuracy)
  const position = sample.position
  if (!userLocation.value || userLocation.value.lat !== position.lat || userLocation.value.lng !== position.lng) userLocation.value = position
  void updateNavigationPositionMarker(position)
  updateOfflineLocationMarker(position)
  if (normalMapFollowing.value && gpsFixFresh(sample.timestamp, Date.now())) followMapGps(position)
  if (gpsFixFresh(sample.timestamp, Date.now())) completeGpsMeasurement(fix)
  if (navigationState.value !== 'active' || !gpsFixFresh(sample.timestamp, Date.now()) || (!isNew && !navigationAwaitingFreshFix)) return
  navigationAwaitingFreshFix = false
  updateNavigationHeading(position, fix.coords.heading, fix.coords.speed)
  if (navigationMessage.value.startsWith('Aktueller Standort wird') || navigationMessage.value.startsWith('Standort konnte nicht aktualisiert')) navigationMessage.value = ''
  if (offlineVisible.value && offlineMapInstance && navigationMapMode.value === 'follow') offlineMapInstance.setCenter([position.lng, position.lat])
  else if (map && navigationMapMode.value === 'follow') {
    if (navigationInitialZoomPending) {
      navigationInitialZoomPending = false
      showNavigationMapMode('follow')
    } else (map as ClusterMap).setCenter(position)
  }
  updateNavigationProgress(position, sample.accuracy)
  updateNavigationTransitRemainingTime()
  checkNavigationConnection()
  if (!navigationArrived.value) checkNavigationDeviation(position, sample.accuracy)
  checkNavigationArrivalV3(position, sample.accuracy)
  if (!navigationArrived.value) void updateNavigationRouteV3()
}
function completeGpsMeasurement(fix: GeolocationPosition | null, message = '') {
  const request = pendingGpsMeasurement
  if (!request) return
  pendingGpsMeasurement = null
  clearTimeout(request.timer)
  if (!request.current()) return
  if (fix && userLocation.value) request.success({ ...userLocation.value }, fix)
  else request.failure(message || 'Keine aktuelle GPS-Position verfügbar.')
}
function stopForegroundLocation() {
  ++locationWatchRevision
  if (locationWatchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(locationWatchId)
  locationWatchId = null
  gpsTracking.value = false
  completeGpsMeasurement(null, 'Standortabfrage unterbrochen.')
}
function startForegroundLocation(restart = false) {
  if (!locationTrackingEnabled || gpsSuspended.value || realtimeDisposed || document.visibilityState === 'hidden') return false
  if (!navigator.geolocation) { gpsError.value = 'Standortbestimmung wird von diesem Browser nicht unterstützt.'; return false }
  if (locationWatchId !== null && !restart) return true
  stopForegroundLocation()
  gpsError.value = ''
  gpsPermissionDenied = false
  gpsLastRefreshAttempt = Date.now()
  const revision = locationWatchRevision
  const current = () => revision === locationWatchRevision && !gpsSuspended.value && !realtimeDisposed
  try {
    locationWatchId = navigator.geolocation.watchPosition(fix => {
      if (current()) applyLocationFix(fix)
    }, error => {
      if (!current()) return
      gpsError.value = gpsErrorMessage(error)
      gpsPermissionDenied = error.code === 1
      completeGpsMeasurement(null, gpsError.value)
      if (navigationState.value === 'active') navigationMessage.value = 'Standort konnte nicht aktualisiert werden: ' + gpsError.value
    }, freshLocationOptions)
    gpsTracking.value = true
    return true
  } catch {
    gpsError.value = 'Standortbestimmung konnte nicht gestartet werden.'
    return false
  }
}
// Refresh through the same watch. Concurrent getCurrentPosition calls may stall while
// a watch is active, so replace the watch and resolve from its next fresh measurement.
function requestFreshLocation(current: () => boolean, success: (point: RoutePoint, fix: GeolocationPosition) => void, failure: (message: string) => void) {
  // A measurement delivered by the shared max-age-zero watch less than two seconds
  // ago is already fresh; otherwise ask the same watch for a new measurement.
  if (!gpsSuspended.value && gpsTracking.value && !gpsError.value && lastGpsFix && userLocation.value &&
      gpsFixFresh(lastGpsFix.timestamp, Date.now()) && Date.now() - lastGpsFix.timestamp <= 2000) {
    if (current()) success({ ...userLocation.value }, lastGpsFix)
    return
  }
  if (!startForegroundLocation(true)) { failure(gpsError.value || 'Standortbestimmung ist derzeit nicht verfügbar.'); return }
  pendingGpsMeasurement = {
    current, success, failure,
    timer: setTimeout(() => completeGpsMeasurement(null, 'Keine aktuelle GPS-Position verfügbar. Bitte erneut versuchen.'), 15000),
  }
}
function startNavigationTracking() {
  // A new watch starts from a fresh device fix, not the previously plotted route origin.
  navigationAwaitingFreshFix = true
  ++locationRequestId
  locationLoading.value = false
  const started = startForegroundLocation(true)
  if (!started) { navigationAwaitingFreshFix = false; navigationMessage.value = gpsError.value || 'GPS ist derzeit nicht verfügbar.' }
  return started
}
function startGpsClock() {
  gpsClock.value = Date.now()
  if (gpsClockTimer === null) gpsClockTimer = setInterval(() => {
    gpsClock.value = Date.now()
    // Some mobile browsers deliver very few watch callbacks while stationary.
    // Probe for a fresh fix only after silence, without restarting the watch or refreshing a preview route.
    if (!gpsTracking.value || gpsPermissionDenied || pendingGpsMeasurement || locationLoading.value || navigationPreviewLoading.value ||
        gpsFixFresh(gpsLastFixAt.value, gpsClock.value) || gpsClock.value - gpsLastRefreshAttempt < 20000) return
    requestFreshLocation(() => true, () => {}, message => {
      gpsError.value = message
    })
  }, 1000)
}
function suspendForegroundLocation() {
  gpsSuspended.value = true
  if (gpsClockTimer !== null) clearInterval(gpsClockTimer)
  gpsClockTimer = null
  gpsClock.value = Date.now()
  stopNavigationOrientationTracking()
  ++locationRequestId
  locationLoading.value = false
  if (isRoutePreview.value && navigationPreviewLoading.value) {
    previewInterrupted = true
    navigationPreviewRevision++
    navigationPreviewLoading.value = false
    navigationMessage.value = 'Standortabfrage pausiert.'
  }
  stopForegroundLocation()
  if (navigationState.value === 'active') navigationAwaitingFreshFix = true
}
function syncForegroundLocation() {
  if (document.visibilityState === 'hidden') { suspendForegroundLocation(); return }
  const wasSuspended = gpsSuspended.value
  gpsSuspended.value = false
  if (!locationTrackingEnabled || realtimeDisposed) return
  startGpsClock()
  startForegroundLocation()
  if (wasSuspended && navigationState.value === 'active') startNavigationOrientationTracking()
  if (previewInterrupted) {
    previewInterrupted = false
    if (isRoutePreview.value) refreshDirectPreviewLocation()
  }
}
function enableForegroundLocation() {
  locationTrackingEnabled = true
  syncForegroundLocation()
}
function startDayNavigationV3(targetId?: string, directPlaceId: string | null = null, initialMode?: 'walking') {
  if (navigationState.value !== 'idle') return
  navigationDirectPlaceId.value = directPlaceId
  const direct = navigationIsDirect.value
  if (!navigationStops.value.length) { navigationDirectPlaceId.value = null; navigationDirectPoi.value = null; navigationMessage.value = 'Für diesen Tag sind keine Stopps geplant.'; return }
  const index = navigationStops.value.findIndex(stop => targetId ? stop.id === targetId : !stopCompleted(stop))
  if (index < 0) { navigationDirectPlaceId.value = null; navigationDirectPoi.value = null; navigationMessage.value = 'Kein passendes Navigationsziel verfügbar.'; return }
  discardSavedNavigation()
  navigationTargetIndex.value = index
  navigationArrived.value = false
  navigationArrivalSamples = 0
  if (direct) {
    // A direct route always starts from a newly obtained GPS fix, not a stale preview position.
    ++locationRequestId
    locationLoading.value = false
    navigationLastRouteOrigin = null
    closePlacePopup()
    mapAllMenuOpen.value = false
    navigationMessage.value = 'Aktueller Standort wird ermittelt …'
  }
  if (!startNavigationTracking()) { navigationDirectPlaceId.value = null; navigationDirectPoi.value = null; return }
  navigationState.value = 'active'
  if (direct) suspendDayRouteForDirectNavigation()
  startNavigationOrientationTracking()
  if (userLocation.value) void updateNavigationPositionMarker(userLocation.value)
  navigationMapMode.value = direct ? 'overview' : 'follow'
  navigationInitialZoomPending = !direct
  if (!direct && userLocation.value) { showNavigationMapMode('follow'); navigationInitialZoomPending = false }
  navigationTravelMode.value = initialMode || plannedNavigationMode()
  navigationHeadingUp.value = true
  navigationPreviousPosition = null
  navigationDetailsOpen.value = false
  mobilePlacesOpen.value = false
  navigationLastRouteAt = 0
  navigationArrowHeading()
}
function pauseDayNavigationV3() {
  navigationAwaitingFreshFix = false
  navigationState.value = 'paused'
  navigationInitialZoomPending = false
  stopNavigationOrientationTracking()
  clearNavigationRouteV3()
  navigationArrowHeading()
}
function resumeDayNavigationV3() {
  if (startNavigationTracking()) {
    navigationState.value = 'active'
    navigationInitialZoomPending = navigationMapMode.value === 'follow'
    if (userLocation.value && navigationInitialZoomPending) { showNavigationMapMode('follow'); navigationInitialZoomPending = false }
    startNavigationOrientationTracking()
    navigationLastRouteAt = 0
    navigationArrowHeading()
  }
}
function stopDayNavigationV3() {
  const wasDirect = navigationIsDirect.value
  if (!isRoutePreview.value) discardSavedNavigation()
  navigationPreviewRevision++
  navigationPreviewOrigin.value = null
  navigationPreviewCalculatedAt.value = null
  navigationPreviewLoading.value = false
  navigationAwaitingFreshFix = false
  previewInterrupted = false
  navigationState.value = 'idle'
  navigationDirectPlaceId.value = null
  navigationDirectPoi.value = null
  navigationInitialZoomPending = false
  resetNavigationOrientation()
  mobilePlacesOpen.value = false
  clearNavigationRouteV3()
  navigationArrowHeading()
  navigationArrived.value = false
  navigationArrivalSamples = 0
  navigationMessage.value = ''
  if (wasDirect && routeVisible.value && !realtimeDisposed) void nextTick(() => showWalkingRoute())
}
function nextNavigationStopV3() {
  if (navigationTargetIndex.value < navigationStops.value.length - 1) { navigationTargetIndex.value++; navigationTravelMode.value = plannedNavigationMode(); navigationArrived.value = false; navigationArrivalSamples = 0; navigationMessage.value = ''; navigationLastRouteAt = 0; clearNavigationRouteV3(); if (navigationState.value === 'active') void updateNavigationRouteV3(true) }
}
const savedNavigation = ref<NavigationSession | null>(null)
const restoringNavigation = ref(false)
const navigationStorageWarning = ref('')
const savedNavigationTargetName = computed(() => {
  const saved = savedNavigation.value
  if (!saved) return ''
  return saved.targetId.startsWith('place:')
    ? places.value.find(place => 'place:' + place.id === saved.targetId)?.name || 'Gespeicherter Ort'
    : activities.value.find(activity => 'activity:' + activity.id === saved.targetId)?.name || 'Gespeicherter Termin'
})
function discardSavedNavigation() {
  if (auth.user) clearNavigationSession(localStorage, auth.user.id, trips.currentTrip?.id)
  savedNavigation.value = null
  navigationStorageWarning.value = ''
}
function persistNavigationSession() {
  const userId = auth.user?.id, tripId = trips.currentTrip?.id, target = navigationTarget.value
  if (!userId || !tripId || !target || navigationDirectPoi.value || restoringNavigation.value || (navigationState.value !== 'active' && navigationState.value !== 'paused')) return
  const saved = writeNavigationSession(localStorage, userId, {
    version: 1, tripId, day: navigationIsDirect.value && !todayIsTripDay.value ? firstTripDay() : selectedDay.value, targetId: target.id,
    ...(navigationDirectPlaceId.value ? { directPlaceId: navigationDirectPlaceId.value } : {}),
    mode: navigationTravelMode.value, state: navigationState.value,
    headingUp: navigationHeadingUp.value, savedAt: Date.now(),
  })
  navigationStorageWarning.value = saved ? '' : 'Navigationssitzung kann auf diesem Gerät nicht dauerhaft gespeichert werden.'
}
function loadSavedNavigation() {
  const userId = auth.user?.id, tripId = trips.currentTrip?.id
  if (!userId || !tripId) return
  const saved = readNavigationSession(localStorage, userId, tripId)
  if (!saved) return
  const days = tripDays.value.map(day => day.day_date)
  const targets = [
    ...places.value.filter(place => place.category !== 'hotel' && !place.visited && place.planned_day && place.latitude != null && place.longitude != null).map(place => ({ id: 'place:' + place.id, day: place.planned_day! })),
    ...activities.value.filter(activity => !activity.completed && activity.latitude != null && activity.longitude != null).map(activity => ({ id: 'activity:' + activity.id, day: tripDays.value.find(day => day.id === activity.trip_day_id)?.day_date || '' })),
    ...places.value.filter(p => p.category === 'hotel' && validCoordinates(p.latitude,p.longitude) && p.stay_from && p.stay_until).flatMap(p => days.filter(day => p.stay_from! <= day && day <= p.stay_until!).map(day => ({ id: 'place:' + p.id, day }))),
  ]
  const directPlace = saved.directPlaceId && places.value.some(p => p.id === saved.directPlaceId && validCoordinates(p.latitude,p.longitude))
  if (saved.directPlaceId ? directPlace && days.includes(saved.day) : resolveNavigationSession(saved, days, targets)) savedNavigation.value = saved
  else clearNavigationSession(localStorage, userId, tripId)
}
async function restoreSavedNavigation(resume: boolean) {
  const saved = savedNavigation.value
  if (!saved || restoringNavigation.value || navigationState.value !== 'idle' || saved.tripId !== trips.currentTrip?.id) return
  restoringNavigation.value = true
  try {
    if (!tripDays.value.some(day => day.day_date === saved.day)) { discardSavedNavigation(); return }
    if (activeTab.value !== 'today') openWorkspaceTab('today')
    todaySelectionDate = localToday.value
    selectedDay.value = saved.day
    await nextTick()
    navigationDirectPlaceId.value = saved.directPlaceId || todayHotels.value.find(p => 'place:' + p.id === saved.targetId)?.id || null
    const index = navigationStops.value.findIndex(stop => stop.id === saved.targetId && (navigationDirectPlaceId.value === stop.place?.id || !stopCompleted(stop)) && !!stopCoordinates(stop))
    if (index < 0 || trips.currentTrip?.id !== saved.tripId) { navigationDirectPlaceId.value = null; discardSavedNavigation(); return }
    // Never use a location, manoeuvre or transit prediction retained from a previous session.
    ++locationRequestId
    locationLoading.value = false
    navigationPreviousPosition = null
    navigationLastRouteOrigin = null
    navigationLastRouteAt = 0
    clearNavigationRouteV3()
    navigationTargetIndex.value = index
    navigationTravelMode.value = saved.mode
    navigationHeadingUp.value = saved.headingUp
    navigationMapMode.value = navigationIsDirect.value ? 'overview' : 'follow'
    navigationArrived.value = false
    navigationArrivalSamples = 0
    navigationState.value = 'paused'
    if (navigationIsDirect.value) suspendDayRouteForDirectNavigation()
    mobilePlacesOpen.value = false
    navigationMessage.value = 'Gespeicherte Navigation wiederhergestellt.'
    savedNavigation.value = null
    if (resume && startNavigationTracking()) {
      navigationState.value = 'active'
      navigationInitialZoomPending = !navigationIsDirect.value
      startNavigationOrientationTracking()
      navigationMessage.value = 'Aktueller Standort wird für die Navigation ermittelt …'
    }
  } finally {
    restoringNavigation.value = false
    persistNavigationSession()
  }
}
// Reevaluate at destination midnight (including a tab resumed after sleep),
// or if Today was opened before its trip days arrived. A manual preview stays
// selected until reopening Today or the local date changes. Never interrupt navigation.
watch([localToday, tripDays, navigationState, restoringNavigation], ([date, days, state, restoring]) => {
  if (activeTab.value !== 'today' || state !== 'idle' || restoring) return
  if (date !== todaySelectionDate || !days.some(day => day.day_date === selectedDay.value)) selectDefaultTodayDay()
})
watch(selectedDay, () => {
  if (!restoringNavigation.value && navigationState.value !== 'idle' && !navigationIsDirect.value) stopDayNavigationV3()
})
// Retain the current target by ID when Realtime or drag/drop changes the order.
watch(navigationStops, (next, previous) => {
  if (restoringNavigation.value || navigationState.value === 'idle') return
  // Explicit single destinations remain independent from the itinerary.
  if (navigationDirectPoi.value) return
  if (navigationDirectPlaceId.value) {
    if (next.length !== 1 || next[0]?.id !== 'place:' + navigationDirectPlaceId.value) stopDayNavigationV3()
    return
  }
  const id = previous[navigationTargetIndex.value]?.id
  if (!id) { stopDayNavigationV3(); return }
  const index = next.findIndex(stop => stop.id === id)
  if (index < 0) {
    // Completing the current activity advances to the next still-open target, not to an arbitrary index.
    if (id.startsWith('activity:') && activities.value.some(activity => 'activity:' + activity.id === id && activity.completed)) {
      const following = previous.slice(navigationTargetIndex.value + 1).find(stop => next.some(candidate => candidate.id === stop.id && !stopCompleted(candidate)))
      const nextIndex = following ? next.findIndex(stop => stop.id === following.id) : -1
      if (nextIndex >= 0) {
        navigationTargetIndex.value = nextIndex
        navigationTravelMode.value = plannedNavigationMode()
        navigationArrived.value = false; navigationArrivalSamples = 0; navigationMessage.value = ''; navigationLastRouteAt = 0
        clearNavigationRouteV3()
        if (navigationState.value === 'active') void updateNavigationRouteV3(true)
        return
      }
    }
    stopDayNavigationV3(); return
  }
  navigationTargetIndex.value = index
})
watch([navigationState, navigationTarget, navigationTravelMode, navigationHeadingUp], persistNavigationSession, { flush: 'post' })
watch(() => auth.user?.id, (id, previous) => {
  if (previous && previous !== id) {
    clearNavigationSession(localStorage, previous)
    locationTrackingEnabled = false
    suspendForegroundLocation()
    userLocation.value = null
    gpsLastFixAt.value = null
    lastGpsFix = null
    navigationAccuracy.value = null
    clearNavigationPositionMarker()
    offlineLocationMarker?.remove()
    offlineLocationMarker = null
    stopDayNavigationV3()
  }
}, { flush: 'sync' })

const addPlaceOpen = ref(false)
const addPlaceHost = ref<HTMLElement | null>(null)
const addPlaceName = ref('')
const addPlaceAddress = ref('')
const addPlaceCategory = ref('other')
const addPlaceNote = ref('')
const addPlaceLocalTip = ref(false)
const addPlaceDay = ref('')
const addPlaceStayFrom = ref('')
const addPlaceStayUntil = ref('')
const addPlaceCheckin = ref('')
const addPlaceCheckout = ref('')
const addPlaceSaving = ref(false)
const addPlaceMessage = ref('')
const parkingMessage = ref('')
const parkingSaving = ref(false)
const parkingSessions = ref<Record<string, ParkingSession>>({})
const parkingEditId = ref<string | null>(null)
const parkingLimitInput = ref('')
const parkingCostInput = ref('')
const parkingCurrencyInput = ref('EUR')
const parkingRemindInput = ref('')
watch(() => [auth.user?.id, trips.currentTrip?.id], ([user, trip]) => {
  parkingSessions.value = readParkingSessions(localStorage, user || '', trip || '')
  parkingEditId.value = null
  parkingMessage.value = ''
}, { immediate: true })
function persistParking(id: string, session: ParkingSession): boolean {
  const user = auth.user?.id, trip = trips.currentTrip?.id
  if (!user || !trip || !trips.canEditContent || !validParkingSession(session)) return false
  const rows = { ...parkingSessions.value, [id]: session }
  if (!writeParkingSessions(localStorage, user, trip, rows)) { parkingMessage.value = 'Parkdaten konnten auf diesem Gerät nicht gespeichert werden.'; return false }
  parkingSessions.value = rows
  return true
}
function newParkingSession(now: number): ParkingSession {
  return { startedAt: now, limitMinutes: null, cost: null, currency: 'EUR', remindMinutes: null, endedAt: null }
}
function editParking(id: string) {
  const session = parkingSessions.value[id]
  if (!trips.canEditContent || !session || session.endedAt !== null) return
  parkingEditId.value = id
  parkingLimitInput.value = session.limitMinutes?.toString() || ''
  parkingCostInput.value = session.cost?.toString() || ''
  parkingCurrencyInput.value = session.currency
  parkingRemindInput.value = session.remindMinutes?.toString() || ''
}
function saveParkingDetails(id: string) {
  const session = parkingSessions.value[id]
  if (!session || session.endedAt !== null || !trips.canEditContent) return
  const optionalNumber = (value: string) => value.trim() === '' ? null : Number(value.replace(',', '.'))
  const next = { ...session, limitMinutes: optionalNumber(parkingLimitInput.value), cost: optionalNumber(parkingCostInput.value), currency: parkingCurrencyInput.value.trim().toUpperCase(), remindMinutes: optionalNumber(parkingRemindInput.value) }
  if (!validParkingSession(next)) { parkingMessage.value = 'Parkdauer (1–10080 Min.), Gebühren, Währung oder Erinnerung prüfen. Erinnerungszeit darf Parkdauer nicht überschreiten.'; return }
  if (persistParking(id, next)) { parkingEditId.value = null; parkingMessage.value = 'Parkdaten auf diesem Gerät gespeichert.' }
}
function beginParking(id: string) {
  if (parkingSessions.value[id]) return
  if (persistParking(id, newParkingSession(Date.now()))) editParking(id)
}
function endParking(id: string) {
  const session = parkingSessions.value[id]
  if (!session || session.endedAt !== null || !trips.canEditContent) return
  if (persistParking(id, { ...session, endedAt: Math.max(Date.now(), session.startedAt) })) { parkingEditId.value = null; parkingMessage.value = 'Parkvorgang beendet. Der Parkplatz bleibt gespeichert.' }
}
function parkingStatus(id: string): string {
  void openingClockTick.value
  const session = parkingSessions.value[id]
  if (!session) return 'Kein Parkvorgang erfasst'
  if (session.endedAt !== null) return 'Beendet · ' + Math.max(0, Math.ceil((session.endedAt - session.startedAt) / 60000)) + ' Min.'
  const remaining = parkingRemainingMinutes(session, Date.now())
  if (remaining === null) return 'Parkvorgang läuft'
  const warning = parkingReminder(session, Date.now())
  return warning === 'expired' ? 'Parkzeit abgelaufen' : (warning === 'soon' ? '⚠ Parkzeit endet bald · ' : '') + remaining + ' Min. verbleibend'
}
function parkingDeadline(id: string): string {
  const session = parkingSessions.value[id]
  return session?.limitMinutes != null ? new Date(session.startedAt + session.limitMinutes * 60000).toLocaleString('de-DE') : ''
}
const addPlaceDuplicateId = ref<string | null>(null)
const sortByDistance = ref(false)
// Build refresh 2026-10-07: no functional change; triggers a fresh preview deployment.
let selectedGooglePlace: import('../services/google/maps').GooglePlaceDetails | null = null
let tripCenter = { lat: 50.1109, lng: 8.6821 }
let map: MapInstance | null = null
let infoWindow: InfoWindowInstance | null = null
let closeGooglePoiPopup: (() => void) | null = null
const markers = new Map<string, AdvancedMarkerInstance>()
const markerElements = new Map<string, HTMLElement>()
const markerPositions = new Map<string, MarkerPosition>()
type ClusterPosition = { lat: number | (() => number); lng: number | (() => number) }
type ClusterMap = MapInstance & { setCenter: (position: { lat: number; lng: number }) => void }
type ClusterRendererInput = { count: number; position: ClusterPosition }
type MarkerClustererInstance = {
  clearMarkers: (noDraw?: boolean) => void
  addMarkers: (markers: AdvancedMarkerInstance[], noDraw?: boolean) => void
  render: () => void
}
type MarkerClustererConstructor = new (options: {
  map: MapInstance
  markers: AdvancedMarkerInstance[]
  renderer: { render: (cluster: ClusterRendererInput, stats: unknown, map: ClusterMap) => AdvancedMarkerInstance }
  onClusterClick: null
}) => MarkerClustererInstance
type MarkerClustererWindow = Window & {
  markerClusterer?: { MarkerClusterer?: MarkerClustererConstructor }
}

let placeMarkerClusterer: MarkerClustererInstance | null = null

const visiblePlaces = computed(() => {
  const query = searchQuery.value.trim().toLocaleLowerCase('de')
  return places.value.filter((place) => {
    const categoryMatches = selectedCategory.value === 'all' || (place.category || 'other') === selectedCategory.value
    const searchMatches = !query || [place.name, place.address, place.note]
      .filter(Boolean)
      .some((value) => String(value).toLocaleLowerCase('de').includes(query))
    const dayMatches = activeTab.value === 'places' || (selectedDay.value === 'unplanned' ? !place.planned_day : place.planned_day === selectedDay.value || (place.category === 'hotel' && !!place.stay_from && !!place.stay_until && place.stay_from <= selectedDay.value && place.stay_until >= selectedDay.value))
    return categoryMatches && searchMatches && dayMatches && (!unvisitedOnly.value || !place.visited) && (!localOnly.value || !!place.is_local_tip)
  }).sort((a, b) => {
    if (!sortByDistance.value || !userLocation.value) return a.name.localeCompare(b.name, 'de')
    return distanceFromUser(a) - distanceFromUser(b)
  })
})
const mapVisiblePlaces = computed(() => nearbyMapActive.value
  ? nearbySuggestions.value.map(item => item.place)
  : places.value.filter(p => p.id === navigationDirectPlaceId.value || isSeparatePlaceMarker(p.category) || (activeTab.value === 'today' && p.id === selectedPlaceId.value) || visiblePlaces.value.some(v => v.id === p.id)))
const todayParking = computed(() => places.value.filter(p => p.category === 'parking' && (p.planned_day === selectedDay.value || (parkingSessions.value[p.id] && parkingSessions.value[p.id].endedAt === null))).sort((a,b) => (a.planned_order || 0) - (b.planned_order || 0)))
const placeCategories = ['food','cafe','bar','sight','culture','leisure','thermal','viewpoint','transport','area','hotel','parking','other']
const categories = computed(() => [...new Set(places.value.map(place => place.category || 'other'))].sort())

const activePlaceDistance = computed(() => {
  const place = activePlace.value
  const origin = userLocation.value
  if (!place || !origin || place.latitude == null || place.longitude == null) return null
  const toRad = (value: number) => value * Math.PI / 180
  const lat1 = toRad(origin.lat); const lat2 = toRad(Number(place.latitude))
  const dLat = lat2 - lat1; const dLng = toRad(Number(place.longitude) - origin.lng)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
})

function distanceFromUser(place: TripPlace) {
  const origin = userLocation.value
  if (!origin || place.latitude == null || place.longitude == null) return Number.POSITIVE_INFINITY
  const toRad = (value: number) => value * Math.PI / 180
  const lat1 = toRad(origin.lat), lat2 = toRad(Number(place.latitude))
  const dLat = lat2 - lat1, dLng = toRad(Number(place.longitude) - origin.lng)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function distanceLabel(distance: number) {
  return distance < 1 ? Math.round(distance * 1000) + ' m Luftlinie entfernt' : distance.toFixed(distance < 10 ? 1 : 0).replace('.', ',') + ' km Luftlinie entfernt'
}

const locationStatus = computed(() => locationLoading.value ? 'Standort wird ermittelt …' : gpsStatus.value)
const locationLoading = ref(false)
let initialLocationPending = true
let locationRequestId = 0
function pauseMapLocationFollow() {
  mapLocationFollow.value = false
  initialLocationPending = false
  lastMapFollowCenter = null
}
function enableMapLocationFollow() {
  mapLocationFollow.value = true
  lastMapFollowCenter = null
  if (userLocation.value && gpsFixFresh(gpsLastFixAt.value, Date.now())) followMapGps(userLocation.value, true)
}
function handleMapDragStart() {
  pauseMapLocationFollow()
  if (navigationState.value !== 'idle') { navigationMapMode.value = 'free'; navigationInitialZoomPending = false }
}
function centerGpsPosition(position: RoutePoint) {
  if (offlineVisible.value) {
    if (!offlineMapInstance) return
    offlineMapInstance.flyTo({ center: [position.lng, position.lat], zoom: Math.max(offlineMapInstance.getZoom(), 14) })
  } else if (map) {
    map.panTo(position)
    map.setZoom(Math.max(map.getZoom() || 0, 14))
  } else return
  initialLocationPending = false
  lastMapFollowCenter = { ...position }
}
function followMapGps(position: RoutePoint, force = false) {
  if (!normalMapFollowing.value) return
  if (initialLocationPending) { centerGpsPosition(position); return }
  // Suppress tiny GPS jitter while preserving the map's selected zoom.
  if (!force && lastMapFollowCenter && distanceBetween(lastMapFollowCenter, position) < 3) return
  if (offlineVisible.value) {
    if (!offlineMapInstance) return
    offlineMapInstance.setCenter([position.lng, position.lat])
  } else if (map) (map as ClusterMap).setCenter(position)
  else return
  lastMapFollowCenter = { ...position }
}
function requestUserLocation(center = false) {
  if (!navigator.geolocation) { gpsError.value = 'Standortbestimmung wird von diesem Browser nicht unterstützt.'; return }
  const id = ++locationRequestId
  const focusSequence = placeFocusSequence
  locationLoading.value = true
  requestFreshLocation(() => id === locationRequestId, position => {
    locationLoading.value = false
    if (center && focusSequence === placeFocusSequence && (navigationState.value === 'idle' ? mapLocationFollow.value : navigationMapMode.value !== 'free')) {
      if (navigationState.value === 'active') {
        showNavigationMapMode('follow')
        if (offlineVisible.value && offlineMapInstance) centerGpsPosition(position)
      } else {
        if (navigationState.value === 'paused') navigationMapMode.value = 'follow'
        centerGpsPosition(position)
      }
    }
  }, message => {
    locationLoading.value = false
    gpsError.value = message
    initialLocationPending = false
  })
}

async function saveParkingAtLocation() {
  const trip = trips.currentTrip
  const day = selectedDayRecord.value
  if (!trip || !day || !trips.canEditContent || !navigator.onLine || offlineVisible.value || todayPreview.value || addPlaceSaving.value || parkingSaving.value || navigationState.value !== 'idle') return
  if (!navigator.geolocation) { parkingMessage.value = 'Standortbestimmung wird nicht unterstützt.'; return }
  parkingSaving.value = true
  parkingMessage.value = 'Aktueller GPS-Standort wird ermittelt …'
  const userId = auth.user?.id
  try {
    const fix = await new Promise<GeolocationPosition>((resolve, reject) => requestFreshLocation(() => true, (_position, fix) => resolve(fix), message => reject(new Error(message))))
    const position = parkingPosition(fix.coords, fix.timestamp, Date.now())
    if (!position) { parkingMessage.value = 'GPS-Position ist zu ungenau oder veraltet. Bitte erneut versuchen.'; return }
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== userId || !trips.canEditContent || selectedDayRecord.value?.id !== day.id || todayPreview.value || !navigator.onLine) { parkingMessage.value = 'Reise, Reisetag oder Verbindung hat sich geändert. Bitte erneut versuchen.'; return }
    parkingMessage.value = 'Adresse und öffentliche Parkplätze werden gesucht …'
    let details: Awaited<ReturnType<typeof parkingLocationDetails>> = { address: '', candidates: [] }
    let lookupTimer: ReturnType<typeof setTimeout> | undefined
    try {
      details = await Promise.race([parkingLocationDetails(position), new Promise<typeof details>(resolve => { lookupTimer = setTimeout(() => resolve({ address: '', candidates: [] }), 6000) })])
    } catch { /* GPS remains sufficient to save a parking location. */ }
    finally { clearTimeout(lookupTimer) }
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== userId || !trips.canEditContent || selectedDayRecord.value?.id !== day.id || todayPreview.value || !navigator.onLine) { parkingMessage.value = 'Reise, Reisetag oder Verbindung hat sich geändert. Bitte erneut versuchen.'; return }
    const candidate = details.candidates
      .map(p => ({ p, distance: p.location ? distanceBetween(position, { lat: p.location.lat(), lng: p.location.lng() }) : Infinity }))
      .filter(row => Number.isFinite(row.distance) && row.distance <= 50)
      .sort((a,b) => a.distance - b.distance)[0]?.p
    const accepted = candidate && confirm('Öffentlichen Parkplatz übernehmen?\n' + candidate.displayName + '\n' + (candidate.formattedAddress || '') + '\n\nBei Abbrechen wird die GPS-Adresse verwendet.')
    const address = (accepted ? candidate?.formattedAddress?.trim() : '') || details.address || 'GPS: ' + position.lat.toFixed(6) + ', ' + position.lng.toFixed(6)
    const name = (accepted ? candidate?.displayName?.trim() : '') || (details.address ? 'Parkplatz – ' + details.address.split(',')[0].trim() : 'Parkplatz')
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== userId || !trips.canEditContent || selectedDayRecord.value?.id !== day.id || todayPreview.value || !navigator.onLine) return
    const order = nextParkingOrder(dayStops.value)
    const id = await addTripPlace(trip.id, {
      name, address, latitude: position.lat, longitude: position.lng,
      category: 'parking', dayId: day.id, plannedOrder: order,
      note: null, isLocalTip: false,
    })
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== userId) return
    const sessionSaved = persistParking(id, newParkingSession(fix.timestamp))
    try {
      const fresh = await listTripPlaces(trip.id)
      if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== userId) return
      places.value = fresh
      refreshMarkerAppearances()
      saveTripSnapshot()
      const added = fresh.find(p => p.id === id)
      if (added) {
        mobilePlacesOpen.value = false
        openPlace(added, true)
      }
      parkingMessage.value = sessionSaved ? 'Parkplatz gespeichert und Parkvorgang gestartet.' : 'Parkplatz gespeichert. Lokale Parkdaten konnten nicht gespeichert werden.'
    } catch {
      parkingMessage.value = 'Parkplatz gespeichert. Anzeige wird erneut synchronisiert.'
      scheduleRealtimeRefresh()
    }
  } catch (cause) {
    parkingMessage.value = cause instanceof Error ? cause.message : 'Parkplatz konnte nicht gespeichert werden. Standortfreigabe und Verbindung prüfen.'
  } finally { parkingSaving.value = false }
}

function googlePlaceCategory(place: import('../services/google/maps').GooglePlaceDetails) {
  const types = new Set([...(place.types || []), place.primaryType].filter(Boolean))
  const has = (...values: string[]) => values.some(value => types.has(value))
  if (has('lodging','hotel','motel','hostel','bed_and_breakfast','guest_house','resort_hotel')) return 'hotel'
  if (has('parking')) return 'parking'
  if (has('cafe','coffee_shop','bakery')) return 'cafe'
  if (has('bar','night_club')) return 'bar'
  if (has('restaurant','meal_takeaway','meal_delivery','food')) return 'food'
  if (has('museum','art_gallery','performing_arts_theater','movie_theater')) return 'culture'
  if (has('tourist_attraction','historical_landmark','monument','church','place_of_worship')) return 'sight'
  if (has('park','amusement_park','zoo','aquarium','stadium')) return 'leisure'
  if (has('spa')) return 'thermal'
  if (has('transit_station','train_station','subway_station','bus_station','airport')) return 'transport'
  if (has('neighborhood','locality','sublocality')) return 'area'
  return 'other'
}

async function openAddPlace() {
  if (!trips.canEditContent) return
  addPlaceOpen.value = true
  addPlaceMessage.value = ''
  addPlaceDuplicateId.value = null
  selectedGooglePlace = null
  addPlaceName.value = ''; addPlaceAddress.value = ''; addPlaceCategory.value = 'other'
  addPlaceNote.value = ''; addPlaceLocalTip.value = false; addPlaceDay.value = ''
  addPlaceStayFrom.value = trips.currentTrip?.start_date || ''; addPlaceStayUntil.value = trips.currentTrip?.end_date || ''
  addPlaceCheckin.value = ''; addPlaceCheckout.value = ''
  await nextTick()
  if (!addPlaceHost.value) return
  addPlaceHost.value.innerHTML = ''
  try {
    const { PlaceAutocompleteElement } = await getPlacesLibrary()
    const autocomplete = new PlaceAutocompleteElement({
      locationBias: { center: { lat: tripCenter.lat, lng: tripCenter.lng }, radius: 50000 },
    })
    autocomplete.placeholder = 'Restaurant, Café, Sehenswürdigkeit …'
    autocomplete.addEventListener('gmp-select', async event => {
      const prediction = event.placePrediction
      if (!prediction) return
      const place = prediction.toPlace()
      await place.fetchFields({ fields: ['id','displayName','formattedAddress','location','websiteURI','nationalPhoneNumber','regularOpeningHours','types','primaryType'] })
      selectedGooglePlace = place
      addPlaceName.value = place.displayName || ''
      addPlaceAddress.value = place.formattedAddress || ''
      addPlaceCategory.value = googlePlaceCategory(place)
      const duplicate = places.value.find(item =>
        (place.id && item.google_place_id === place.id) ||
        (item.name.trim().toLocaleLowerCase('de') === (place.displayName || '').trim().toLocaleLowerCase('de') &&
         (item.address || '').trim().toLocaleLowerCase('de') === (place.formattedAddress || '').trim().toLocaleLowerCase('de'))
      )
      addPlaceDuplicateId.value = duplicate?.id || null
      addPlaceMessage.value = duplicate
        ? '⚠️ Dieser Ort ist bereits in dieser Reise vorhanden.'
        : 'Google-Ort ausgewählt – Daten werden beim Speichern übernommen.'
    })
    addPlaceHost.value.appendChild(autocomplete)
  } catch (cause) {
    console.error('Google Places autocomplete could not be initialized', cause)
    addPlaceMessage.value = cause instanceof Error
      ? `Google-Ortssuche ist gerade nicht verfügbar: ${cause.message}`
      : 'Google-Ortssuche ist gerade nicht verfügbar. Der Ort kann manuell eingetragen werden.'
  }
}

async function saveNewPlace() {
  if (!trips.canEditContent) return
  const trip = trips.currentTrip
  if (!trip || !addPlaceName.value.trim() || !addPlaceAddress.value.trim()) {
    addPlaceMessage.value = 'Bitte Name und Adresse eintragen.'
    return
  }
  if (addPlaceDuplicateId.value) {
    addPlaceMessage.value = '⚠️ Dieser Ort ist bereits in dieser Reise vorhanden und wird nicht erneut hinzugefügt.'
    return
  }
  if (addPlaceCategory.value === 'hotel') {
    addPlaceMessage.value = stayError(addPlaceStayFrom.value,addPlaceStayUntil.value) || stayTimeError(addPlaceStayFrom.value,addPlaceStayUntil.value,addPlaceCheckin.value,addPlaceCheckout.value)
    if (addPlaceMessage.value) return
  }
  addPlaceSaving.value = true
  try {
    let position = selectedGooglePlace?.location
      ? { lat: selectedGooglePlace.location.lat(), lng: selectedGooglePlace.location.lng() }
      : await geocodeDestination(addPlaceName.value + ', ' + addPlaceAddress.value)
    const day = addPlaceCategory.value === 'hotel' ? undefined : tripDays.value.find(item => item.day_date === addPlaceDay.value)
    const order = day ? Math.max(0, ...places.value.filter(item => item.planned_day === day.day_date).map(item => item.planned_order || 0)) + 1 : null
    const placeId = await addTripPlace(trip.id, {
      name: addPlaceName.value.trim(), address: addPlaceAddress.value.trim(),
      latitude: position.lat, longitude: position.lng, category: addPlaceCategory.value,
      note: addPlaceNote.value.trim() || null, googlePlaceId: selectedGooglePlace?.id || null,
      website: selectedGooglePlace?.websiteURI || null, phone: selectedGooglePlace?.nationalPhoneNumber || null,
      openingHours: selectedGooglePlace?.regularOpeningHours?.weekdayDescriptions?.join('\n') || null,
      isLocalTip: addPlaceLocalTip.value, dayId: day?.id || null, plannedOrder: order,
      stayFrom: addPlaceCategory.value === 'hotel' ? addPlaceStayFrom.value : null,
      stayUntil: addPlaceCategory.value === 'hotel' ? addPlaceStayUntil.value : null,
      stayCheckin: addPlaceCategory.value === 'hotel' ? addPlaceCheckin.value || null : null,
      stayCheckout: addPlaceCategory.value === 'hotel' ? addPlaceCheckout.value || null : null,
    })
    places.value = await listTripPlaces(trip.id)
    const added = places.value.find(item => item.id === placeId)
    addPlaceOpen.value = false
    if (added) {
      refreshMarkerAppearances()
      mobilePlacesOpen.value = false
      openPlace(added, true)
    }
  } catch (cause) {
    addPlaceMessage.value = cause instanceof Error ? cause.message : 'Ort konnte nicht gespeichert werden.'
  } finally { addPlaceSaving.value = false }
}

function centerOnCurrentLocation() {
  // Close the map selection immediately, even while GPS is still being acquired.
  closePlacePopup()
  mapAllMenuOpen.value = false
  mobilePlacesOpen.value = false
  if (isRoutePreview.value) refreshDirectPreviewLocation()
  else {
    if (navigationState.value === 'idle') {
      mapLocationFollow.value = true
      initialLocationPending = true
      if (userLocation.value && gpsFixFresh(gpsLastFixAt.value, Date.now())) centerGpsPosition(userLocation.value)
    } else navigationMapMode.value = 'follow'
    requestUserLocation(true)
  }
}

const mapAllMenuOpen = ref(false)
function showAllPlacesOnMap() {
  // The Places tab intentionally shows all places independently of the selected day.
  hideRouteDisplay()
  openWorkspaceTab('places')
  selectedDay.value = 'unplanned'
  selectedCategory.value = 'all'
  unvisitedOnly.value = false
  localOnly.value = false
  searchQuery.value = ''
  sortByDistance.value = false
  mobilePlacesOpen.value = false
  void nextTick(() => fitAllPlaces())
}

function fitAllPlaces() {
  pauseMapLocationFollow()
  if (offlineVisible.value && offlineMapInstance) {
    const coords = mapVisiblePlaces.value
      .filter(p => p.latitude != null && p.longitude != null)
      .map(p => [Number(p.longitude), Number(p.latitude)] as [number, number])
      .filter(p => p.every(Number.isFinite))
    if (nearbyMapActive.value && userLocation.value) coords.push([userLocation.value.lng, userLocation.value.lat])
    const offlineMap = offlineMapInstance
    if (coords.length > 1) {
      const lngs = coords.map(p => p[0]), lats = coords.map(p => p[1])
      offlineMap.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 56, maxZoom: 16 })
    } else if (coords.length === 1) offlineMap.flyTo({ center: coords[0]!, zoom: 15 })
    return
  }
  if (!map) return
  const googleMaps = getGoogleMaps()
  const bounds = new googleMaps.LatLngBounds()
  let count = 0
  for (const place of mapVisiblePlaces.value) {
    if (place.latitude == null || place.longitude == null) continue
    bounds.extend({ lat: Number(place.latitude), lng: Number(place.longitude) }); count++
  }
  if (nearbyMapActive.value && userLocation.value) { bounds.extend(userLocation.value); count++ }
  if (nearbyMapActive.value && count === 1 && userLocation.value) { map.panTo(userLocation.value); map.setZoom(15) }
  else if (count) map.fitBounds(bounds, 56)
}

function centerOnDestination() {
  pauseMapLocationFollow()
  if (offlineVisible.value && offlineMapInstance && tripCenter) {
    offlineMapInstance.flyTo({ center: [tripCenter.lng, tripCenter.lat], zoom: 12 })
    return
  }
  map?.panTo(tripCenter); map?.setZoom(12)
}

function label(category: string) {
  return ({ food:'Essen', cafe:'Café', bar:'Bar', sight:'Sehenswürdigkeit', culture:'Kultur', leisure:'Freizeit', thermal:'Thermalbad', viewpoint:'Aussicht', transport:'Verkehr', area:'Gebiet', hotel:'Unterkunft', parking:'Parkplatz', other:'Sonstiges' } as Record<string,string>)[category] || category
}

let openingClockTimer: ReturnType<typeof setInterval> | null = null
function statusForPlace(place: TripPlace) {
  void openingClockTick.value
  const planned = activeTab.value === 'plan' || activeTab.value === 'today'
  return openingStatus(place.opening_hours, trips.currentTrip?.destination,
    planned && place.planned_day === selectedDay.value ? place.planned_day : null,
    planned && place.planned_day === selectedDay.value ? place.start_time : null)
}
const markerColors: Record<string,string> = { food:'#f97316', cafe:'#a16207', bar:'#7c3aed', sight:'#2563eb', culture:'#db2777', leisure:'#16a34a', thermal:'#0891b2', viewpoint:'#ca8a04', transport:'#475569', area:'#dc2626', hotel:'#0f766e', parking:'#1d4ed8', other:'#64748b' }

function markerState(place: TripPlace) {
  if (isSeparatePlaceMarker(place.category)) {
    return { color: markerColors[place.category!], scale: 1.2, opacity: 1, order: null as number | null, localTip: false, opening: 'unknown' as const }
  }
  const concreteDaySelected = activeTab.value !== 'places' && tripDays.value.some(day => day.day_date === selectedDay.value)
  const isInSelectedDay = concreteDaySelected && place.planned_day === selectedDay.value
  let color = markerColors[place.category || 'other'] || markerColors.other
  let scale = place.is_local_tip ? 1.12 : 1
  let opacity = 1
  if (concreteDaySelected) {
    if (isInSelectedDay) {
      color = '#2f625d'
      scale = 1.16
    }
  }
  // Visited places remain visible when they belong to the selected day.
  // Filtering, not opacity, decides whether a marker belongs on the map.
  const opening = statusForPlace(place)
  if (activeTab.value === 'places' && opening === 'closed') opacity = 0.42
  if (place.visited) { color = '#64748b'; opacity = Math.min(opacity, 0.65) }
  return { color, scale, opacity, order: isInSelectedDay ? dayStopNumber('place:' + place.id) : null, localTip: Boolean(place.is_local_tip), opening }
}

function markerContent(place: TripPlace) {
  const category = place.category || 'other'
  const state = markerState(place)
  const marker = document.createElement('div')
  marker.className = 'v3-place-marker'
  marker.dataset.placeId = place.id
  marker.style.setProperty('--marker-color', state.color)
  marker.style.setProperty('--marker-scale', String(state.scale))
  marker.style.opacity = String(state.opacity)
  marker.dataset.opening = state.opening
  marker.title = place.name

  const pin = document.createElement('span')
  pin.className = 'v3-place-marker__pin'
  const icon = document.createElement('span')
  icon.className = 'v3-place-marker__icon'
  if (state.order != null) {
    icon.classList.add('v3-place-marker__order')
    icon.textContent = String(state.order)
  } else if (state.localTip) {
    icon.classList.add('v3-place-marker__star')
    icon.textContent = '★'
  } else {
    icon.innerHTML = markerSvg(category)
  }
  pin.appendChild(icon)

  const name = document.createElement('span')
  name.className = 'v3-place-marker__label'
  name.textContent = place.name
  marker.append(pin, name)
  markerElements.set(place.id, marker)
  return marker
}
function markerSvg(category: string) {
  const icons: Record<string,string> = {
    food: '<path d="M7 3v7M10 3v7M7 7h3M8.5 10v11M16 3v18M16 3c3 2 3 7 0 9"/>',
    cafe: '<path d="M5 8h11v5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8Zm11 2h2a3 3 0 0 1 0 6h-3M7 4h8"/>',
    bar: '<path d="M5 4h14l-6 8v6M9 21h8M7 8h10"/>',
    sight: '<path d="M4 9h16M6 9v9M10 9v9M14 9v9M18 9v9M3 20h18M12 3l9 4H3l9-4Z"/>',
    culture: '<path d="M4 5c3-2 5 0 8 0s5-2 8 0v8c0 5-4 8-8 9-4-1-8-4-8-9V5Zm3 5h3M14 10h3M9 15c2 2 4 2 6 0"/>',
    leisure: '<path d="M12 21V10M12 10c-4 0-7-2-8-6 4 0 7 2 8 6Zm0 4c4 0 7-2 8-6-4 0-7 2-8 6Z"/>',
    thermal: '<path d="M7 4c-2 2 2 3 0 5s2 3 0 5M12 4c-2 2 2 3 0 5s2 3 0 5M17 4c-2 2 2 3 0 5s2 3 0 5M4 19h16"/>',
    viewpoint: '<path d="M3 12s3-5 9-5 9 5 9 5-3 5-9 5-9-5-9-5Zm9-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"/>',
    transport: '<path d="M7 3h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm-1 8h12M8 21l2-3M16 21l-2-3M8 7h8"/>',
    area: '<path d="M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/>',
    hotel: '<path d="M4 19V6M4 14h16v5M7 10h5a3 3 0 0 1 3 3v1M7 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/>',
    parking: '<path d="M8 20V4h6a5 5 0 0 1 0 10H8"/>',
    other: '<circle cx="12" cy="12" r="3"/>',
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (icons[category] || icons.other) + '</svg>'
}
function reconcilePlaceMarkers() {
  if (!map) return
  const changes = markerChanges(markerPositions, places.value)
  for (const id of changes.remove) {
    const marker = markers.get(id)
    if (marker) marker.map = null
    markers.delete(id)
    markerElements.delete(id)
    markerPositions.delete(id)
  }
  if (!changes.add.length) return
  const { AdvancedMarkerElement } = getMarkerLibrarySync()
  for (const { id, position } of changes.add) {
    const place = places.value.find(item => item.id === id)
    if (!place) continue
    const marker = new AdvancedMarkerElement({
      map: placeMarkerClusterer ? null : map, position, title: place.name,
      content: markerContent(place), gmpClickable: true,
      zIndex: isSeparatePlaceMarker(place.category) ? 900 : place.is_local_tip ? 100 : 1,
    })
    marker.addEventListener('gmp-click', () => {
      const current = places.value.find(item => item.id === id)
      if (current) openPlace(current)
    })
    markers.set(id, marker)
    markerPositions.set(id, position)
  }
}
function refreshMarkerAppearances() {
  // Reconcile additions, removals and changed coordinates before styling.
  // Stable marker identities are retained for ordinary metadata updates.
  reconcilePlaceMarkers()
  for (const place of places.value) {
    const marker = markers.get(place.id)
    const element = markerElements.get(place.id)
    if (!marker || !element) continue
    const state = markerState(place)
    element.style.setProperty('--marker-color', state.color)
    element.style.setProperty('--marker-scale', String(state.scale))
    element.style.opacity = String(state.opacity)
    element.dataset.opening = state.opening
    element.title = place.name

    const icon = element.querySelector('.v3-place-marker__icon') as HTMLElement | null
    const labelElement = element.querySelector('.v3-place-marker__label') as HTMLElement | null
    if (icon) {
      icon.className = 'v3-place-marker__icon'
      if (state.order != null) {
        icon.classList.add('v3-place-marker__order')
        icon.textContent = String(state.order)
      } else if (state.localTip) {
        icon.classList.add('v3-place-marker__star')
        icon.textContent = '★'
      } else {
        icon.innerHTML = markerSvg(place.category || 'other')
      }
    }
    if (labelElement) labelElement.textContent = place.name
    marker.title = place.name
    marker.zIndex = isSeparatePlaceMarker(place.category) ? 900 :
      (tripDays.value.some(day => day.day_date === selectedDay.value) && place.planned_day === selectedDay.value)
        ? 500 + (place.planned_order || 0)
        : place.is_local_tip ? 100 : 1
  }
  syncSelectedMarker()
  syncMarkerVisibility()
}
function syncSelectedMarker() {
  for (const [id, element] of markerElements) {
    element.classList.toggle('v3-place-marker--selected', id === selectedPlaceId.value)
  }
}

function closePlacePopup() {
  cancelPendingPlaceFocus()
  closeGooglePoiPopup?.()
  activeActivity.value = null
  activityPosition.value = null
  infoWindow?.close()
  activePlace.value = null
  editingPlace.value = false
  selectedPlaceId.value = null
  syncSelectedMarker()
}

let pendingPlaceFocus: ReturnType<typeof setTimeout> | null = null
let pendingPlaceFallback: ReturnType<typeof setTimeout> | null = null
let pendingPlaceIdle: { remove: () => void } | null = null
let placeFocusSequence = 0
function cancelPendingPlaceFocus() {
  placeFocusSequence++
  if (pendingPlaceFocus !== null) clearTimeout(pendingPlaceFocus)
  pendingPlaceFocus = null
  if (pendingPlaceFallback !== null) clearTimeout(pendingPlaceFallback)
  pendingPlaceFallback = null
  pendingPlaceIdle?.remove()
  pendingPlaceIdle = null
}
function focusDayPlace(place: TripPlace) {
  pauseMapLocationFollow()
  if (offlineVisible.value && offlineMapInstance && place.latitude != null && place.longitude != null) {
    openPlace(place, true)
    return
  }
  if (!map || place.latitude == null || place.longitude == null) {
    openPlace(place, true)
    return
  }
  closePlacePopup()
  const sequence = placeFocusSequence
  map.panTo({ lat: Number(place.latitude), lng: Number(place.longitude) })
  map.setZoom(Math.max(map.getZoom() || 0, 16))
  const reveal = () => {
    if (sequence !== placeFocusSequence) return
    pendingPlaceIdle?.remove()
    pendingPlaceIdle = null
    if (pendingPlaceFallback !== null) clearTimeout(pendingPlaceFallback)
    pendingPlaceFallback = null
    pendingPlaceFocus = setTimeout(() => {
      pendingPlaceFocus = null
      if (sequence === placeFocusSequence) openPlace(place, false)
    }, 200)
  }
  pendingPlaceIdle = map.addListener('idle', reveal)
  pendingPlaceFallback = setTimeout(reveal, 1800)
}
function openPlace(place: TripPlace, focus = false) {
  pauseMapLocationFollow()
  cancelPendingPlaceFocus()
  closeGooglePoiPopup?.()
  activeActivity.value = null
  activityPosition.value = null
  if ((!map || !markers.has(place.id)) && !(offlineVisible.value && offlineMapInstance)) return
  initializingPlaceTime = true
  popupDay.value = place.planned_day || ''
  popupStart.value = place.start_time?.slice(0, 5) || ''
  popupEnd.value = place.end_time?.slice(0, 5) || ''
  resetPlaceTimeDrafts()
  activePlace.value = place
  initializingPlaceTime = false
  selectedPlaceId.value = place.id
  syncSelectedMarker()
  if (place.latitude != null && place.longitude != null) {
    const lat = Number(place.latitude), lng = Number(place.longitude)
    if (offlineVisible.value && offlineMapInstance) {
      offlineMapInstance.flyTo({ center: [lng, lat], zoom: Math.max(offlineMapInstance.getZoom(), 16) })
    } else {
      map?.panTo({ lat, lng })
      if (focus && map) map.setZoom(Math.max(map.getZoom() || 0, 16))
    }
  }
}

const planningSaving = ref(false)
const planningError = ref('')
let planningQueue = Promise.resolve()
let pendingPlanningWrites = 0
let localPlanningRevision = 0
function savePlanning() {
  if (!trips.canEditContent) return
  const place = activePlace.value
  const trip = trips.currentTrip
  if (!place || !trip) return
  const placeId = place.id
  const dayDate = popupDay.value
  const start = dayDate ? popupStart.value || null : null
  const end = dayDate ? popupEnd.value || null : null
  const day = tripDays.value.find(item => item.day_date === dayDate)
  const previousDay = place.planned_day
  const order = day ? (previousDay === dayDate ? place.planned_order : Math.max(0, ...places.value.filter(item => item.planned_day === dayDate).map(item => item.planned_order || 0)) + 1) : null
  const revision = ++localPlanningRevision
  pendingPlanningWrites++
  planningSaving.value = true
  planningError.value = ''
  // Reflect the newest edit immediately, including when the popup is closed.
  place.planned_day = day?.day_date || null
  place.planned_order = order
  place.start_time = start
  place.end_time = end
  planningQueue = planningQueue.catch(() => {}).then(async () => {
    const current = places.value.find(item => item.id === placeId)
    if (!current) return
    try {
      await updateTripPlacePlanning(trip.id, current, day?.id || null, order, start, end)
      if (revision === localPlanningRevision) refreshMarkerAppearances()
    } catch (cause) {
      planningError.value = cause instanceof Error ? cause.message : 'Automatisches Speichern fehlgeschlagen.'
      console.error('Zeitplanung konnte nicht gespeichert werden', { placeId, start, end, cause })
    }
  }).finally(() => {
    pendingPlanningWrites--
    planningSaving.value = pendingPlanningWrites > 0
  })
}
// Manual entry updates the same refs as the clock picker, so the existing autosave watcher runs.
watch(popupStart, value => { manualTimeDraft.popupStart = value; manualTimeInvalid.popupStart = false }, { flush: 'sync' })
watch(popupEnd, value => { manualTimeDraft.popupEnd = value; manualTimeInvalid.popupEnd = false }, { flush: 'sync' })
watch(activityStart, value => { manualTimeDraft.activityStart = value; manualTimeInvalid.activityStart = false }, { flush: 'sync' })
watch([popupDay, popupStart, popupEnd], () => {
  if (!initializingPlaceTime && !offlineVisible.value && activePlace.value && !editingPlace.value) savePlanning()
}, { flush: 'sync' })
let realtimeChannel: RealtimeChannel | null = null
let realtimeRefreshTimer: ReturnType<typeof setTimeout> | null = null
let realtimeRefreshRunning = false
let realtimeRefreshRequested = false
let realtimeDisposed = false
function realtimeWritePending() {
  return loading.value || editingPlace.value || pendingPlanningWrites > 0 || dayPlanSaving.value
    || activitySaving.value || addPlaceSaving.value || parkingSaving.value || connectionsBusy.value || hotelBusy.value || backupImporting.value || anchorSaving.value
    || visitedUpdating.value.length > 0 || activityCompletionUpdating.value.length > 0 || Boolean(stopDrag)
}
async function refreshRemotePlaces() {
  const trip = trips.currentTrip
  if (realtimeDisposed || !trip || !navigator.onLine || realtimeRefreshRunning) return
  if (realtimeWritePending()) {
    scheduleRealtimeRefresh(1000)
    return
  }
  realtimeRefreshRunning = true
  realtimeRefreshRequested = false
  try {
    const fresh = await listTripPlaces(trip.id)
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || !navigator.onLine) return
    // Do not install a snapshot fetched before a new local edit or newer event.
    if (realtimeWritePending() || realtimeRefreshRequested) {
      realtimeRefreshRequested = true
      return
    }
    const byId = new Map(fresh.map(place => [place.id, place]))
    places.value = fresh
    if (activePlace.value) {
      const updated = byId.get(activePlace.value.id)
      if (updated) {
        initializingPlaceTime = true
        try {
          popupDay.value = updated.planned_day || ''
          popupStart.value = updated.start_time?.slice(0, 5) || ''
          popupEnd.value = updated.end_time?.slice(0, 5) || ''
          activePlace.value = updated
        } finally { initializingPlaceTime = false }
      } else closePlacePopup()
    }
    refreshMarkerAppearances()
    saveTripSnapshot()
    // A failure in a secondary query must not prevent metadata/marker refresh.
    await Promise.all([loadActivities(), syncStopTravelModes(), loadConnections()])
    if (!realtimeDisposed && trips.currentTrip?.id === trip.id) saveTripSnapshot()
  } catch (cause) {
    console.error('Realtime-Aktualisierung fehlgeschlagen', cause)
  } finally {
    realtimeRefreshRunning = false
    if (realtimeRefreshRequested) scheduleRealtimeRefresh()
  }
}
function scheduleRealtimeRefresh(delay = 450) {
  if (realtimeDisposed || !navigator.onLine || !trips.currentTrip) return
  realtimeRefreshRequested = true
  if (realtimeRefreshRunning || realtimeRefreshTimer) return
  realtimeRefreshTimer = setTimeout(() => {
    realtimeRefreshTimer = null
    void refreshRemotePlaces()
  }, delay)
}
function subscribeTripRealtime() {
  const trip = trips.currentTrip
  if (realtimeDisposed || realtimeChannel || !trip || !navigator.onLine) return
  realtimeChannel = supabase.channel('v3-trip-places-' + trip.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_places', filter: 'trip_id=eq.' + trip.id }, () => scheduleRealtimeRefresh())
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'places' }, payload => {
      // RLS governs delivery; shared places have no trip_id column.
      // Refresh only if the changed place is linked to this workspace.
      if (isRelevantPlaceUpdate(payload.new, places.value)) scheduleRealtimeRefresh()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_connections', filter: 'trip_id=eq.' + trip.id }, () => scheduleRealtimeRefresh())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_activities', filter: 'trip_id=eq.' + trip.id }, () => scheduleRealtimeRefresh())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_try_items', filter: 'trip_id=eq.' + trip.id }, () => { void loadTryItems() })
    .subscribe(status => {
      if (status === 'SUBSCRIBED') scheduleRealtimeRefresh()
    })
}
function handleRealtimeResume() {
  if (document.visibilityState === 'hidden' || !navigator.onLine) return
  subscribeTripRealtime()
  scheduleRealtimeRefresh()
}

const visitedUpdating = ref<string[]>([])
async function toggleTodayVisited(place: TripPlace) {
  const trip = trips.currentTrip
  if (!trip || !trips.canEditContent || visitedUpdating.value.includes(place.id)) return
  const previous = Boolean(place.visited)
  place.visited = !previous
  visitedUpdating.value = [...visitedUpdating.value, place.id]
  try {
    const day = tripDays.value.find(item => item.day_date === place.planned_day)
    await updateTripPlacePlanning(trip.id, place, day?.id || null, place.planned_order, place.start_time, place.end_time, place.visited)
    saveTripSnapshot()
    refreshMarkerAppearances()
  } catch (error) {
    place.visited = previous
    refreshMarkerAppearances()
    console.error('Besucht-Status konnte nicht gespeichert werden', error)
  } finally {
    visitedUpdating.value = visitedUpdating.value.filter(id => id !== place.id)
  }
}

async function toggleVisited() {
  const place = activePlace.value
  if (place) await toggleTodayVisited(place)
}

async function savePlaceEdit() {
  if (!trips.canEditContent) return
  const place = activePlace.value
  if (!place) return
  if (place.category === 'hotel') {
    planningError.value = stayError(place.stay_from,place.stay_until) || stayTimeError(place.stay_from,place.stay_until,place.stay_checkin_time,place.stay_checkout_time)
    if (planningError.value) return
  }
  const previousLat = place.latitude
  const previousLng = place.longitude
  const addressChanged = (place.address || '').trim() !== editOriginalAddress.value.trim()
  let position: { lat: number; lng: number } | null = null
  if (addressChanged && place.address?.trim()) {
    position = await geocodeDestination(place.address.trim())
  }
  await updatePlaceDetails(place, {
    name: place.name, address: place.address || '', category: place.category || 'other',
    note: place.note || '', isLocalTip: Boolean(place.is_local_tip),
    latitude: position?.lat, longitude: position?.lng,
  })
  const trip = trips.currentTrip
  if (trip) {
    if (place.category === 'hotel') {
      if (!place.stay_from || !place.stay_until || place.stay_until < place.stay_from) return
      await updateTripPlaceStay(trip.id, place.id, place.stay_from, place.stay_until)
      place.planned_day = null; place.planned_order = null; place.start_time = null; place.end_time = null; place.visited = false
    } else if (place.stay_from || place.stay_until) {
      await updateTripPlaceStay(trip.id, place.id, null, null, place.stay_checkin_time === undefined ? undefined : null, place.stay_checkout_time === undefined ? undefined : null)
      place.stay_from = null; place.stay_until = null
      if (place.stay_checkin_time !== undefined) place.stay_checkin_time = null
      if (place.stay_checkout_time !== undefined) place.stay_checkout_time = null
    }
  }
  if (position) {
    place.latitude = position.lat
    place.longitude = position.lng
  }
  editingPlace.value = false
  refreshMarkerAppearances()
  saveTripSnapshot()
  scheduleRealtimeRefresh()
  if (position && (previousLat !== position.lat || previousLng !== position.lng)) {
    map?.panTo(position)
    window.requestAnimationFrame(() => {
      map?.panBy(0, 0)
      window.dispatchEvent(new Event('resize'))
    })
  }
}

async function removeParking(place: TripPlace) {
  const trip = trips.currentTrip, user = auth.user?.id
  if (!trip || !user || place.category !== 'parking' || !trips.canEditContent || parkingSaving.value || !navigator.onLine || offlineVisible.value || navigationState.value !== 'idle') return
  if (!confirm('„' + place.name + '“ wirklich aus der Reise löschen? Auch die lokalen Parkdaten werden entfernt.')) return
  parkingSaving.value = true
  try {
    await deleteTripPlace(trip.id, place.id)
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== user) return
    const rows = { ...parkingSessions.value }
    delete rows[place.id]
    const stored = writeParkingSessions(localStorage, user, trip.id, rows)
    parkingSessions.value = rows
    if (parkingEditId.value === place.id) parkingEditId.value = null
    places.value = places.value.filter(item => item.id !== place.id)
    if (activePlace.value?.id === place.id) closePlacePopup()
    if (savedNavigation.value?.targetId === 'place:' + place.id) discardSavedNavigation()
    refreshMarkerAppearances()
    saveTripSnapshot()
    parkingMessage.value = stored ? 'Parkplatz gelöscht.' : 'Parkplatz gelöscht; lokale Parkdaten konnten nicht vollständig bereinigt werden.'
  } catch (cause) {
    parkingMessage.value = cause instanceof Error ? cause.message : 'Parkplatz konnte nicht gelöscht werden.'
  } finally { parkingSaving.value = false }
}
async function saveHotelStay(id: string, from: string, until: string, checkin: string | null, checkout: string | null) {
  const trip = trips.currentTrip, user = auth.user?.id
  const hotel = hotelPlaces.value.find(place => place.id === id)
  if (!trip || !user || !hotel || !trips.canEditContent || !navigator.onLine || offlineVisible.value || hotelBusy.value) return
  hotelError.value = stayError(from, until) || stayTimeError(from,until,checkin,checkout)
  if (hotelError.value) return
  hotelBusy.value = true
  try {
    await updateTripPlaceStay(trip.id, id, from, until, checkin ?? (hotel.stay_checkin_time === undefined ? undefined : null), checkout ?? (hotel.stay_checkout_time === undefined ? undefined : null))
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== user) return
    const updated = { ...hotel, stay_from: from, stay_until: until, stay_checkin_time: checkin ?? (hotel.stay_checkin_time === undefined ? undefined : null), stay_checkout_time: checkout ?? (hotel.stay_checkout_time === undefined ? undefined : null), planned_day: null, planned_order: null, start_time: null, end_time: null, visited: false }
    places.value = places.value.map(place => place.id === id ? updated : place)
    if (activePlace.value?.id === id) closePlacePopup()
    hotelPanel.value?.close()
    saveTripSnapshot()
  } catch (cause) {
    hotelError.value = 'Zeitraum konnte nicht gespeichert werden: ' + ((cause as {message?:string})?.message || 'Bitte erneut versuchen.') + (['42703','PGRST204'].includes((cause as {code?:string})?.code || '') ? ' Die Supabase-Migration für Hotelzeiten muss ausgeführt werden.' : '')
  } finally { hotelBusy.value = false; scheduleRealtimeRefresh() }
}

async function removeHotel(hotel: TripPlace) {
  const trip = trips.currentTrip, user = auth.user?.id
  if (!trip || !user || !hotelPlaces.value.some(place => place.id === hotel.id) || !trips.canEditContent || !navigator.onLine || offlineVisible.value || hotelBusy.value) return
  if (!confirm('„' + hotel.name + '“ wirklich aus der Reise löschen?')) return
  hotelBusy.value = true
  hotelError.value = ''
  try {
    await deleteTripPlace(trip.id, hotel.id)
    if (realtimeDisposed || trips.currentTrip?.id !== trip.id || auth.user?.id !== user) return
    if (activePlace.value?.id === hotel.id) closePlacePopup()
    places.value = places.value.filter(place => place.id !== hotel.id)
    saveTripSnapshot()
  } catch (cause) {
    hotelError.value = 'Unterkunft konnte nicht gelöscht werden: ' + ((cause as {message?:string})?.message || 'Bitte erneut versuchen.')
  } finally { hotelBusy.value = false; scheduleRealtimeRefresh() }
}

async function removeActivePlace() {
  const place = activePlace.value; const trip = trips.currentTrip
  if (place?.category === 'parking') { await removeParking(place); return }
  if (!place || !trip || !trips.canEditContent || !confirm(`„${place.name}“ wirklich aus der Reise löschen?`)) return
  await deleteTripPlace(trip.id, place.id)
  places.value = places.value.filter(item => item.id !== place.id)
  closePlacePopup(); refreshMarkerAppearances()
}

function createClusterMarker({ count, position }: ClusterRendererInput, _stats: unknown, clusterMap: ClusterMap) {
  const element = document.createElement('div')
  element.className = 'v3-marker-cluster'
  element.textContent = String(count)
  element.setAttribute('aria-label', count + ' Orte in diesem Bereich')
  const { AdvancedMarkerElement } = getMarkerLibrarySync()
  const clusterMarker = new AdvancedMarkerElement({
    position, content: element, zIndex: 1000 + Number(count || 0),
    title: count + ' Orte', gmpClickable: true,
  })
  clusterMarker.addEventListener('gmp-click', () => {
    if (!clusterMap || !position) return
    pauseMapLocationFollow()
    const lat = typeof position.lat === 'function' ? position.lat() : position.lat
    const lng = typeof position.lng === 'function' ? position.lng() : position.lng
    clusterMap.setCenter({ lat, lng })
    clusterMap.setZoom(Math.min((Number(clusterMap.getZoom()) || 0) + 2, 20))
  })
  return clusterMarker
}

function syncMarkerVisibility() {
  const visibleIds = new Set(mapVisiblePlaces.value.map((place) => place.id))
  const separateIds = new Set(places.value.filter(p => isSeparatePlaceMarker(p.category)).map(p => p.id))
  const visibleMarkers: AdvancedMarkerInstance[] = []

  if (placeMarkerClusterer) {
    // First clear the clusterer's current rendering, including cluster markers.
    // clearMarkers(true) deliberately skips rendering, so excluded AdvancedMarkers
    // must also be detached explicitly to avoid stale markers on the map.
    placeMarkerClusterer.clearMarkers()
    for (const [id, marker] of markers) {
      if (separateIds.has(id) && visibleIds.has(id)) {
        marker.map = map
      } else if (visibleIds.has(id)) {
        visibleMarkers.push(marker)
      } else {
        marker.map = null
      }
    }
    placeMarkerClusterer.addMarkers(visibleMarkers)
  } else {
    for (const [id, marker] of markers) {
      marker.map = visibleIds.has(id) ? map : null
    }
  }

  if (selectedPlaceId.value && !visibleIds.has(selectedPlaceId.value)) {
    selectedPlaceId.value = null
    syncSelectedMarker()
    infoWindow?.close()
  }
}

const offlineSnapshotTime = ref('')
const offlineSnapshotError = ref('')
function snapshotKey(tripId: string) { return 'travel-planner-v3-snapshot:' + auth.user?.id + ':' + tripId }
function saveTripSnapshot() {
  const trip = trips.currentTrip
  if (!trip || !auth.user || !navigator.onLine || tryError.value || offlineCacheDisabled.value) return
  try {
    const savedAt = new Date().toISOString()
    localStorage.setItem(snapshotKey(trip.id), JSON.stringify({ trip, places: places.value, days: tripDays.value, activities: activities.value, tryItems: tryItems.value, connections: connections.value, savedAt }))
    offlineSnapshotTime.value = savedAt
    offlineSnapshotError.value = ''
  } catch { offlineSnapshotError.value = 'Reisedaten konnten nicht lokal gespeichert werden.' }
}
function restoreTripSnapshot(): boolean {
  const id = trips.currentTrip?.id || localStorage.getItem('travelPlannerLastTripId')
  if (!id || !auth.user) return false
  try {
    const snapshot = JSON.parse(localStorage.getItem(snapshotKey(id)) || 'null')
    if (!snapshot || snapshot.trip?.id !== id || !Array.isArray(snapshot.places) || !Array.isArray(snapshot.days) || !Array.isArray(snapshot.activities) || !Array.isArray(snapshot.tryItems)) return false
    trips.select(snapshot.trip)
    places.value = snapshot.places
    tripDays.value = snapshot.days
    activities.value = snapshot.activities
    tryItems.value = snapshot.tryItems
    connections.value = Array.isArray(snapshot.connections) ? snapshot.connections.filter((row: unknown) => validConnection(row,id)) : []
    connectionsReady.value = false
    offlineSnapshotTime.value = snapshot.savedAt
    return true
  } catch { return false }
}
async function restoreTrip() {
  if (trips.currentTrip) return
  if (!auth.user) return
  await trips.load(auth.user.id)
  const remembered = localStorage.getItem('travelPlannerLastTripId')
  const trip = trips.trips.find(item => item.id === remembered)
  if (trip) trips.select(trip)
}

const availableVersion = ref('')
const appUpdateChecking = ref(false)
const appUpdateApplying = ref(false)
const appUpdateAvailable = ref(false)
const appUpdateMessage = ref('')
async function checkWorkspaceUpdate(automatic = false) {
  if (appUpdateChecking.value || appUpdateApplying.value) return
  appUpdateChecking.value = true
  appUpdateAvailable.value = false
  appUpdateMessage.value = ''
  try {
    if (!navigator.onLine) throw new Error('Für die Update-Suche ist eine Internetverbindung erforderlich.')
    const metadata = await fetch('/version.json', { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('Versionsabfrage fehlgeschlagen.'); return r.json() })
    availableVersion.value = typeof metadata.version === 'string' ? metadata.version : ''
    const registration = await navigator.serviceWorker?.getRegistration()
    if (!registration) throw new Error('PWA wird eingerichtet. Bitte die App erneut öffnen.')
    await registration.update()
    const worker = registration.installing
    if (worker) await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => { worker.removeEventListener('statechange', changed); reject(new Error('Update wird noch vorbereitet. Bitte erneut prüfen.')) }, 30000)
      function changed() { if (['installed','activated','redundant'].includes(worker!.state)) { clearTimeout(timer); worker!.removeEventListener('statechange',changed); resolve() } }
      worker.addEventListener('statechange',changed); changed()
    })
    appUpdateAvailable.value = !!registration.waiting
    appUpdateMessage.value = appUpdateAvailable.value ? 'Neue App-Version verfügbar: v' + availableVersion.value : availableVersion.value !== appVersion ? 'Neue Version wird vorbereitet. Bitte erneut prüfen.' : automatic ? '' : 'Du verwendest die aktuelle Version.'
  } catch (cause) { if (!automatic) appUpdateMessage.value = cause instanceof Error ? cause.message : 'Update-Suche fehlgeschlagen.' }
  finally { appUpdateChecking.value = false }
}
async function applyWorkspaceUpdate() {
  if (appUpdateApplying.value || appUpdateChecking.value) return
  if (tripSwitchBlocked.value || stopModeWrites > 0) { appUpdateMessage.value = 'Bitte laufende Speichervorgänge abwarten.'; return }
  const registration = await navigator.serviceWorker?.getRegistration()
  if (!registration?.waiting) { appUpdateAvailable.value = false; appUpdateMessage.value = 'Bitte erneut nach Updates suchen.'; return }
  appUpdateApplying.value = true
  offlinePreparationPaused = true
  const reload = () => { window.clearTimeout(timeout); window.location.reload() }
  const timeout = window.setTimeout(() => { navigator.serviceWorker.removeEventListener('controllerchange', reload); offlinePreparationPaused = false; appUpdateApplying.value = false; appUpdateAvailable.value = false; appUpdateMessage.value = 'Aktivierung dauert länger. Bitte erneut prüfen.' }, 20000)
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true })
  registration.waiting.postMessage({ type: 'SKIP_WAITING' })
}
const tripSwitchOnline = ref(navigator.onLine)
const tripSwitchOpen = ref(false)
const tripSwitchLoading = ref(false)
const tripSwitchError = ref('')
const tripSwitchRows = ref<{trip: Trip; snapshot: boolean; map: boolean}[]>([])
const tripSwitchBlocked = computed(() => loading.value || planningSaving.value || dayPlanSaving.value || activitySaving.value || activityCompletionUpdating.value.length > 0 || trySaving.value || addPlaceSaving.value || parkingSaving.value || connectionsBusy.value || hotelBusy.value || bookingsBusy.value || backupImporting.value || backupExporting.value || anchorSaving.value || !!stopDrag)
function hasTripSnapshot(id: string): boolean {
  try {
    const data = JSON.parse(localStorage.getItem(snapshotKey(id)) || 'null')
    return data?.trip?.id === id && Array.isArray(data.places) && Array.isArray(data.days) && Array.isArray(data.activities) && Array.isArray(data.tryItems)
  } catch { return false }
}
async function openTripSwitch() {
  if (tripSwitchOpen.value) return
  tripSwitchOpen.value = true
  tripSwitchOnline.value = navigator.onLine
  tripSwitchLoading.value = true
  tripSwitchError.value = ''
  tripSwitchRows.value = []
  try {
    if (!auth.user) return
    let rows: Trip[] = []
    if (navigator.onLine) {
      await trips.load(auth.user.id)
      rows = [...trips.trips]
    } else {
      const prefix = 'travel-planner-v3-snapshot:' + auth.user.id + ':'
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (!key?.startsWith(prefix)) continue
        const id = key.slice(prefix.length)
        if (hasTripSnapshot(id)) rows.push(JSON.parse(localStorage.getItem(key)!).trip)
      }
    }
    tripSwitchRows.value = await Promise.all(rows.sort((a,b) => a.start_date.localeCompare(b.start_date)).map(async trip => {
      let map = false
      try { map = !!(await offlinePackage(trip.id)) } catch { /* storage unavailable */ }
      return { trip, snapshot: hasTripSnapshot(trip.id), map }
    }))
  } catch { tripSwitchError.value = 'Reisen konnten nicht geladen werden.' }
  finally { tripSwitchLoading.value = false }
}
function switchWorkspaceTrip(trip: Trip) {
  if (trip.id === trips.currentTrip?.id) { tripSwitchOpen.value = false; return }
  if (tripSwitchBlocked.value) { tripSwitchError.value = 'Bitte laufende Speichervorgänge abwarten.'; return }
  if (!navigator.onLine && !hasTripSnapshot(trip.id)) { tripSwitchError.value = 'Diese Reise ist offline nicht verfügbar.'; return }
  // Restart the workspace rather than reusing map, subscriptions or trip-specific state.
  localStorage.setItem('travelPlannerLastTripId', trip.id)
  stopDayNavigationV3()
  releaseNavigationWakeLock()
  offlinePreparationPaused = true
  window.location.reload()
}
function openVersions() {
  if (tripSwitchBlocked.value) return
  offlinePreparationPaused = true
  void router.push({ name: 'versions', query: { from: 'trip' } }).then(failure => { if (failure) offlinePreparationPaused = false }).catch(() => { offlinePreparationPaused = false })
}
function manageWorkspaceTrips() {
  if (tripSwitchBlocked.value) { tripSwitchError.value = 'Bitte laufende Vorgänge abwarten.'; return }
  offlinePreparationPaused = true
  void router.push('/trips').then(failure => { if (failure) offlinePreparationPaused = false }).catch(() => { offlinePreparationPaused = false })
}

function getMarkerLibrarySync() {
  const googleWithMarker = window.google as unknown as {
    maps: { marker: { AdvancedMarkerElement: new (options: Record<string, unknown>) => AdvancedMarkerInstance } }
  }
  return googleWithMarker.maps.marker
}

async function renderMap() {
  if (!trips.currentTrip || !mapHost.value) return
  await loadGoogleMaps()
  let center = { lat: 50.1109, lng: 8.6821 }
  try { center = await geocodeDestination(trips.currentTrip.destination) } catch { /* fallback */ }
  tripCenter = center
  const googleMaps = getGoogleMaps()
  await getMarkerLibrary()
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID
  if (!mapId) throw new Error('Google-Maps-Karten-ID fehlt.')
  map = new googleMaps.Map(mapHost.value, {
    center, zoom: 12, mapId, mapTypeControl: false, streetViewControl: false, fullscreenControl: true,
  })
  infoWindow = new googleMaps.InfoWindow({ disableAutoPan: true })
  closeGooglePoiPopup?.()
  const poiWindow = new googleMaps.InfoWindow({ disableAutoPan: true })
  let poiRequest = 0
  closeGooglePoiPopup = () => { poiRequest++; poiWindow.close() }
  map.addListener('click', (event?: { placeId?: string; stop?: () => void }) => {
    const id = event?.placeId
    if (id) { event?.stop?.(); pauseMapLocationFollow() }
    closePlacePopup(); mobilePlacesOpen.value = false
    const request = poiRequest
    if (!id) return
    const tripId = trips.currentTrip?.id
    void (async () => {
      try {
        const { Place } = await getPlacesLibrary()
        const place = new Place({ id })
        await place.fetchFields({ fields: ['id','displayName','formattedAddress','location','types','primaryType'] })
        if (request !== poiRequest || trips.currentTrip?.id !== tripId || !map || !place.location) return
        const content = document.createElement('div')
        content.style.cssText = 'max-width:250px;padding:8px;color:#172923'
        const name = document.createElement('strong')
        name.textContent = place.displayName || 'Ort'
        const address = document.createElement('p')
        address.textContent = place.formattedAddress || ''
        const button = document.createElement('button')
        button.type = 'button'
        button.style.cssText = 'background:#2f625d;color:white;border:0;border-radius:8px;padding:10px;font:inherit;cursor:pointer'
        const duplicate = places.value.find(p => p.google_place_id === id || (p.name.trim().toLowerCase() === (place.displayName || '').trim().toLowerCase() && (p.address || '').trim().toLowerCase() === (place.formattedAddress || '').trim().toLowerCase()))
        button.textContent = duplicate ? 'Gespeicherten Ort öffnen' : '+ Zur Reise hinzufügen'
        button.onclick = async () => {
          if (trips.currentTrip?.id !== tripId) return
          poiWindow.close()
          if (duplicate) { openPlace(duplicate, true); return }
          if (!trips.canEditContent) return
          await openAddPlace()
          if (trips.currentTrip?.id !== tripId) return
          selectedGooglePlace = place
          addPlaceName.value = place.displayName || ''
          addPlaceAddress.value = place.formattedAddress || ''
          addPlaceCategory.value = googlePlaceCategory(place)
          addPlaceMessage.value = 'Google-Kartenort ausgewählt.'
        }
        const directButton = document.createElement('button')
        directButton.type = 'button'
        directButton.textContent = 'Route hierhin'
        directButton.style.cssText = 'background:#2f625d;color:white;border:0;border-radius:8px;padding:10px;font:inherit;cursor:pointer;display:block;margin-bottom:8px;width:100%'
        directButton.disabled = !directNavigationAvailable.value
        const destination = { lat: place.location.lat(), lng: place.location.lng() }
        directButton.onclick = () => {
          if (request !== poiRequest || trips.currentTrip?.id !== tripId) return
          if (duplicate && validCoordinates(duplicate.latitude,duplicate.longitude)) startDirectPlaceNavigation(duplicate)
          else startDirectPoiNavigation({ id, name: place.displayName || 'Ort', position: destination })
        }
        content.append(name, address, directButton)
        if (duplicate || trips.canEditContent) content.append(button)
        poiWindow.setContent(content)
        poiWindow.setPosition({ lat: place.location.lat(), lng: place.location.lng() })
        poiWindow.open({ map })
      } catch (error) {
        if (request === poiRequest) window.alert('POI-Test 3 Fehler: ' + (error instanceof Error ? error.message : String(error)))
      }
    })()
  })
  map.addListener('dragstart', handleMapDragStart)
  const MarkerClusterer = (window as MarkerClustererWindow).markerClusterer?.MarkerClusterer
  if (MarkerClusterer) {
    placeMarkerClusterer = new MarkerClusterer({
      map,
      markers: [],
      renderer: { render: createClusterMarker },
      onClusterClick: null,
    })
  }
  const bounds = new googleMaps.LatLngBounds()
  let markerCount = 0
  for (const place of places.value) {
    const position = placeMarkerPosition(place)
    if (!position) continue
    bounds.extend(position)
    markerCount++
  }
  if (nearbyMapActive.value) fitAllPlaces()
  else if (markerCount) map.fitBounds(bounds, 56)
  refreshMarkerAppearances()
  if (userLocation.value) {
    void updateNavigationPositionMarker(userLocation.value)
    if (normalMapFollowing.value && gpsFixFresh(gpsLastFixAt.value, Date.now())) followMapGps(userLocation.value, true)
  }
}

function fitMapToSelectedDay() {
  if (directNavigationActive.value) return
  if (normalMapFollowing.value && userLocation.value && gpsFixFresh(gpsLastFixAt.value, Date.now())) { followMapGps(userLocation.value, true); return }
  if (nearbyMapActive.value) { fitAllPlaces(); return }
  if (offlineVisible.value && offlineMapInstance) { fitAllPlaces(); return }
  if (!map) return
  const googleMaps = getGoogleMaps()
  const bounds = new googleMaps.LatLngBounds()
  let count = 0
  let singlePosition: { lat: number; lng: number } | null = null
  const include = (lat: number | null, lng: number | null) => {
    if (lat == null || lng == null) return
    const latitude = Number(lat)
    const longitude = Number(lng)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
    singlePosition = { lat: latitude, lng: longitude }
    bounds.extend(singlePosition)
    count++
  }
  for (const place of mapVisiblePlaces.value) include(place.latitude, place.longitude)
  if (activeTab.value !== 'places' && selectedDayRecord.value) {
    for (const activity of activities.value) {
      if (activity.trip_day_id === selectedDayRecord.value.id) include(activity.latitude, activity.longitude)
    }
  }
  if (count > 1) map.fitBounds(bounds, 72)
  else if (count === 1) {
    if (singlePosition) map.panTo(singlePosition)
    map.setZoom(15)
  } else if (tripCenter) {
    map.panTo(tripCenter)
    map.setZoom(12)
  }
}

watch(mapVisiblePlaces, () => { syncMarkerVisibility(); syncOfflinePinVisibility() }, { flush: 'post' })
watch(nearbyMapActive, () => { void refreshActivityMarkers(); syncOfflinePinVisibility() }, { flush: 'post' })
// GPS changes nearby results without refitting their overview.
watch(nearbyRadius, () => { if (nearbyMapActive.value) fitAllPlaces() }, { flush: 'post' })
watch(navigationState, state => { if (state !== 'idle' && nearbyOverview.value) nearbyMode.value = 'preview' })
watch(() => trips.currentTrip?.id, () => { nearbyMode.value = 'preview' })
watch(() => places.value, () => { refreshMarkerAppearances() }, { flush: 'post' })
watch([activeTab, selectedDay, () => places.value.map(p => p.visited)], () => syncOfflinePinVisibility(), { flush: 'post' })
watch(activeTab, async () => {
  refreshMarkerAppearances()
  await refreshActivityMarkers()
  fitMapToSelectedDay()
})
watch(selectedDay, async () => {
  if (activeTab.value === 'plan' || (activeTab.value === 'today' && todayPreview.value)) pauseMapLocationFollow()
  cancelPendingPlaceFocus()
  closePlacePopup()
  activeActivity.value = null
  activityPosition.value = null
  refreshMarkerAppearances()
  await refreshActivityMarkers()
  fitMapToSelectedDay()
})



onMounted(async () => {
  if (navigator.onLine && 'serviceWorker' in navigator) void checkWorkspaceUpdate(true)
  window.addEventListener('online', handleOfflineConnectivity)
  window.addEventListener('offline', handleOfflineConnectivity)
  document.addEventListener('visibilitychange', handleRealtimeResume)
  document.addEventListener('visibilitychange', refreshTodayClock)
  document.addEventListener('visibilitychange', syncNavigationWakeLock)
  document.addEventListener('visibilitychange', syncForegroundLocation)
  window.addEventListener('pagehide', suspendForegroundLocation)
  window.addEventListener('pageshow', syncForegroundLocation)
  window.addEventListener('pageshow', refreshTodayClock)
  window.addEventListener('pagehide', releaseNavigationWakeLock)
  window.addEventListener('pagehide', persistNavigationSession)
  window.addEventListener('pageshow', syncNavigationWakeLock)
  window.addEventListener('focus', handleRealtimeResume)
  window.addEventListener('focus', refreshTodayClock)
  openingClockTimer = setInterval(() => { openingClockTick.value++; refreshMarkerAppearances() }, 60_000)
  try {
    if (!navigator.onLine) {
      if (!restoreTripSnapshot()) throw new Error('Keine lokal gespeicherten Reisedaten für diesen Benutzer verfügbar. Bitte die Reise zuerst online öffnen.')
      loadSavedNavigation()
      enableForegroundLocation()
      offlineReady.value = !!(await offlinePackage(trips.currentTrip!.id))
      await nextTick()
      if (offlineReady.value) await showOfflineMap()
      void refreshDestinationCrest()
      void loadTripWeather()
      return
    }
    await restoreTrip()
    if (!trips.currentTrip) { await router.replace('/trips'); return }
    ;[places.value, tripDays.value] = await Promise.all([listTripPlaces(trips.currentTrip.id), listTripDays(trips.currentTrip.id)])
    await syncStopTravelModes()
    await loadActivities()
    await loadTryItems()
    try {
      const previous = JSON.parse(localStorage.getItem(snapshotKey(trips.currentTrip.id)) || 'null')
      if (previous?.trip?.id === trips.currentTrip.id && Array.isArray(previous.connections)) connections.value = previous.connections.filter((row: unknown) => validConnection(row,trips.currentTrip!.id))
    } catch { /* optional cached connections */ }
    await loadConnections()
    loadSavedNavigation()
    enableForegroundLocation()
    saveTripSnapshot()
    await nextTick()
    await renderMap()
    void refreshDestinationCrest()
    handleOfflineConnectivity()
    // Prepare a package once per device/trip; manual refresh remains in Werkzeuge.
    if (navigator.onLine && !offlinePreparationPaused && !offlineCacheDisabled.value) {
      const currentTripId = trips.currentTrip?.id
      if (currentTripId) {
        try {
          offlineReady.value = !!(await offlinePackage(currentTripId))
          if (!offlineReady.value) void updateOfflineData()
          else void prepareOfflineDayRoutes(true).then(() => {
            const counts = offlineRouteModeCounts.value
            if (offlineReady.value) showOfflineToast('Offline-Daten verfügbar · Karte · Fuß ' + counts.walking + ', Kombi ' + counts.auto + ', ÖPNV ' + counts.transit + ' Routen gespeichert')
          })
        } catch { /* Offline storage may be unavailable on this device */ }
      }
    }
    void loadTripWeather()
    await refreshActivityMarkers()
    subscribeTripRealtime()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Orte konnten nicht geladen werden.'
  } finally { loading.value = false }
})
onUnmounted(() => {
  offlinePreparationPaused = true
  crestRequestId++
  if (crestObjectUrl) URL.revokeObjectURL(crestObjectUrl)
  window.removeEventListener('online', handleOfflineConnectivity)
  window.removeEventListener('offline', handleOfflineConnectivity)
  realtimeDisposed = true
  document.removeEventListener('visibilitychange', handleRealtimeResume)
  document.removeEventListener('visibilitychange', refreshTodayClock)
  document.removeEventListener('visibilitychange', syncNavigationWakeLock)
  document.removeEventListener('visibilitychange', syncForegroundLocation)
  window.removeEventListener('pagehide', suspendForegroundLocation)
  window.removeEventListener('pageshow', syncForegroundLocation)
  window.removeEventListener('pageshow', refreshTodayClock)
  window.removeEventListener('pagehide', releaseNavigationWakeLock)
  window.removeEventListener('pagehide', persistNavigationSession)
  window.removeEventListener('pageshow', syncNavigationWakeLock)
  void navigationWakeLock.dispose()
  window.removeEventListener('focus', handleRealtimeResume)
  window.removeEventListener('focus', refreshTodayClock)
  hideOfflineMap()
  if (offlineToastTimer) clearTimeout(offlineToastTimer)
  if (offlineRefreshTimer) clearTimeout(offlineRefreshTimer)
  plannedRouteCache.clear()
  if (routeRefreshTimer) clearTimeout(routeRefreshTimer)
  locationTrackingEnabled = false
  suspendForegroundLocation()
  clearNavigationPositionMarker()
  hideWalkingRoute()
  if (openingClockTimer) clearInterval(openingClockTimer)
  if (realtimeRefreshTimer) clearTimeout(realtimeRefreshTimer)
  if (realtimeChannel) void supabase.removeChannel(realtimeChannel)
  placeMarkerClusterer?.clearMarkers()
  for (const marker of markers.values()) marker.map = null
  markers.clear(); markerElements.clear(); markerPositions.clear()
  cancelPendingPlaceFocus()
  closeGooglePoiPopup?.()
  closeGooglePoiPopup = null
  infoWindow?.close()
  map = null
  for (const marker of activityMarkers.values()) marker.map = null
})
</script>

<template>
  <main class="trip-workspace">
    <div
      v-if="offlineToast"
      role="status"
      aria-live="polite"
      style="position:fixed;top:calc(env(safe-area-inset-top, 0px) + 14px);left:50%;transform:translateX(-50%);z-index:9999;max-width:calc(100vw - 32px);width:max-content;padding:12px 18px;border-radius:12px;background:#163d35;color:#fff;box-shadow:0 6px 22px #0003;text-align:center;font-size:14px;font-weight:600;pointer-events:none"
    >
      {{ offlineToast }}
    </div>
    <header
      class="trip-header"
      :class="{ 'trip-header--mobile-hidden': mobilePlacesOpen }"
    >
      <div>
        <p class="auth-card__eyebrow">
          Travel Planner · Orte & Karte
        </p><h1>{{ trips.currentTrip?.name }}</h1><p>{{ trips.currentTrip?.destination }} · {{ places.length }} Orte</p>
      </div>
      <button
        type="button"
        class="trip-header__trips-button"
        @click="openTripSwitch"
      >
        ↔ Reise wechseln
      </button>
    </header>
    <p
      v-if="error"
      class="trip-error"
    >
      {{ error }}
    </p>
    <section
      v-if="savedNavigation && navigationState === 'idle'"
      class="today-navigation-v3 saved-navigation-banner"
      aria-label="Gespeicherte Navigation"
    >
      <strong>🧭 Gespeicherte Navigation</strong>
      <p>{{ savedNavigationTargetName }} · {{ savedNavigation.day.split('-').reverse().join('.') }} · zuvor {{ savedNavigation.state === 'active' ? 'aktiv' : 'pausiert' }}</p>
      <p class="muted">
        Route und Live-Daten werden erst beim Fortsetzen neu ermittelt.
      </p>
      <div class="today-navigation-v3__actions">
        <button
          type="button"
          :disabled="restoringNavigation"
          @click="restoreSavedNavigation(true)"
        >
          ▶ Navigation fortsetzen
        </button>
        <button
          type="button"
          :disabled="restoringNavigation"
          @click="restoreSavedNavigation(false)"
        >
          Pausiert öffnen
        </button>
        <button
          type="button"
          :disabled="restoringNavigation"
          @click="discardSavedNavigation"
        >
          Verwerfen
        </button>
      </div>
    </section>
    <p
      v-if="navigationStorageWarning"
      class="muted"
      role="status"
    >
      {{ navigationStorageWarning }}
    </p>
    <nav
      class="workspace-tabs"
      aria-label="Reisebereiche"
    >
      <button
        v-for="tab in ([{ id: 'today', name: 'Heute', icon: '➤' }, { id: 'plan', name: 'Plan', icon: '▦' }, { id: 'places', name: 'Orte', icon: '⌖' }, { id: 'tools', name: 'Mehr', icon: '☰' }] as const)"
        :key="tab.id"
        type="button"
        :class="{ 'workspace-tabs__active': activeTab === tab.id }"
        :aria-current="activeTab === tab.id ? 'page' : undefined"
        @click="openWorkspaceTab(tab.id)"
      >
        <span aria-hidden="true">{{ tab.icon }}</span>{{ tab.name }}
      </button>
    </nav>
    <section
      class="trip-map-layout"
      :class="{ 'trip-map-layout--places-open': mobilePlacesOpen }"
    >
      <aside
        ref="workspacePanel"
        class="places-panel"
        :class="{ 'places-panel--open': mobilePlacesOpen }"
      >
        <div
          class="mobile-sheet-handle"
          aria-hidden="true"
        />
        <div class="mobile-panel-head">
          <strong>{{ activeTab === 'plan' ? 'Tagesplanung' : activeTab === 'places' ? 'Alle Orte' : activeTab === 'today' ? (nearbyOverview ? 'In meiner Nähe' : 'Heute') : moreTitles[moreSection] }}</strong>
          <button
            type="button"
            class="mobile-close"
            @click="mobilePlacesOpen = false"
          >
            ✕
          </button>
        </div>
        <template v-if="activeTab === 'places'">
          <div class="places-panel__heading">
            <h2>Orte <span class="count-badge">{{ visiblePlaces.length }} / {{ places.length }}</span></h2>
          </div>
          <input
            v-model="searchQuery"
            class="place-search"
            type="search"
            placeholder="Orte durchsuchen …"
          >
          <div class="places-panel__toolbar">
            <button
              type="button"
              v-if="trips.canEditContent"
              class="place-add-button"
              @click="openAddPlace"
            >
              ＋ Ort hinzufügen
            </button>
            <button
              type="button"
              class="place-sort-button"
              :class="{ 'place-sort-button--active': sortByDistance }"
              @click="sortByDistance = !sortByDistance"
            >
              {{ sortByDistance ? 'A–Z Alphabetisch sortieren' : '📍 Nach Entfernung sortieren' }}
            </button>
            <select
              v-model="selectedCategory"
              aria-label="Kategorie filtern"
            >
              <option value="all">
                Alle Kategorien
              </option>
              <option
                v-for="category in categories"
                :key="category"
                :value="category"
              >
                {{ label(category) }}
              </option>
            </select>
            <label><input
              v-model="unvisitedOnly"
              type="checkbox"
            > Nur unbesuchte Orte</label>
            <label><input
              v-model="localOnly"
              type="checkbox"
            > Nur lokale Tipps</label>
          </div>

          <p v-if="loading">
            Orte werden geladen …
          </p>
          <p
            v-else-if="!visiblePlaces.length"
            class="muted"
          >
            Keine Orte gefunden.
          </p>
          <button
            v-for="place in visiblePlaces"
            :key="place.id"
            class="place-row"
            type="button"
            @click="openPlace(place, true); mobilePlacesOpen = false"
          >
            <span class="place-row__content"><span class="place-row__title"><strong>{{ place.name }}</strong><span
              v-if="place.visited"
              class="badge"
            >Besucht</span></span><small class="place-row__meta">{{ label(place.category || 'other') }} · {{ place.planned_day || 'Noch offen' }}</small></span>
          </button>
        </template>
          <NearbyPlacesPanel
            v-if="nearbyOverview"
            :items="nearbySuggestions"
            :radius="nearbyRadius"
            :full="true"
            :location-available="!!userLocation"
            :location-loading="locationLoading"
            :location-status="locationStatus"
            :map-allowed="navigationState === 'idle'"
            :map-active="nearbyMapActive"
            @radius="nearbyRadius = $event"
            @refresh="requestUserLocation()"
            @open="openNearbySuggestion"
            @all="openNearbyList"
            @map="showNearbyMap"
            @back="closeNearbyOverview()"
          />
        <template v-if="activeTab === 'plan' || (activeTab === 'today' && !nearbyOverview)">
          <p v-if="activityCompletionError" class="activity-completion-error" role="alert">{{ activityCompletionError }}</p>
          <p v-else-if="trips.canEditContent && dayStops.some(stop => stop.activity && activityCompletionUnavailable(stop.activity))" class="muted activity-completion-note">{{ dayStops.some(stop => stop.activity && typeof stop.activity.completed !== 'boolean') ? 'Aktivitäten abschließen: Datenbankerweiterung erforderlich.' : 'Aktivitäten abschließen: Internetverbindung erforderlich.' }}</p>
          <details v-if="activeTab === 'plan'" class="trip-overview" aria-label="Reiseübersicht">
            <summary><strong>Reiseübersicht</strong> · {{ tripOverview.planned + tripOverview.activities }} Programmpunkte · {{ tripOverview.percent }} % besucht</summary>
            <div class="trip-overview__counts">
              <span>{{ tripOverview.planned }} geplant</span><span>{{ tripOverview.activities }} Aktivitäten</span><span>{{ tripOverview.unplanned }} offen</span><span>{{ tripOverview.visited }} {{ tripOverview.activities ? 'erledigt' : 'besucht' }}</span>
            </div>
            <progress :value="tripOverview.percent" max="100" aria-label="Reisefortschritt" />
            <small class="muted">Machbarkeit anhand bekannter Zeiten und berechneter bzw. gespeicherter Wege. Fehlende Daten bleiben offen.</small>
            <button v-for="day in tripOverview.days" :key="day.date" type="button" class="trip-overview__day"
              :aria-pressed="selectedDay === day.date" @click="selectOverviewDay(day.date)">
              <span><strong>{{ new Date(day.date+'T12:00:00').toLocaleDateString('de-DE',{ weekday:'short',day:'2-digit',month:'2-digit' }) }}</strong><small>{{ day.places }} Orte · {{ day.activities }} Aktivitäten · {{ day.visited }}/{{ day.places + day.activities }} {{ day.activities ? 'erledigt' : 'besucht' }}</small></span>
              <span>{{ day.weather }}<small>{{ day.status === 'conflict' ? '🔴 Konflikt' : day.status === 'tight' ? '🟡 Knapp' : day.status === 'ok' ? '🟢 Machbar' : '⚪ Offen' }}</small></span>
            </button>
          </details>
          <section
            v-if="selectedDayRecord"
            class="day-weather"
            aria-label="Wettervorhersage für den Reisetag"
          >
            <div v-if="activeTab === 'today' && currentWeather" class="weather-current" aria-label="Wetter am Reiseziel">
              <strong>{{ trips.currentTrip?.destination }} · {{ weatherFromCache ? 'zuletzt gespeichert' : 'aktuell' }}</strong>
              <p>{{ currentWeather.icon }} {{ currentWeather.temperature_2m }} °C · gefühlt {{ currentWeather.apparent_temperature ?? '–' }} °C · Wind {{ currentWeather.wind_speed_10m ?? '–' }} km/h</p>
              <small v-if="currentWeather.time" class="muted">Messzeit am Reiseziel: {{ currentWeather.time.replace('T', ' ') }}</small>
            </div>
            <strong>Wetter am Reisetag</strong>
            <p v-if="weatherFromCache && weatherSavedAt" class="muted" role="status">
              Gespeicherte Vorhersage · Stand {{ new Date(weatherSavedAt).toLocaleString('de-DE') }} · keine Live-Wetterdaten
            </p>
            <p
              v-if="weatherLoading"
              class="muted"
            >
              Wetter wird geladen …
            </p>
            <p
              v-else-if="selectedDayWeather"
              class="day-weather__details"
            >
              <span aria-hidden="true">{{ selectedDayWeather.icon }}</span> {{ selectedDayWeather.min ?? '–' }}–{{ selectedDayWeather.max ?? '–' }} °C · Regenwahrscheinlichkeit bis {{ selectedDayWeather.rain ?? '–' }} %
            </p>
            <p
              v-else
              class="muted"
            >
              {{ weatherError || 'Für diesen Reisetag liegt noch keine Vorhersage vor (maximal 16 Tage im Voraus).' }}
            </p>
            <div v-if="dayWeatherPeriods.length" class="weather-periods" aria-label="Wetter im Tagesverlauf">
              <div v-for="period in dayWeatherPeriods" :key="period.time"><strong>{{ period.label }} · {{ period.time }}</strong><span>{{ period.icon }} {{ period.temp }} °C</span><small>Regen {{ period.rain ?? '–' }} % · gefühlt {{ period.feels ?? '–' }} °C</small></div>
            </div>
          </section>

          <section
            v-if="activeTab === 'today' && todayFreeTime"
            class="today-nearby"
            aria-label="Freie Zeit sinnvoll nutzen"
          >
            <div class="today-nearby__heading">
              <strong>⏱ Freie Zeit sinnvoll nutzen</strong><span>Nächster fester Stopp: {{ todayFreeTime.next.name }} · {{ transitClock(new Date(todayFreeTime.next.start)) }} Uhr</span>
            </div>
            <p
              v-if="todayFreeTime.kind === 'route-needed'"
              class="muted"
            >
              Eine verlässliche Gehzeit ist nicht abschätzbar. Aktuelle Route zum nächsten Termin prüfen; keine Zwischenstopp-Empfehlung.
            </p>
            <p
              v-else-if="todayFreeTime.kind === 'leave'"
              class="muted"
            >
              {{ todayFreeTime.freeMinutes <= 0 ? 'Jetzt aufbrechen und tatsächliche Route prüfen.' : 'Spätestens um ' + todayFreeTime.leaveBy + ' Uhr aufbrechen.' }} Kein ausreichender Puffer für einen zusätzlichen Besuch.
            </p>
            <template v-else>
              <p class="muted">
                Bis zu {{ todayFreeTime.freeMinutes }} Min. freie Zeit bei direktem Fußweg. Spätester geschätzter Aufbruch: {{ todayFreeTime.leaveBy }} Uhr.
              </p>
              <button
                v-for="item in todayFreeTime.options"
                :key="item.id"
                type="button"
                class="today-nearby__item"
                @click="openFreeTimePlace(item.id)"
              >
                <span><strong>{{ item.name }}</strong><small>Hinweg ca. {{ item.toMinutes }} Min. · weiter zum Termin ca. {{ item.onwardMinutes }} Min.</small></span><span>Bis zu {{ item.stayMinutes }} Min.<small>Aufbruch {{ item.leaveBy }} Uhr</small></span>
              </button>
              <p
                v-if="!todayFreeTime.options.length"
                class="muted"
              >
                Kein geeigneter gespeicherter Zwischenstopp mit bestätigten regulären Öffnungszeiten gefunden.
              </p>
            </template>
            <small class="muted">Grobe Gehzeit aus Luftlinie mit Umwegfaktor, mindestens {{ todayFreeTime.safetyMinutes }} Min. Reserve. Öffnungszeiten und tatsächliche Route vor dem Besuch prüfen.</small>
          </section>

          <NearbyPlacesPanel
            v-if="activeTab === 'today'"
            :items="nearbySuggestions"
            :radius="nearbyRadius"
            :full="false"
            :location-available="!!userLocation"
            :location-loading="locationLoading"
            :location-status="locationStatus"
            :map-allowed="navigationState === 'idle'"
            :map-active="nearbyMapActive"
            @radius="nearbyRadius = $event"
            @refresh="requestUserLocation()"
            @open="openNearbySuggestion"
            @all="openNearbyList"
            @map="showNearbyMap"
            @back="closeNearbyOverview()"
          />

          <div
            v-if="activeTab === 'plan'"
            class="places-panel__toolbar"
          >
            <select
              v-model="selectedDay"
              aria-label="Orte nach Reisetag filtern"
            >
              <option value="unplanned">
                Noch offen
              </option>
              <option
                v-for="day in tripDays"
                :key="day.id"
                :value="day.day_date"
              >
                {{ new Date(day.day_date + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }) }}
              </option>
            </select>
          </div>
          <div
            v-if="activeTab === 'today' && todayIsTripDay"
            class="today-day-navigation"
            aria-label="Reisetag wechseln"
          >
            <button
              type="button"
              aria-label="Vorheriger Reisetag"
              title="Vorheriger Reisetag"
              :disabled="todayDayIndex <= 0"
              @click="moveTodayDay(-1)"
            >
              ‹
            </button><div><strong>Tag {{ todayDayIndex + 1 }} von {{ orderedTripDays.length }}</strong><span>{{ new Date(selectedDay + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }) }}</span></div><button
              type="button"
              aria-label="Nächster Reisetag"
              title="Nächster Reisetag"
              :disabled="todayDayIndex < 0 || todayDayIndex >= orderedTripDays.length - 1"
              @click="moveTodayDay(1)"
            >
              ›
            </button>
          </div>
          <section v-if="dayConnections.length" class="today-nearby" aria-label="Verbindungen des Reisetags">
            <strong>✈ An- und Abreise</strong>
            <div v-for="row in dayConnections" :key="row.id" class="more-hotel-row">
              <strong>{{ connectionDirections[row.direction] }} · {{ connectionModes[row.mode] }} {{ row.connection_number }}</strong>
              <span>{{ row.origin }} → {{ row.destination }}</span>
              <small v-if="row.departure_date === selectedDay">{{ connectionLabels[row.mode].departure }}: {{ row.departure_time.slice(0,5) }} · {{ offsetLabel(row.departure_offset) }}</small>
              <small v-if="row.arrival_date === selectedDay">Ankunft: {{ row.arrival_time.slice(0,5) }} · {{ offsetLabel(row.arrival_offset) }}</small>
              <small v-if="row.departure_date !== row.arrival_date">{{ connectionDate(row.departure_date) }} – {{ connectionDate(row.arrival_date) }}</small>
              <DepartureForecast v-if="row.departure_date === selectedDay || (row.direction === 'arrival' && row.arrival_date === selectedDay)" :key="row.id + ':' + selectedDay" :connection="row" :connections="connections" :places="places" :stops="dayStops" :current-location="userLocation" :location-loading="locationLoading" :location-status="locationStatus" @locate="requestUserLocation()" :online="offlineNetworkOnline && !offlineVisible" :zone="transitTimeZone()" :clock-tick="openingClockTick" />
            </div>
            <button type="button" class="place-sort-button" @click="openConnectionOverview">Verbindungen öffnen</button>
          </section>
          <section v-if="activeTab === 'today' && todayIsTripDay && (todayParking.length || (trips.canEditContent && !todayPreview))" class="today-nearby" aria-label="Parkplatz">
            <strong>🅿 Parkplatz</strong>
            <button
              v-if="trips.canEditContent && !todayPreview"
              type="button"
              class="place-add-button"
              :disabled="parkingSaving || addPlaceSaving || !offlineNetworkOnline || offlineVisible || navigationState !== 'idle'"
              @click="saveParkingAtLocation"
            >
              {{ parkingSaving ? 'Standort wird gespeichert …' : 'Parkplatz am aktuellen Standort speichern' }}
            </button>
            <small v-if="!offlineNetworkOnline && trips.canEditContent" class="muted">Zum Speichern eines neuen Parkplatzes ist eine Internetverbindung erforderlich.</small>
            <p v-if="parkingMessage" class="muted" role="status">{{ parkingMessage }}</p>
            <div v-for="parking in todayParking" :key="parking.id" class="today-nearby">
              <button type="button" class="today-nearby__item" @click="openPlace(parking, true); mobilePlacesOpen = false">
                <span><strong>{{ parking.name }}</strong><small>{{ parking.address }}</small></span><span aria-hidden="true">›</span>
              </button>
              <strong>{{ parkingStatus(parking.id) }}</strong>
              <template v-if="parkingSessions[parking.id]">
                <small>Parkbeginn: {{ new Date(parkingSessions[parking.id].startedAt).toLocaleString('de-DE') }}</small>
                <small v-if="parkingDeadline(parking.id)">Parkende: {{ parkingDeadline(parking.id) }}</small>
                <small v-if="parkingSessions[parking.id].cost !== null">Gebühren: {{ parkingSessions[parking.id].cost?.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }} {{ parkingSessions[parking.id].currency }}</small>
              </template>
              <button type="button" :disabled="!directNavigationAvailable || !validCoordinates(parking.latitude,parking.longitude)" @click="startParkingNavigation(parking)">Zum Parkplatz</button>
              <button
                v-if="trips.canEditContent"
                type="button"
                :disabled="parkingSaving || !offlineNetworkOnline || offlineVisible || navigationState !== 'idle'"
                @click="removeParking(parking)"
              >
                Parkplatz löschen
              </button>
              <template v-if="trips.canEditContent && !todayPreview">
                <template v-if="parkingSessions[parking.id] && parkingSessions[parking.id].endedAt === null">
                  <button type="button" @click="editParking(parking.id)">Parkdaten bearbeiten</button>
                  <button type="button" @click="endParking(parking.id)">Parkvorgang beenden</button>
                  <div v-if="parkingEditId === parking.id" class="today-nearby">
                    <label>Maximale Parkdauer (Min.) <input v-model="parkingLimitInput" inputmode="numeric" placeholder="Optional"></label>
                    <label>Parkgebühren <input v-model="parkingCostInput" inputmode="decimal" placeholder="Optional"></label>
                    <label>Währung <input v-model="parkingCurrencyInput" type="text" maxlength="3"></label>
                    <label>Erinnerung vor Ablauf (Min.) <input v-model="parkingRemindInput" inputmode="numeric" placeholder="Optional"></label>
                    <button type="button" @click="saveParkingDetails(parking.id)">Parkdaten speichern</button>
                    <button type="button" @click="parkingEditId = null">Abbrechen</button>
                  </div>
                </template>
                <button v-else-if="!parkingSessions[parking.id]" type="button" @click="beginParking(parking.id)">Parkvorgang starten</button>
              </template>
            </div>
            <small class="muted">Parkzeiten und Gebühren werden auf diesem Gerät gespeichert. Erinnerungen erscheinen nur in der geöffneten App. Eine neue Rückroute benötigt ggf. Internet.</small>
          </section>
          <section v-if="activeTab === 'today' && todayHotels.length" class="today-nearby" aria-label="Unterkünfte des Reisetags">
            <strong>🏨 Unterkunft</strong>
            <div v-for="hotel in todayHotels" :key="hotel.id" class="today-hotel-row">
              <button type="button" class="today-nearby__item" @click="openPlace(hotel, true); mobilePlacesOpen = false">
                <span><strong>{{ hotel.name }}</strong><small>{{ stayDayTimes(hotel, selectedDay) }}<template v-if="hotel.address"> · {{ hotel.address }}</template></small></span><span aria-hidden="true">›</span>
              </button>
              <button type="button" :disabled="!directNavigationAvailable || !validCoordinates(hotel.latitude,hotel.longitude)" @click="startHotelNavigation(hotel)">Zum Hotel</button>
            </div>
            <small v-if="!offlineNetworkOnline" class="muted">Eine neue Route vom aktuellen Standort benötigt eine Online-Verbindung, sofern keine passende Offline-Route vorliegt.</small>
          </section>
          <div
            v-if="activeTab === 'today' && todayIsTripDay"
            class="today-route-controls"
          >
            <button
              type="button"
              class="place-add-button"
              :aria-pressed="routeVisible"
              :disabled="directNavigationActive || routeBusy || (!routeVisible && !remainingDayStops.length)"
              @click="toggleWalkingRoute"
            >
              {{ directNavigationActive ? 'Tagesroute ausgeblendet · Einzelroute' : routeBusy ? 'Route wird berechnet …' : routeVisible ? 'Tagesroute ausblenden' : 'Tagesroute anzeigen' }}
            </button>
            <small class="muted">Verkehrsmittel: {{ routeMode === 'auto' ? '✨ Kombi' : routeMode === 'walking' ? '🚶 Fuß' : '🚇 ÖPNV' }} · Auswahl aus Plan</small>
            <p
              v-if="routeVisible && offlineVisible && offlineRouteNotice"
              class="muted"
              role="status"
            >
              {{ offlineRouteNotice }}
            </p>
            <p
              v-if="routeVisible && routeSummary && !offlineVisible"
              class="muted"
            >
              {{ routeSummary }}
            </p>
            <p
              v-if="routeVisible && routeError"
              class="trip-error"
              role="alert"
            >
              {{ routeError }}
            </p>
          </div>
          <section
            v-if="activeTab === 'today' && todayIsTripDay && (navigationState === 'active' || navigationState === 'paused')"
            class="today-navigation-v3"
            aria-label="Tagesnavigation"
          >
            <strong>🧭 {{ navigationIsDirect ? 'Direktnavigation' : 'Tagesnavigation' }}</strong>
            <p><strong>{{ navigationState === 'paused' ? 'Navigation pausiert · ' : '' }}{{ gpsStatus }}</strong><span v-if="navigationScreenAwake"> · Bildschirm bleibt aktiv</span></p>
            <p v-if="navigationTarget">
              Nächstes Ziel: <strong>{{ navigationTarget.name }}</strong> ({{ navigationTargetIndex + 1 }} von {{ navigationStops.length }})
            </p><p v-if="navigationDistance !== null && navigationDuration !== null">
              🧭 {{ navigationManeuverDistance === null ? '' : legDistance(navigationManeuverDistance) + ' bis zum Manöver · ' }}{{ legDistance(navigationRemainingDistance ?? navigationDistance) }} verbleibend · {{ legDuration(navigationRemainingDuration ?? navigationDuration) }} · Ankunft ca. {{ new Date(Date.now() + (navigationRemainingDuration ?? navigationDuration)).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) }} Uhr
            </p><p
              v-if="navigationRouting"
              class="muted"
            >
              Route zum nächsten Ziel wird berechnet …
            </p><div
              v-if="navigationArrived"
              class="today-navigation-v3__arrival"
              role="status"
            >
              <strong>📍 Ziel erreicht!</strong><p>{{ navigationTarget?.name }} ist erreicht.</p><button
                type="button"
                @click="confirmNavigationArrivalV3"
              >
                {{ navigationTargetIndex >= navigationStops.length - 1 ? 'Navigation abschließen' : 'Weiter zum nächsten Stopp →' }}
              </button>
            </div>
            <div class="today-navigation-v3__actions">
              <button
                v-if="navigationState === 'active'"
                type="button"
                @click="pauseDayNavigationV3"
              >
                ⏸ Pausieren
              </button>
              <button
                v-if="navigationState === 'paused'"
                type="button"
                @click="resumeDayNavigationV3"
              >
                ▶ Fortsetzen
              </button>
              <button
                type="button"
                :disabled="navigationTargetIndex >= navigationStops.length - 1"
                @click="nextNavigationStopV3"
              >
                Nächster Stopp →
              </button>
              <button
                type="button"
                @click="stopDayNavigationV3"
              >
                ■ Beenden
              </button>
            </div>
            <p
              v-if="navigationMessage"
              class="trip-error"
              role="status"
            >
              {{ navigationMessage }}
            </p>
          </section>
          <section
            v-if="activeTab === 'today' && todayIsTripDay"
            class="today-companion"
            aria-label="Tagesbegleiter"
          >
            <div class="today-what-now-card">
              <div class="today-companion__head">
                <div><strong>Was jetzt?</strong><small>{{ todayPreview ? 'Vorschau auf den Reisetag' : 'Situative Empfehlung aus deinem Tagesplan' }}</small></div><span v-if="todayNextStop?.start_time">🕒 {{ todayNextStop.start_time.slice(0, 5) }}<template v-if="todayNextStop.end_time">–{{ todayNextStop.end_time.slice(0, 5) }}</template></span>
              </div>
              <template v-if="todayNextStop">
                <div
                  class="today-what-now-status"
                  :class="'today-what-now-status--' + todayRecommendation.tone"
                >
                  {{ todayRecommendation.status }}
                </div>
                <button
                  type="button"
                  class="today-companion__next"
                  @click="focusTodayStop(todayNextStop)"
                >
                  <span class="today-companion__next-icon">{{ todayNextStop.activity ? '🎟️' : '📍' }}</span>
                  <span class="today-companion__next-info"><strong>{{ todayNextStop.name }}</strong><small>{{ todayNextStop.place ? label(todayNextStop.place.category || 'other') : 'Aktivität' }}<template v-if="todayStopDistance(todayNextStop)"> · 📍 {{ todayStopDistance(todayNextStop) }} entfernt</template></small><small v-if="stopWeather(todayNextStop)">{{ stopWeather(todayNextStop)?.icon }} {{ stopWeather(todayNextStop)?.temp }} °C · Regen {{ stopWeather(todayNextStop)?.rain ?? '–' }} %</small></span><span aria-hidden="true">›</span>
                </button>
                <div
                  v-if="todayNextStop.place"
                  class="today-what-now-status"
                >
                  {{ todayOpeningLabel }}
                </div><div
                  v-if="todayTravelHint"
                  class="muted"
                >
                  {{ todayTravelHint }}
                </div><div
                  v-if="todayAdvice"
                  class="today-day-check__item"
                >
                  {{ todayAdvice }}
                </div><div class="today-companion__actions">
                  <button
                    v-if="navigationState === 'idle'"
                    type="button"
                    class="today-companion__navigate"
                    @click="startDayNavigationV3(todayNextStop.id)"
                  >
                    🧭 Navigation starten
                  </button><button
                    type="button"
                    @click="focusTodayStop(todayNextStop)"
                  >
                    🗺️ Auf Karte
                  </button>
                </div>
                <button
                  v-if="todayNextStop.place"
                  type="button"
                  class="today-companion__complete"
                  :disabled="!trips.canEditContent || visitedUpdating.includes(todayNextStop.place.id)"
                  @click="toggleTodayVisited(todayNextStop.place)"
                >
                  ✓ Als besucht markieren
                </button>
                <button v-else-if="todayNextStop.activity" type="button" class="today-companion__complete"
                  :disabled="!canToggleActivityCompletion(todayNextStop.activity)"
                  :title="activityCompletionUnavailable(todayNextStop.activity)"
                  @click="toggleActivityCompleted(todayNextStop.activity)">
                  ✓ Als abgeschlossen markieren
                </button>
                <small
                  v-if="!userLocation"
                  class="today-companion__location-hint"
                >📍 Standort aktivieren, um die Entfernung zum nächsten Ziel zu sehen.</small>
              </template>
              <p
                v-else
                class="muted"
              >
                ✓ Für heute sind keine offenen Programmpunkte mehr vorhanden.
              </p>
            </div>
            <div
              class="today-day-check"
              :class="'today-day-check--' + todayFeasibility.status"
              role="status"
            >
              <strong>⏱ Tagesplanung · {{ todayFeasibility.headline }}</strong><span>{{ todayFeasibility.detail }}</span><span v-if="todayFeasibility.minimumBuffer !== null">Kleinster Zeitpuffer: {{ todayFeasibility.minimumBuffer }} Min.</span><div
                v-if="todayConflictDetails.length"
                class="today-day-check__details"
              >
                <div
                  v-for="item in todayConflictDetails"
                  :key="item.key"
                  class="today-day-check__item"
                  :class="'today-day-check__item--' + item.kind"
                >
                  <strong>{{ item.kind === 'conflict' ? '⚠️ Konflikt' : item.kind === 'tight' ? '◷ Knapp' : 'ℹ️ Noch ungeprüft' }}: {{ item.title }}</strong><span>{{ item.explanation }}</span><small>{{ item.suggestion }}</small>
                </div>
              </div>
              <div v-for="warning in plannedOpeningWarnings" :key="warning.id" class="today-day-check__item today-day-check__item--tight">
                <strong>🕒 {{ warning.name }}</strong><span>{{ warning.label }}</span>
              </div>
              <button
                type="button"
                @click="openTodayPlan"
              >
                Zeitplanung anpassen →
              </button>
            </div>
            <PlanBPanel :proposals="planBProposals" :can-apply="planBCanApply" :busy="planBApplying" :message="planBMessage" :error="planBError" :format-time="epoch=>transitClock(new Date(epoch))" @apply="applyPlanB" />
            <WeatherPlanBPanel :items="weatherPlanBItems" :cached="weatherFromCache" :saved-at="weatherSavedAt" :category-label="label" @open="openFreeTimePlace" />
            <OpeningPlanBPanel :items="openingPlanBItems" :can-apply="planBCanApply" :busy="openingPlanBApplying" :message="openingPlanBMessage" :error="openingPlanBError" @open="openFreeTimePlace" @shorten="applyOpeningPlanBEnd" />
            <div class="today-progress-card">
              <div class="today-companion__head">
                <strong>{{ todayPreview ? 'Planung' : 'Tagesfortschritt' }}</strong><span>{{ todayCompletedCount }} von {{ dayStops.length }} erledigt</span>
              </div>
              <progress
                class="today-progress-card__bar"
                :value="todayProgressPercent"
                max="100"
              />
              <div class="today-companion__timeline">
                <AgendaRouteLeg
                  v-if="routeAgendaStops.length > 1 && !routeAgendaStops[0]?.stop"
                  v-bind="agendaLegProps(0)"
                  @retry="reloadAgendaTransitLeg(0)"
                />
                <template
                  v-for="stop in dayStops"
                  :key="stop.id"
                >
                  <div
                    class="today-companion__item"
                    :class="{ 'today-companion__item--visited': stopCompleted(stop), 'today-companion__item--next': todayNextStop?.id === stop.id }"
                  >
                    <button
                      v-if="stop.place"
                      type="button"
                      class="today-companion__check"
                      :disabled="!trips.canEditContent || visitedUpdating.includes(stop.place.id)"
                      :aria-label="stop.place?.visited ? stop.name + ' als offen markieren' : stop.name + ' als besucht markieren'"
                      @click="stop.place && toggleTodayVisited(stop.place)"
                    >
                      {{ stop.place?.visited ? '✓' : '○' }}
                    </button><button
                      v-else-if="stop.activity"
                      type="button"
                      class="today-companion__check"
                      :disabled="!canToggleActivityCompletion(stop.activity)"
                      :title="activityCompletionUnavailable(stop.activity)"
                      :aria-pressed="Boolean(stop.activity.completed)"
                      :aria-label="stop.name + (stop.activity.completed ? ' als offen markieren' : ' als abgeschlossen markieren')"
                      @click="toggleActivityCompleted(stop.activity)"
                    >{{ stop.activity.completed ? '✓' : '○' }}</button>
                    <button
                      type="button"
                      class="today-companion__stop"
                      @click="focusTodayStop(stop)"
                    >
                      <span class="today-companion__time">{{ stop.start_time ? stop.start_time.slice(0, 5) : 'offen' }}<template v-if="stop.end_time">–{{ stop.end_time.slice(0, 5) }}</template></span><span class="today-companion__name">{{ stop.activity ? '🎟️ ' : '' }}{{ stop.name }}<small v-if="stop.activity?.completed"> · Abgeschlossen</small></span>
                    </button>
                  </div>
                  <AgendaRouteLeg
                    v-if="agendaIndexFromStop(stop.id) >= 0"
                    :key="stop.id + '-leg'"
                    v-bind="agendaLegProps(agendaIndexFromStop(stop.id))"
                    class="today-inline-leg"
                    @retry="reloadAgendaTransitLeg(agendaIndexFromStop(stop.id))"
                  />
                </template>
              </div>
              <button
                type="button"
                class="today-companion__open-plan"
                @click="openTodayPlan"
              >
                ☷ Tagesplan öffnen
              </button>
            </div>
          </section>
          <button
            v-if="trips.canEditContent && activeTab === 'plan'"
            type="button"
            class="place-add-button"
            @click="openActivityDialog()"
          >
            ＋ Aktivität hinzufügen
          </button>
          <div
            v-if="selectedDayRecord && activeTab === 'plan'"
            ref="dayPlanList"
            class="day-plan-preview"
          >
            <strong>{{ new Date(selectedDay + "T12:00:00").toLocaleDateString("de-DE", { weekday:"long", day:"2-digit", month:"long" }) }}</strong><p
              v-if="!dayStops.length"
              class="muted"
            >
              Noch keine Stopps geplant.
            </p><AgendaRouteLeg
              v-if="routeAgendaStops.length > 1 && !routeAgendaStops[0]?.stop"
              v-bind="agendaLegProps(0)"
              @retry="reloadAgendaTransitLeg(0)"
            /><template
              v-for="(stop, index) in renderedDayStops"
              :key="stop.id"
            >
              <div
                class="day-plan-stop"
                :class="{ 'day-plan-stop--dragging': stopDrag?.sourceId === stop.id, 'day-plan-stop--completed': stop.activity?.completed }"
                :data-day-stop-id="stop.id"
              >
                <span
                  v-if="trips.canEditContent"
                  class="day-plan-stop__handle"
                  aria-label="Stopp verschieben"
                  @pointerdown="onStopPointerDown($event, stop.id)"
                  @pointermove="onStopPointerMove"
                  @pointerup="onStopPointerEnd($event)"
                  @pointercancel="onStopPointerEnd($event, true)"
                >⠿</span><button
                  type="button"
                  class="day-plan-stop__place"
                  @click="stop.activity ? focusActivity(stop.activity) : (stop.place && focusDayPlace(stop.place)); mobilePlacesOpen = false"
                >
                  <span>{{ index + 1 }}.</span><span>{{ stop.kind === "activity" ? "🎟️ " : "" }}{{ stop.name }}<small v-if="stop.activity?.completed" class="activity-completed-label">✓ Abgeschlossen</small><small v-if="stop.start_time || stop.end_time">{{ stop.start_time || "–" }} – {{ stop.end_time || "–" }}</small><small v-if="stopOpeningCheck(stop)" :class="['planned-opening', 'planned-opening--' + stopOpeningCheck(stop)?.kind]">🕒 {{ stopOpeningCheck(stop)?.label }}</small><small
                    v-if="stopWeather(stop)"
                    class="stop-weather"
                  >{{ stopWeather(stop)?.icon }} {{ stopWeather(stop)?.temp ?? '–' }} °C · Regen {{ stopWeather(stop)?.rain ?? '–' }} % <span class="stop-weather__detail">· gefühlt {{ stopWeather(stop)?.feels ?? '–' }} °C · Wind {{ stopWeather(stop)?.wind ?? '–' }} km/h</span></small></span>
                </button><button v-if="stop.activity" type="button"
                  class="day-plan-stop__edit activity-completion-toggle"
                  :class="{ 'activity-completion-toggle--active': stop.activity.completed }"
                  :disabled="!canToggleActivityCompletion(stop.activity)"
                  :title="activityCompletionUnavailable(stop.activity) || (stop.activity.completed ? 'Wieder öffnen' : 'Abschließen')"
                  :aria-pressed="Boolean(stop.activity.completed)"
                  :aria-label="stop.name + (stop.activity.completed ? ' als offen markieren' : ' als abgeschlossen markieren')"
                  @click="toggleActivityCompleted(stop.activity)">
                  {{ stop.activity.completed ? '✓' : '○' }}
                </button><button
                  v-if="stop.activity && trips.canEditContent"
                  type="button"
                  class="day-plan-stop__edit"
                  title="Aktivität bearbeiten"
                  aria-label="Aktivität bearbeiten"
                  @click="openActivityDialog(stop.activity)"
                >
                  ✎
                </button>
              </div><div
                v-if="index < renderedDayStops.length - 1"
                class="day-plan-stop__mobility"
              >
                <span>Verkehrsmittel zum nächsten Stopp</span><select
                  :value="stopTravelMode(renderedDayStops[index + 1].id)"
                  :disabled="!trips.canEditContent || stopModeSaving[renderedDayStops[index + 1].id]"
                  :aria-label="'Verkehrsmittel von ' + stop.name + ' nach ' + renderedDayStops[index + 1].name"
                  @change="setStopTravelMode(renderedDayStops[index + 1].id, $event.target as HTMLSelectElement)"
                >
                  <option value="auto">
                    ✨ Automatisch
                  </option><option value="walk">
                    🚶 Zu Fuß
                  </option><option value="transit">
                    🚆 ÖPNV
                  </option><option value="car">
                    🚗 Auto
                  </option>
                </select><small
                  v-if="stopModeSaving[renderedDayStops[index + 1].id]"
                  class="day-plan-leg-hint"
                >Verkehrsmittel wird gespeichert …</small><p
                  v-if="stopModeErrors[renderedDayStops[index + 1].id]"
                  class="trip-error"
                  role="alert"
                >{{ stopModeErrors[renderedDayStops[index + 1].id] }}</p><div
                  v-if="!stopModeSaving[renderedDayStops[index + 1].id] && independentLeg(renderedDayStops[index + 1].id) && (independentLeg(renderedDayStops[index + 1].id)?.mode !== 'transit' || dragOrder !== null || agendaIndexForPair(stop.id, renderedDayStops[index + 1].id) < 0)"
                  class="day-plan-leg-info"
                >
                  <span>{{ independentLeg(renderedDayStops[index + 1].id)?.mode === 'driving' ? '🚗' : independentLeg(renderedDayStops[index + 1].id)?.mode === 'transit' ? '🚇' : '🚶' }}</span><span><strong>{{ legDuration(independentLeg(renderedDayStops[index + 1].id)!.durationMillis) }}</strong><small>{{ legDistance(independentLeg(renderedDayStops[index + 1].id)!.distanceMeters) }} · {{ independentLeg(renderedDayStops[index + 1].id)?.mode === 'driving' ? 'Auto' : independentLeg(renderedDayStops[index + 1].id)?.mode === 'transit' ? 'ÖPNV' : 'Fußweg' }}</small></span>
                </div><small
                  v-else-if="!stopModeSaving[renderedDayStops[index + 1].id] && !independentLeg(renderedDayStops[index + 1].id)"
                  class="day-plan-leg-hint"
                >{{ independentLegBusy ? 'Verbindung wird berechnet …' : independentLegErrors[renderedDayStops[index + 1].id] || 'Offline · keine berechnete Verbindung verfügbar' }}</small><AgendaRouteLeg
                  v-if="!stopModeSaving[renderedDayStops[index + 1].id] && index < renderedDayStops.length - 1 && dragOrder === null && agendaIndexForPair(stop.id, renderedDayStops[index + 1].id) >= 0 && agendaLegMetric(agendaIndexForPair(stop.id, renderedDayStops[index + 1].id))?.mode === 'transit'"
                  v-bind="agendaLegProps(agendaIndexForPair(stop.id, renderedDayStops[index + 1].id))"
                  class="day-plan-inline-transit"
                  @retry="reloadAgendaTransitLeg(agendaIndexForPair(stop.id, renderedDayStops[index + 1].id))"
                /><small
                  v-if="!stopModeSaving[renderedDayStops[index + 1].id] && independentLegComparison(renderedDayStops[index + 1].id)"
                  class="day-plan-leg-comparison"
                >{{ independentLegComparison(renderedDayStops[index + 1].id) }}</small>
              </div>
            </template><AgendaRouteLeg
              v-if="routeAgendaStops.length > 1 && !routeAgendaStops[routeAgendaStops.length - 1]?.stop && routeAgendaStops[routeAgendaStops.length - 2]?.stop"
              v-bind="agendaLegProps(routeAgendaStops.length - 2)"
              @retry="reloadAgendaTransitLeg(routeAgendaStops.length - 2)"
            /><p
              v-if="dayPlanError"
              class="trip-error"
            >
              {{ dayPlanError }}
            </p>
          </div>
          <div
            v-if="activeTab === 'plan' && selectedDayRecord"
            class="today-route-controls"
          >
            <strong>🗺️ Tagesroute planen</strong><div
              class="today-mobility-picker"
              role="group"
              aria-label="Verkehrsmittel"
            >
              <button
                type="button"
                :class="{ 'today-mobility-picker__active': routeMode === 'auto' }"
                :aria-pressed="routeMode === 'auto'"
                title="Automatische Kombination aus Fußweg und ÖPNV"
                @click="routeMode = 'auto'"
              >
                ✨ Kombi
              </button><button
                type="button"
                :class="{ 'today-mobility-picker__active': routeMode === 'walking' }"
                :aria-pressed="routeMode === 'walking'"
                @click="routeMode = 'walking'"
              >
                🚶 Fuß
              </button><button
                type="button"
                :class="{ 'today-mobility-picker__active': routeMode === 'transit' }"
                :aria-pressed="routeMode === 'transit'"
                @click="routeMode = 'transit'"
              >
                🚇 ÖPNV
              </button>
            </div><label for="today-route-start">Startpunkt</label><select
              id="today-route-start"
              :value="routeStart === 'place' ? 'place:' + selectedDayRecord?.start_place_id : routeStart"
              :disabled="anchorSaving || !trips.canEditContent || offlineVisible"
              @change="changeAnchor('start', ($event.target as HTMLSelectElement).value)"
            >
              <option value="location">
                Aktueller Standort
              </option><option value="first">
                Erster Stopp
              </option><option value="hotel">
                Unterkunft
              </option><optgroup label="Gespeicherte Orte">
                <option
                  v-for="p in anchorPlaces"
                  :key="p.id"
                  :value="'place:' + p.id"
                >
                  {{ p.name }}
                </option>
              </optgroup>
            </select><label for="today-route-end">Endpunkt</label><select
              id="today-route-end"
              :value="routeEnd === 'place' ? 'place:' + selectedDayRecord?.end_place_id : routeEnd"
              :disabled="anchorSaving || !trips.canEditContent || offlineVisible"
              @change="changeAnchor('end', ($event.target as HTMLSelectElement).value)"
            >
              <option value="location">
                Aktueller Ort
              </option><option value="hotel">
                Unterkunft
              </option><option value="last">
                Letzter geplanter Stopp
              </option><optgroup label="Gespeicherte Orte">
                <option
                  v-for="p in anchorPlaces"
                  :key="p.id"
                  :value="'place:' + p.id"
                >
                  {{ p.name }}
                </option>
              </optgroup>
            </select><p
              v-if="anchorError"
              class="trip-error"
              role="alert"
            >
              {{ anchorError }}
            </p><button
              type="button"
              class="place-add-button"
              :disabled="directNavigationActive || routeBusy || anchorSaving"
              @click="toggleWalkingRoute"
            >
              {{ directNavigationActive ? 'Tagesroute ausgeblendet · Einzelroute' : routeBusy ? 'Route wird berechnet …' : routeVisible ? 'Route ausblenden' : routeMode === 'auto' ? 'Automatische Route anzeigen' : routeMode === 'transit' ? 'ÖPNV-Route anzeigen' : 'Fußroute anzeigen' }}
            </button><p
              v-if="offlineVisible && offlineRouteNotice"
              class="muted"
              role="status"
            >
              {{ offlineRouteNotice }}
            </p><p
              v-if="routeSummary && !offlineVisible"
              class="muted"
            >
              {{ routeSummary }}
            </p><div
              v-if="routeMode !== 'walking' && transitMetrics.some(metric => metric.mode === 'transit')"
              class="today-transit-refresh"
            >
              <button
                type="button"
                :disabled="transitRefreshBusy || routeBusy"
                @click="refreshTransitConnections"
              >
                {{ transitRefreshBusy ? 'Aktualisiere …' : '↻ ÖPNV aktualisieren' }}
              </button><small v-if="transitLastUpdated">Zuletzt abgefragt: {{ transitLastUpdated.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) }} Uhr</small><small
                v-if="transitRefreshNotice"
                role="status"
              >{{ transitRefreshNotice }}</small>
            </div><p
              v-if="routeError"
              class="trip-error"
              role="alert"
            >
              {{ routeError }}
            </p>
          </div>



          <details
            v-if="selectedDayRecord && (activeTab === 'plan' || activeTab === 'today')"
            class="day-plan-preview today-route-details"
          >
            <summary>⏱ Tagesprognose und Zeitpuffer</summary>
            <strong>{{ new Date(selectedDay + "T12:00:00").toLocaleDateString("de-DE", { weekday:"long", day:"2-digit", month:"long" }) }}</strong>
            <section
              class="today-feasibility"
              :class="'today-feasibility--' + todayFeasibility.status"
              aria-label="Zeitprognose des Tages"
            >
              <strong>⏱ Tagesprognose · {{ todayFeasibility.headline }}</strong>
              <span>{{ todayFeasibility.detail }}</span>
              <div v-for="warning in plannedOpeningWarnings" :key="warning.id" class="today-day-check__item today-day-check__item--tight">
                <strong>🕒 {{ warning.name }}</strong><span>{{ warning.label }}</span>
              </div>
              <label class="today-feasibility__reserve">Sicherheitsreserve je Übergang <select
                v-model.number="todaySafetyMinutes"
                aria-label="Sicherheitsreserve pro Übergang"
              ><option :value="0">0 Min.</option><option :value="5">5 Min.</option><option :value="10">10 Min.</option><option :value="15">15 Min.</option><option :value="20">20 Min.</option></select></label>
              <span v-if="todayFeasibility.minimumBuffer !== null">Kleinster Zeitpuffer: {{ todayFeasibility.minimumBuffer }} Min. · Durchschnitt: {{ todayFeasibility.averageBuffer }} Min.</span>
              <small v-if="offlineVisible">Offline-Prognose: Gespeicherte Fahrzeiten, keine Live-Verkehrsdaten.</small><small>Berechnung aus geplanten Zeiten und Routenfahrzeiten. Die Reserve ist ein frei gewählter Zuschlag für Unvorhergesehenes, keine Live-Verspätungsprognose. Fehlende Zeitangaben bleiben ungeprüft.</small>
            </section>
            <template v-if="activeTab === 'plan'"><OpeningPlanBPanel :items="openingPlanBItems" :can-apply="planBCanApply" :busy="openingPlanBApplying" :message="openingPlanBMessage" :error="openingPlanBError" @open="openFreeTimePlace" @shorten="applyOpeningPlanBEnd" /><WeatherPlanBPanel :items="weatherPlanBItems" :cached="weatherFromCache" :saved-at="weatherSavedAt" :category-label="label" @open="openFreeTimePlace" /><PlanBPanel :proposals="planBProposals" :can-apply="planBCanApply" :busy="planBApplying" :message="planBMessage" :error="planBError" :format-time="epoch=>transitClock(new Date(epoch))" @apply="applyPlanB" /></template>
            <p
              v-if="!dayStops.length"
              class="muted"
            >
              Noch keine Stopps geplant.
            </p>
            <template
              v-for="(entry, index) in routeAgendaStops"
              :key="entry.key"
            >
              <div class="day-plan-stop">
                <span>{{ stopCompleted(entry.stop) ? '✓' : index + 1 + '.' }}</span>
                <button
                  v-if="entry.stop"
                  type="button"
                  class="day-plan-stop__place"
                  @click="focusTodayStop(entry.stop)"
                >
                  <span>{{ entry.stop.kind === 'activity' ? '🎟️ ' : '' }}{{ entry.name }}<small v-if="entry.stop.start_time || entry.stop.end_time">{{ entry.stop.start_time || '–' }} – {{ entry.stop.end_time || '–' }}</small><small
                    v-if="stopWeather(entry.stop)"
                    class="stop-weather"
                  >{{ stopWeather(entry.stop)?.icon }} {{ stopWeather(entry.stop)?.temp ?? '–' }} °C · Regen {{ stopWeather(entry.stop)?.rain ?? '–' }} % <span class="stop-weather__detail">· gefühlt {{ stopWeather(entry.stop)?.feels ?? '–' }} °C · Wind {{ stopWeather(entry.stop)?.wind ?? '–' }} km/h</span></small><small
                    v-if="entry.stop.start_time && !todayScheduleForecast[entry.stop.id] && index > 0 && transitMetrics[index - 1]"
                    class="today-stop-forecast today-stop-forecast--unknown"
                  >Späteste Abfahrt am vorherigen Stopp: {{ new Date((dayScheduleTimestamp(entry.stop.start_time) || 0) - transitMetrics[index - 1].durationMillis).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) }} Uhr · tatsächliche Ankunft noch offen</small><small
                    v-if="todayScheduleForecast[entry.stop.id]"
                    class="today-stop-forecast"
                    :class="{ 'today-stop-forecast--late': todayScheduleForecast[entry.stop.id].deltaMinutes > 2 }"
                  >Prognose {{ todayScheduleForecast[entry.stop.id].arrival }} Uhr · {{ todayScheduleForecast[entry.stop.id].deltaMinutes > 2 ? todayScheduleForecast[entry.stop.id].deltaMinutes + ' Min. später' : todayScheduleForecast[entry.stop.id].deltaMinutes < -2 ? Math.abs(todayScheduleForecast[entry.stop.id].deltaMinutes) + ' Min. Puffer' : 'im Zeitplan' }}</small></span>
                </button>
                <span
                  v-else
                  class="day-plan-stop__place"
                >{{ entry.name }}</span>
                <button
                  v-if="entry.stop?.place"
                  type="button"
                  class="today-visited-toggle"
                  :class="{ 'today-visited-toggle--active': entry.stop.place.visited }"
                  :disabled="!trips.canEditContent || visitedUpdating.includes(entry.stop.place.id)"
                  :aria-pressed="Boolean(entry.stop.place.visited)"
                  :aria-label="entry.stop.place.visited ? entry.name + ' als nicht besucht markieren' : entry.name + ' als besucht markieren'"
                  @click.stop="toggleTodayVisited(entry.stop.place)"
                >
                  {{ entry.stop.place.visited ? '✓ Besucht' : '○ Besucht?' }}
                </button>
                <button v-else-if="entry.stop?.activity" type="button" class="today-visited-toggle"
                  :class="{ 'today-visited-toggle--active': entry.stop.activity.completed }"
                  :disabled="!canToggleActivityCompletion(entry.stop.activity)"
                  :title="activityCompletionUnavailable(entry.stop.activity)"
                  :aria-pressed="Boolean(entry.stop.activity.completed)"
                  :aria-label="entry.name + (entry.stop.activity.completed ? ' wieder öffnen' : ' abschließen')"
                  @click.stop="toggleActivityCompleted(entry.stop.activity)">
                  {{ entry.stop.activity.completed ? '✓ Abgeschlossen' : '○ Abschließen' }}
                </button>
              </div>
              <div
                v-if="todayLegBuffers[index]"
                class="today-leg-buffer"
                :class="'today-leg-buffer--' + todayLegBuffers[index].kind"
                role="status"
              >
                <span>{{ todayLegBuffers[index].kind === 'conflict' ? '⚠' : todayLegBuffers[index].kind === 'tight' ? '◷' : todayLegBuffers[index].kind === 'ok' ? '✓' : 'ℹ' }} {{ todayLegBuffers[index].text }}</span>
                <small
                  v-if="todayLegBuffers[index].recommendation"
                  class="today-leg-buffer__recommendation"
                >{{ todayLegBuffers[index].recommendation }}</small>
              </div>
            </template>
          </details>
          <p v-if="loading">
            Orte werden geladen …
          </p>
          <p
            v-else-if="activeTab === 'today' && !selectedDayRecord"
            class="muted"
          >
            Für diese Reise sind noch keine Reisetage angelegt.
          </p>
          <p
            v-else-if="activeTab === 'plan' && !selectedDayRecord && !visiblePlaces.length"
            class="muted"
          >
            Keine Orte in dieser Auswahl.
          </p>
          <button
            v-for="place in (activeTab === 'today' || selectedDayRecord ? [] : visiblePlaces)"
            :key="place.id"
            class="place-row"
            :class="{ 'place-row--active': selectedPlaceId === place.id }"
            type="button"
            @click="openPlace(place, true); mobilePlacesOpen = false"
          >
            <span class="place-row__content">
              <span class="place-row__title"><strong>{{ place.name }}</strong><span
                v-if="place.visited"
                class="badge"
              >Besucht</span></span>
              <small class="place-row__meta">{{ label(place.category || 'other') }}<template v-if="place.address"> · {{ place.address }}</template></small>
              <small
                v-if="place.note"
                class="place-row__note"
              >{{ place.note }}</small>
            </span>
          </button>
          <template v-if="activeTab === 'plan'">
            <section
              class="try-panel"
              aria-label="Probierliste"
            >
              <button
                type="button"
                class="try-panel__toggle"
                :aria-expanded="tryListExpanded"
                aria-controls="try-list-content"
                @click="tryListExpanded = !tryListExpanded"
              >
                <span><strong>🍴 In {{ trips.currentTrip?.destination || 'der Reise' }} probieren</strong><small>{{ tryCompletedCount }} von {{ tryItems.length }} probiert</small></span>
                <span aria-hidden="true">{{ tryListExpanded ? '⌃' : '⌄' }}</span>
              </button>
              <div
                v-if="tryListExpanded"
                id="try-list-content"
                class="try-panel__content"
              >
                <button
                  v-if="trips.canEditContent"
                  type="button"
                  class="try-panel__add"
                  @click="editTryItem()"
                >
                  ＋ Hinzufügen
                </button>
                <progress
                  :value="tryCompletedCount"
                  :max="Math.max(1, tryItems.length)"
                  class="try-panel__progress"
                />
                <p
                  v-if="tryLoading"
                  class="muted"
                >
                  Probierliste wird geladen …
                </p>
                <p
                  v-else-if="!tryItems.length"
                  class="muted"
                >
                  Noch nichts vorgemerkt.
                </p>
                <div
                  v-for="item in tryItems"
                  :key="item.id"
                  class="try-panel__row"
                >
                  <input
                    type="checkbox"
                    :checked="item.tried"
                    :disabled="!trips.canEditContent"
                    :aria-label="item.name + ' probiert'"
                    @change="setTryItemTried(item, ($event.target as HTMLInputElement).checked)"
                  >
                  <div class="try-panel__details">
                    <strong :class="{ 'try-panel__done': item.tried }">{{ item.name }}</strong><small>{{ item.category === 'drink' ? '🥤 Getränk' : item.category === 'other' ? '✨ Sonstiges' : '🍴 Essen' }}</small><small v-if="item.note">{{ item.note }}</small>
                  </div>
                  <button
                    v-if="trips.canEditContent"
                    type="button"
                    aria-label="Eintrag bearbeiten"
                    @click="editTryItem(item)"
                  >
                    ✎
                  </button>
                </div>
                <form
                  v-if="tryFormOpen && trips.canEditContent"
                  class="try-panel__form"
                  @submit.prevent="saveTryItem"
                >
                  <strong>{{ tryEditingId ? 'Eintrag bearbeiten' : 'Zum Probieren hinzufügen' }}</strong>
                  <label>Name<input
                    v-model="tryName"
                    type="text"
                    required
                    maxlength="120"
                  ></label>
                  <label>Kategorie<select v-model="tryCategory"><option value="food">🍴 Essen</option><option value="drink">🥤 Getränk</option><option value="other">✨ Sonstiges</option></select></label>
                  <label>Notiz<textarea
                    v-model="tryNote"
                    rows="2"
                  /></label>
                  <label class="try-panel__checkbox"><input
                    v-model="tryTried"
                    type="checkbox"
                  > Schon probiert</label>
                  <div class="try-panel__actions">
                    <button
                      type="submit"
                      :disabled="trySaving || !tryName.trim()"
                    >
                      Speichern
                    </button><button
                      type="button"
                      @click="tryFormOpen = false"
                    >
                      Abbrechen
                    </button><button
                      v-if="tryEditingId"
                      type="button"
                      :disabled="trySaving"
                      @click="deleteTryItem"
                    >
                      Löschen
                    </button>
                  </div>
                </form>
                <p
                  v-if="tryError"
                  class="trip-error"
                >
                  {{ tryError }}
                </p>
              </div>
            </section>
          </template>
        </template>
        <template v-if="activeTab === 'tools'">
          <div class="tools-workspace">
            <template v-if="moreSection === 'menu'">
              <header class="tools-intro">
                <h2>Mehr</h2>
                <p class="muted">Reiseorganisation und Werkzeuge</p>
              </header>
              <section v-for="group in moreGroups" :key="group.title" class="more-menu-group" :aria-label="group.title">
                <h3>{{ group.title }}</h3>
                <template v-for="entry in group.entries" :key="entry.title">
                  <button
                    v-if="entry.id"
                    type="button"
                    class="more-menu-row"
                    @click="openMoreSection(entry.id)"
                  >
                    <span class="more-menu-icon" aria-hidden="true">{{ entry.icon }}</span>
                    <span class="more-menu-copy"><strong>{{ entry.title }}</strong><small>{{ entry.description }}</small></span>
                    <span aria-hidden="true">›</span>
                  </button>
                  <div v-else class="more-menu-row more-menu-row--planned">
                    <span class="more-menu-icon" aria-hidden="true">{{ entry.icon }}</span>
                    <span class="more-menu-copy"><strong>{{ entry.title }}</strong><small>{{ entry.description }}</small></span>
                    <small>Geplant</small>
                  </div>
                </template>
              </section>
            </template>
            <header v-else class="tools-intro more-section-head">
              <button type="button" class="more-back" @click="openMoreSection('menu')">← Zurück zu Mehr</button>
              <h2>{{ moreTitles[moreSection] }}</h2>
            </header>
            <section v-if="moreSection === 'trip'" class="backup-export-panel" aria-label="Reisedaten">
              <h3>{{ trips.currentTrip?.name }}</h3>
              <dl class="more-trip-details">
                <dt>Reiseziel</dt><dd>{{ trips.currentTrip?.destination }}</dd>
                <dt>Reisebeginn</dt><dd>{{ trips.currentTrip?.start_date ? new Date(trips.currentTrip.start_date + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–' }}</dd>
                <dt>Reiseende</dt><dd>{{ trips.currentTrip?.end_date ? new Date(trips.currentTrip.end_date + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–' }}</dd>
                <dt>Orte</dt><dd>{{ places.length }}</dd>
              </dl>
              <button type="button" class="place-sort-button" :disabled="tripSwitchBlocked || !offlineNetworkOnline" @click="manageWorkspaceTrips">Zur Reiseverwaltung</button>
            </section>
            <HotelStays v-if="moreSection === 'hotels'" ref="hotelPanel" :key="trips.currentTrip?.id" :rows="hotelPlaces" :start-date="trips.currentTrip?.start_date || null" :end-date="trips.currentTrip?.end_date || null" :can-edit="trips.canEditContent" :available="offlineNetworkOnline && !offlineVisible" :busy="hotelBusy" :error="hotelError" @add="openAddPlace(); addPlaceCategory = 'hotel'" @open="hotel => { openPlace(hotel, true); mobilePlacesOpen = false }" @save="saveHotelStay" @remove="removeHotel" />
            <TripConnections v-if="moreSection === 'connections'" ref="connectionPanel" :key="trips.currentTrip?.id" :rows="connections" :start-date="trips.currentTrip?.start_date || ''" :can-edit="trips.canEditContent" :busy="connectionsBusy" :error="connectionsError" :available="connectionsReady && offlineNetworkOnline" @save="saveConnection" @remove="removeConnection" />
            <TripBookings v-if="moreSection === 'bookings' && trips.currentTrip && auth.user" :key="auth.user.id+':'+trips.currentTrip.id" :trip-id="trips.currentTrip.id" :user-id="auth.user.id" :can-edit="trips.canEditContent" :online="offlineNetworkOnline && !offlineVisible" :targets="bookingTargets" @busy="bookingsBusy=$event" />
            <TransitBoard v-if="moreSection === 'transit'" :key="trips.currentTrip?.id" />
            <section v-if="moreSection === 'offline'" class="backup-export-panel">
              <h3>🗺️ Offline-Vorbereitung</h3><p class="muted">
                {{ offlineSnapshotTime ? '✓ Reisedaten gespeichert: ' + new Date(offlineSnapshotTime).toLocaleString('de-DE') : '○ Reisedaten noch nicht lokal bestätigt' }}
              </p><p
                v-if="offlineSnapshotError"
                class="trip-error"
              >
                {{ offlineSnapshotError }}
              </p>
              <p class="muted">
                Erstellt ein Kartenpaket für die Reise und speichert es auf diesem Gerät. Bei fehlender Internetverbindung wird die gespeicherte Karte automatisch angezeigt.
              </p>
              <p class="tools-status">
                {{ offlineReady ? '✓ Offline-Karte verfügbar' : '○ Offline-Karte noch nicht gespeichert' }} · Aktuelle Tagesrouten: {{ offlineRouteDayStatus.filter(day => day.ready && !day.partial).length }} / {{ offlineRouteDayStatus.filter(day => day.count >= 2).length }}<span v-if="offlineRouteDayStatus.some(day => day.partial)"> · {{ offlineRouteDayStatus.filter(day => day.partial).length }} teilweise bereit</span>
              </p>
              <details class="tools-day-details">
                <summary>Tagesrouten im Detail</summary><div
                  v-for="day in offlineRouteDayStatus"
                  :key="day.date"
                  class="offline-day-row"
                >
                  <span :class="day.partial ? 'offline-day-warn' : day.ready ? 'offline-day-ok' : day.count < 2 ? 'muted' : 'offline-day-warn'">{{ day.partial ? '!' : day.ready ? '✓' : day.count < 2 ? '–' : '!' }}</span><div>
                    <strong>{{ new Date(day.date + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }) }}</strong><small class="muted">{{ day.count }} {{ day.count === 1 ? 'Stopp' : 'Stopps' }}</small><small
                      v-if="!day.ready && offlineDayErrors[day.date]"
                      class="offline-day-warn"
                    >{{ offlineDayErrors[day.date] }}</small>
                  </div><small :class="day.partial ? 'offline-day-warn' : day.ready ? 'offline-day-ok' : day.count < 2 ? 'muted' : 'offline-day-warn'">{{ day.ready && !day.partial ? 'Bereit' : day.status }}</small>
                </div>
              </details><p
                v-if="staleOfflineRouteCount"
                class="trip-error"
                role="status"
              >
                ⚠ {{ staleOfflineRouteCount }} gespeicherte Offline-Route(n) sind nach Änderungen der Tagesplanung veraltet. Bitte aktualisieren.
              </p>
              <button
                type="button"
                class="place-sort-button tools-primary"
                :disabled="offlineBusy || offlineRoutesBusy || offlineFullUpdateBusy || !offlineNetworkOnline"
                @click="updateOfflineData"
              >
                {{ offlineBusy || offlineRoutesBusy ? 'Offline-Daten werden vorbereitet …' : offlineReady ? 'Offline-Daten aktualisieren' : 'Offline-Daten vorbereiten' }}
              </button>
              <button
                type="button"
                class="place-sort-button"
                :disabled="offlineBusy || offlineRoutesBusy || offlineFullUpdateBusy || offlineCacheDisabled || !offlineNetworkOnline"
                @click="prepareOfflineDayRoutes(true)"
              >
                Nur Tagesrouten aktualisieren
              </button><button
                v-if="offlineReady"
                type="button"
                class="place-sort-button tools-danger"
                :disabled="offlineBusy || offlineRoutesBusy || offlineFullUpdateBusy"
                @click="removeOfflinePackage"
              >
                Offline-Karte entfernen
              </button>
              <button type="button" class="place-sort-button tools-danger"
                :disabled="offlineBusy || offlineRoutesBusy || offlineFullUpdateBusy"
                @click="removeAllOfflineData">
                Alle vorbereiteten Offline-Daten entfernen
              </button>
              <p v-if="offlineCacheDisabled" class="muted">Automatische Offline-Vorbereitung pausiert. Über „Offline-Daten vorbereiten“ erneut aktivieren.</p>
              <p
                v-if="offlineBusy || offlineRoutesBusy || offlineFullUpdateBusy || offlineStatus"
                role="status"
              >
                {{ offlineRoutesBusy ? offlineRoutesProgress : offlineStatus }}
              </p>
              <p
                v-if="offlineError"
                class="trip-error"
                role="alert"
              >
                {{ offlineError }}
              </p>
            </section>
            <section v-if="moreSection === 'backup'" class="backup-export-panel">
              <p class="muted">Buchungen und private Dokumentdateien sind nicht Bestandteil des JSON-Backups. Dokumente separat herunterladen.</p>
              <h3>💾 Datensicherung</h3>
              <p class="muted">
                Exportiert die aktuelle Reise einschließlich Orte, Tagesplanung, Aktivitäten, Probierliste und Reiseverbindungen als JSON-Datei.
              </p>
              <button
                type="button"
                class="place-sort-button"
                :disabled="backupExporting"
                @click="exportTripBackup"
              >
                {{ backupExporting ? 'Backup wird erstellt …' : 'Backup exportieren' }}
              </button>
              <p
                v-if="backupExportMessage"
                role="status"
              >
                {{ backupExportMessage }}
              </p>
              <p
                v-if="backupExportError"
                class="trip-error"
                role="alert"
              >
                {{ backupExportError }}
              </p>
              <input
                ref="backupFileInput"
                type="file"
                accept=".json,application/json"
                hidden
                @change="importTripBackup"
              >
              <button
                type="button"
                class="place-sort-button"
                :disabled="backupImporting || !trips.canEditContent"
                @click="backupFileInput?.click()"
              >
                {{ backupImporting ? 'Backup wird importiert …' : 'Backup importieren' }}
              </button>
              <p class="muted">
                Importiert ausschließlich Backups derselben Reise. Vorhandene Planungsdaten werden nach Bestätigung ersetzt.
              </p>
              <p
                v-if="backupImportMessage"
                role="status"
              >
                {{ backupImportMessage }}
              </p>
              <p
                v-if="backupImportError"
                class="trip-error"
                role="alert"
              >
                {{ backupImportError }}
              </p>
            </section>
            <section v-if="moreSection === 'settings'" class="backup-export-panel">
              <h3>🔄 App aktualisieren</h3>
              <p class="muted">
                Installiert: <button
                  type="button"
                  class="version-link"
                  :disabled="tripSwitchBlocked"
                  @click="openVersions"
                >
                  v{{ appVersion }}
                </button> · Prüft, ob ein neuer App-Build zur Installation bereitsteht.
              </p>
              <button
                type="button"
                class="place-sort-button"
                :disabled="appUpdateChecking || appUpdateApplying || (appUpdateAvailable && tripSwitchBlocked)"
                @click="appUpdateAvailable ? applyWorkspaceUpdate() : checkWorkspaceUpdate()"
              >
                {{ appUpdateApplying ? 'Version wird geladen …' : appUpdateChecking ? 'Suche nach Updates …' : appUpdateAvailable ? 'Neue Version laden' : 'Nach Updates suchen' }}
              </button>
              <p v-if="availableVersion && availableVersion !== appVersion">
                Verfügbar: v{{ availableVersion }}
              </p>
              <p
                v-if="appUpdateMessage"
                role="status"
              >
                {{ appUpdateMessage }}
              </p>
            </section>
          </div>
        </template>
      </aside>
      <section class="map-panel">
        <div
          v-if="navigationState === 'idle'"
          class="map-mobile-actions"
        >
          <button
            type="button"
            class="map-mobile-trips"
            aria-label="Reise wechseln"
            @click="openTripSwitch"
          >
            Reisen
          </button>
        </div>
        <div
          ref="mapHost"
          class="trip-map"
          :class="{ 'offline-map-hidden': offlineVisible }"
          aria-label="Karte der Reise"
        />
        <div
          v-if="offlineVisible"
          ref="offlineMapHost"
          class="trip-map offline-map-layer"
          aria-label="Gespeicherte Offline-Karte"
        />
        
        <section
          v-if="navigationState !== 'idle'"
          ref="navigationOverlay"
          class="navigation-map-overlay navigation-map-overlay--v2"
          :class="{ 'navigation-map-overlay--preview': isRoutePreview }"
          :aria-label="isRoutePreview ? 'Routenvorschau' : 'Aktive Navigation'"
          role="region"
        >
          <div class="navigation-map-overlay__topline">
            <div><small>{{ isRoutePreview ? 'Route vom aktuellen Standort' : (navigationIsDirect ? 'Direktnavigation' : 'Navigation') + ' · Stopp ' + (navigationTargetIndex + 1) + '/' + navigationStops.length }}</small><strong>{{ navigationTarget?.name || 'Nächster Stopp' }}</strong></div>
            <div class="navigation-map-overlay__topbuttons">
              <button
                v-if="navigationState === 'active'"
                type="button"
                aria-label="Navigation pausieren"
                title="Pausieren"
                @click="pauseDayNavigationV3"
              >
                ⏸
              </button>
              <button
                v-else-if="navigationState === 'paused'"
                type="button"
                aria-label="Navigation fortsetzen"
                title="Fortsetzen"
                @click="resumeDayNavigationV3"
              >
                ▶
              </button>
              <button
                type="button"
                :aria-expanded="navigationDetailsOpen"
                v-if="!navigationIsDirect"
                aria-label="Navigationsdetails anzeigen"
                @click="navigationDetailsOpen = !navigationDetailsOpen"
              >
                <svg
                  class="navigation-control-icon"
                  viewBox="0 0 24 24"
                  width="21"
                  height="21"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                ><path :d="navigationDetailsOpen ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'" /></svg>
              </button>
              <button v-if="isRoutePreview" type="button" aria-label="Route zentrieren" title="Route zentrieren"
                :disabled="navigationDistance === null || navigationRouting" @click="showNavigationMapMode('overview')">⌖</button>
              <button
                type="button"
                :aria-label="isRoutePreview ? 'Route schließen' : 'Navigation beenden'"
                :title="isRoutePreview ? 'Route schließen' : 'Beenden'"
                @click="stopDayNavigationV3"
              >
                ✕
              </button>
            </div>
          </div>
          <button v-if="navigationTarget?.activity && trips.canEditContent" type="button" class="activity-navigation-complete"
            :disabled="!canToggleActivityCompletion(navigationTarget.activity)"
            :title="activityCompletionUnavailable(navigationTarget.activity)"
            @click="toggleActivityCompleted(navigationTarget.activity)">
            ✓ Aktivität abschließen
          </button>
          <p v-if="activityCompletionError" class="activity-completion-error" role="alert">{{ activityCompletionError }}</p>
          <div class="navigation-map-overlay__guidance">
            <span
              class="navigation-map-overlay__maneuver"
              aria-hidden="true"
            >↱</span>
            <div><strong>{{ isRoutePreview ? (navigationPreviewLoading ? 'Standort wird ermittelt …' : navigationRouting ? 'Route wird berechnet …' : navigationDistance !== null ? 'Aktueller Standort → Ziel' : 'Route noch nicht verfügbar') : navigationRouteUsesTransit && navigationCurrentTransitStep ? (navigationTransitPhase + ': ' + navigationTransitInstruction) : (navigationCurrentInstruction?.text || (navigationRouting ? 'Route wird berechnet …' : 'Dem Routenverlauf folgen')) }}</strong><small v-if="navigationDistance !== null && navigationRemainingDuration !== null">{{ legDistance(navigationRemainingDistance ?? navigationDistance) }} · {{ legDuration(navigationRemainingDuration) }} · Ankunft ca. {{ navigationArrivalForecast?.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) }} Uhr</small></div>
          </div>
          <div
            v-if="navigationScheduleStatus"
            class="navigation-schedule-status"
            :class="{ 'navigation-schedule-status--late': navigationScheduleStatus.warning }"
            role="status"
          >
            <span>{{ navigationScheduleStatus.warning ? '⚠' : '◷' }} {{ navigationScheduleStatus.label }}</span>
            <small>Geplanter Beginn: {{ navigationTarget?.start_time?.slice(0, 5) }} Uhr</small>
          </div>
          <div
            v-if="navigationDownstreamRisks.length"
            class="navigation-day-risks"
            role="status"
          >
            <strong>⚠ Mögliche Auswirkungen auf spätere Stopps</strong>
            <div
              v-for="risk in navigationDownstreamRisks.slice(0, 3)"
              :key="risk.id"
            >
              {{ risk.name }} ({{ risk.planned }} Uhr): bis zu {{ risk.delayMinutes }} Min. später
            </div>
            <small>Schätzung anhand der geplanten Zeitfenster, ohne neue Routenberechnung.</small>
          </div>
          <p
            v-if="navigationMessage"
            role="status"
          >
            {{ navigationMessage }}
          </p>
          <div
            v-if="navigationConnectionWarning"
            class="navigation-connection-warning"
            role="status"
          >
            {{ navigationConnectionWarning }}
          </div>
          <div
            v-if="navigationRouteUsesTransit && navigationState === 'active'"
            class="navigation-connection-actions"
          >
            <button
              type="button"
              :disabled="navigationRouting"
              @click="refreshNavigationConnection"
            >
              ↻ Verbindung aktualisieren
            </button>
          </div>
          <button v-if="navigationIsDirect" type="button" class="direct-directions-button"
            :aria-expanded="navigationDetailsOpen" @click="navigationDetailsOpen = !navigationDetailsOpen">
            {{ navigationDetailsOpen ? 'Wegbeschreibung schließen' : 'Wegbeschreibung öffnen' }}
          </button>
          <div
            v-if="navigationDetailsOpen"
            class="navigation-map-overlay__details"
            aria-label="Wegbeschreibung"
            role="region"
          >
            <div
              v-if="navigationTransitItinerary.length"
              class="navigation-transit-cards"
            >
              <article
                v-for="(step, index) in navigationTransitItinerary"
                :key="index"
              >
                <strong>{{ step.type === 'transit' ? '🚉' : '🚶' }} {{ step.label }} {{ isRoutePreview ? '' : index === navigationCurrentTransitIndex ? '· Aktuell' : index < navigationCurrentTransitIndex ? '· Erledigt' : '' }}</strong>
                <span>{{ step.description }}</span><small v-if="step.type === 'walk' && step.nextTransitStop">Nächster Einstieg: {{ step.nextTransitStop }}</small><small v-if="step.time">{{ step.time }}</small><TransitLiveHint
                  v-if="!isRoutePreview && step.liveConnection && index >= navigationCurrentTransitIndex"
                  :connection="step.liveConnection"
                  :country="destinationCountry"
                  :trip-preview="todayPreview"
                  :context-key="JSON.stringify([auth.user?.id, trips.currentTrip?.id, selectedDay, navigationTarget?.id, 'navigation'])"
                />
              </article>
            </div>
            <div
              v-else-if="navigationTransitSteps.length"
              class="navigation-transit-cards"
            >
              <article
                v-for="(step, index) in navigationTransitSteps"
                :key="index"
              >
                <strong>🚉 {{ step.line }} {{ step.direction ? 'Richtung ' + step.direction : '' }}</strong><small>{{ step.time }}</small><span>{{ step.from }} → {{ step.to }}</span>
              </article>
            </div>
            <ol v-else-if="navigationInstructions.length">
              <li v-for="(step, index) in navigationInstructions" :key="index"
                :class="{ 'navigation-direction-current': !isRoutePreview && index === navigationInstructionIndex }">
                {{ step.text }} <small v-if="step.distance">· {{ legDistance(step.distance) }}</small>
              </li>
            </ol>
            <p v-else>{{ navigationRouting ? 'Wegbeschreibung wird geladen …' : 'Noch keine Wegbeschreibung verfügbar.' }}</p>
          </div>
          <div
            class="navigation-map-overlay__mode"
            role="group"
            aria-label="Verkehrsmittel für Navigation"
          >
            <button
              type="button"
              :aria-pressed="navigationTravelMode === 'walking'"
              :class="{ selected: navigationTravelMode === 'walking' }"
              @click="setNavigationTravelMode('walking')"
            >
              🚶 Fuß
            </button><button
              type="button"
              :aria-pressed="navigationTravelMode === 'transit'"
              :class="{ selected: navigationTravelMode === 'transit' }"
              @click="setNavigationTravelMode('transit')"
            >
              🚇 ÖPNV
            </button><button
              type="button"
              :aria-pressed="navigationTravelMode === 'auto'"
              :class="{ selected: navigationTravelMode === 'auto' }"
              @click="setNavigationTravelMode('auto')"
            >
              ✨ Kombi
            </button><button
              type="button"
              :aria-pressed="navigationTravelMode === 'driving'"
              :class="{ selected: navigationTravelMode === 'driving' }"
              @click="setNavigationTravelMode('driving')"
            >
              🚗 Auto
            </button>
          </div>
          <div v-if="isRoutePreview" class="direct-preview-actions">
            <button type="button" class="direct-preview-refresh" :disabled="navigationPreviewLoading || navigationRouting || !offlineNetworkOnline" @click="refreshDirectPreviewLocation">↻ Route aktualisieren</button>
            <button type="button" class="direct-preview-start" :disabled="navigationPreviewLoading || navigationRouting || navigationDistance === null || !offlineNetworkOnline || offlineVisible" @click="launchPreviewNavigation">Navigation starten</button>
          </div>
          <div v-else class="navigation-map-overlay__footer">
            <span class="navigation-map-overlay__gps" aria-label="GPS-Status">{{ gpsStatus }}</span>
            <button
              type="button"
              @click="toggleNavigationHeading"
            >
              {{ navigationHeadingUp ? '🧭 Richtung' : 'N Norden' }}
            </button>
            <button
              type="button"
              @click="showNavigationMapMode(navigationMapMode === 'follow' ? 'overview' : 'follow')"
            >
              <svg
                class="navigation-control-icon"
                viewBox="0 0 24 24"
                width="19"
                height="19"
                fill="none"
                stroke="currentColor"
                stroke-width="1.9"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              ><template v-if="navigationMapMode === 'follow'"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15M15 6v15" /></template><template v-else><circle
                cx="12"
                cy="12"
                r="7"
              /><circle
                cx="12"
                cy="12"
                r="2.5"
              /><path d="M12 1v4M12 19v4M1 12h4M19 12h4" /></template></svg> {{ navigationMapMode === 'follow' ? 'Route' : 'Position' }}
            </button>
            <button
              v-if="navigationArrived"
              type="button"
              @click="confirmNavigationArrivalV3"
            >
              {{ navigationIsDirect ? '✓ Beenden' : '✓ Weiter' }}
            </button>
            <button
              v-else-if="!navigationIsDirect"
              type="button"
              :disabled="navigationTargetIndex >= navigationStops.length - 1"
              @click="nextNavigationStopV3"
            >
              ⏭ Stopp
            </button>
          </div>
        </section>
        <span v-if="navigationState === 'idle' || isRoutePreview" id="map-gps-detail" class="map-gps-detail" aria-label="GPS-Status">{{ gpsStatus }}</span>
        <button
          type="button"
          class="map-location-fab"
          :class="{ 'map-location-fab--following': normalMapFollowing }"
          :disabled="locationLoading"
          :title="normalMapFollowing ? 'Standort wird verfolgt · ' + gpsStatus : 'Mein Standort · ' + gpsStatus"
          aria-label="Mein Standort"
          :aria-pressed="navigationState === 'idle' ? normalMapFollowing : undefined"
          :aria-describedby="navigationState === 'idle' || isRoutePreview ? 'map-gps-detail' : undefined"
          @click="centerOnCurrentLocation"
        >
          <span v-if="navigationState === 'idle' || isRoutePreview" class="map-location-fab__gps" :class="{ 'map-location-fab__gps--delayed': gpsDelayed }" aria-hidden="true"></span>
          <svg
            viewBox="0 0 24 24"
            width="24"
            height="24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          ><circle
            cx="12"
            cy="12"
            r="3"
          /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle
            cx="12"
            cy="12"
            r="7"
          /></svg>
        </button>
        <div
          v-if="navigationState === 'idle'"
          class="map-toolbar"
        >
          <button
            type="button"
            :title="'Karte auf ' + (trips.currentTrip?.destination || 'Reiseziel') + ' zentrieren'"
            @click="centerOnDestination"
          >
            <img
              v-if="destinationCrestUrl"
              :src="destinationCrestUrl"
              alt=""
              style="width:20px;height:20px;object-fit:contain;vertical-align:middle;margin-right:5px"
              @error="destinationCrestUrl = ''"
            ><span v-else>{{ countryFlag(destinationCountry) }} </span>{{ trips.currentTrip?.destination || 'Reiseziel' }}
          </button>
          <button v-if="nearbyMapActive" type="button" aria-label="Umgebungskarte schließen" @click="closeNearbyOverview(false)">📍 Nähe ({{ nearbySuggestions.length }}) ✕</button>
          <div v-else class="map-all-menu-wrap">
            <button
              type="button"
              :aria-expanded="mapAllMenuOpen"
              @click="mapAllMenuOpen = !mapAllMenuOpen"
            >
              📍 Alle ⌄
            </button><div
              v-if="mapAllMenuOpen"
              class="map-all-menu-v3"
            >
              <button
                type="button"
                @click="mapAllMenuOpen = false; showAllPlacesOnMap()"
              >
                Alle Orte anzeigen
              </button><button
                type="button"
                @click="mapAllMenuOpen = false; fitAllPlaces()"
              >
                Karte zentrieren
              </button><button
                type="button"
                @click="mapAllMenuOpen = false; selectedCategory = 'all'; unvisitedOnly = false; localOnly = false; searchQuery = ''; sortByDistance = false"
              >
                Filter zurücksetzen
              </button>
            </div>
          </div>
          <button
            type="button"
            v-if="trips.canEditContent"
            class="map-toolbar__add"
            @click="openAddPlace"
          >
            ＋ Ort
          </button>
        </div>
        <div
          v-if="activeActivity"
          class="place-popup"
          @click.stop
        >
          <button
            class="place-popup__close"
            type="button"
            @click="closePlacePopup"
          >
            ✕
          </button>
          <h3>🎟️ {{ activeActivity.name }}</h3>
          <p class="muted">
            {{ activeActivity.start_time?.slice(0,5) }}<template v-if="activeActivity.end_time">
              –{{ activeActivity.end_time.slice(0,5) }}
            </template> Uhr · {{ activeActivity.meeting_place_name }}
          </p>
          <p class="muted">
            {{ activeActivity.status === 'booked' ? '✓ Gebucht' : 'Geplant' }}<template v-if="activeActivity.completed"> · ✓ Abgeschlossen</template>
          </p>
          <button v-if="trips.canEditContent" type="button" class="popup-button popup-button--status activity-completion-popup"
            :disabled="!canToggleActivityCompletion(activeActivity)"
            :aria-pressed="Boolean(activeActivity.completed)"
            @click="toggleActivityCompleted(activeActivity)">
            {{ activeActivity.completed ? '✓ Abgeschlossen · Wieder öffnen' : '○ Als abgeschlossen markieren' }}
          </button>
          <small v-if="trips.canEditContent && activityCompletionUnavailable(activeActivity)" class="muted">{{ activityCompletionUnavailable(activeActivity) }}</small>
          <p v-if="activityCompletionError" class="activity-completion-error" role="alert">{{ activityCompletionError }}</p>
          <p v-if="activeActivity.address">
            {{ activeActivity.address }}
          </p>
          <p
            v-if="activeActivity.note"
            class="activity-popup-note"
          >
            {{ activeActivity.note }}
          </p>
          <a
            v-if="activeActivity.booking_url && /^https?:\/\//i.test(activeActivity.booking_url)"
            class="popup-button activity-popup-ticket"
            :href="activeActivity.booking_url"
            target="_blank"
            rel="noopener noreferrer"
          >🎟️ Buchung / Ticket öffnen ↗</a>
          <p
            v-if="!activityPosition"
            class="muted"
          >
            Für diesen Treffpunkt sind keine Kartenkoordinaten hinterlegt.
          </p>
        </div>
        <div
          v-if="activePlace"
          ref="placePopup"
          class="place-popup"
          :class="{ 'place-popup--editing': editingPlace }"
          @click.stop
        >
          <button
            class="place-popup__close"
            type="button"
            @click="closePlacePopup"
          >
            ✕
          </button>
          <template v-if="!editingPlace">
            <h3>{{ activePlace.name }}</h3>
            <p class="muted place-popup__meta">
              {{ label(activePlace.category || 'other') }}<template v-if="activePlace.is_local_tip">
                · ⭐ Local-Tipp
              </template><template v-if="activePlace.planned_order">
                · #{{ activePlace.planned_order }}
              </template>
            </p>
            <p
              v-if="activePlace.address"
              class="place-popup__address"
            >
              {{ activePlace.address }}
            </p>
            <p
              v-if="activePlaceDistance != null"
              class="place-popup__distance"
            >
              📍 {{ distanceLabel(activePlaceDistance) }}
            </p>
            <p v-if="activePlace.note">
              {{ activePlace.note }}
            </p>
            <div
              v-if="activePlace.opening_hours || activePlace.phone || activePlace.website"
              class="place-popup__details"
            >
              <div v-if="activePlace.opening_hours">
                🕒 {{ activePlace.opening_hours }}
              </div>
              <a
                v-if="activePlace.phone"
                :href="'tel:' + activePlace.phone.replace(/[^\\d+]/g, '')"
              >📞 {{ activePlace.phone }}</a>
              <a
                v-if="activePlace.website"
                :href="activePlace.website"
                target="_blank"
                rel="noopener"
              >🌐 Website öffnen</a>
            </div>
            <a
              class="popup-button popup-button--maps"
              :href="'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(activePlace.name + ' ' + (activePlace.address || ''))"
              target="_blank"
              rel="noopener"
            >Google Maps öffnen</a>
            <button type="button" class="popup-button direct-route-button"
              :disabled="!directNavigationAvailable || !validCoordinates(activePlace.latitude,activePlace.longitude)"
              @click="startDirectPlaceNavigation(activePlace)">↗ Route hierhin</button>
            <small v-if="!offlineNetworkOnline || offlineVisible" class="muted">Eine neue Route vom aktuellen Standort benötigt Internet.</small>
            <template v-if="activePlace.category === 'hotel'">
              <div class="place-popup__stay-summary">
                <strong>Aufenthalt</strong>
                <span v-if="validStayClock(activePlace.stay_checkin_time)">Check-in ab {{ activePlace.stay_checkin_time.slice(0,5) }} Uhr</span>
                <span v-if="validStayClock(activePlace.stay_checkout_time)">Check-out bis {{ activePlace.stay_checkout_time.slice(0,5) }} Uhr</span>
                <span v-if="activePlace.stay_from && activePlace.stay_until">{{ new Date(activePlace.stay_from + 'T12:00:00').toLocaleDateString('de-DE') }} – {{ new Date(activePlace.stay_until + 'T12:00:00').toLocaleDateString('de-DE') }}</span>
                <span
                  v-else
                  class="muted"
                >Noch kein Aufenthaltszeitraum festgelegt</span>
              </div>
            </template>
            <template v-else>
              <label>Reisetag<select v-model="popupDay" :disabled="!trips.canEditContent"><option value="">Noch offen</option><option
                v-for="day in tripDays"
                :key="day.id"
                :value="day.day_date"
              >{{ new Date(day.day_date + 'T12:00:00').toLocaleDateString('de-DE') }}</option></select></label>
              <div
                v-if="popupDay"
                class="place-popup__times"
              >
                <label>Von<span class="time-combo"><input
                  :value="manualTimeDraft.popupStart"
                  type="text"
                  inputmode="numeric"
                  placeholder="--:--"
                  :aria-invalid="manualTimeInvalid.popupStart"
                  :disabled="!trips.canEditContent"
                  aria-label="Beginn manuell eingeben"
                  @input="manualTimeDraft.popupStart = ($event.target as HTMLInputElement).value; manualTimeInvalid.popupStart = false"
                  @blur="!suppressManualTimeBlur && commitManualTime('popupStart', ($event.target as HTMLInputElement).value)"
                  @keydown.enter.prevent="commitManualTime('popupStart', ($event.target as HTMLInputElement).value)"
                ><button
                  type="button"
                  :disabled="!trips.canEditContent"
                  aria-label="Beginn über Uhr auswählen"
                  @pointerdown="suppressManualTimeBlur = true"
                  @click="openTimePicker"
                >◷</button><input
                  :value="popupStart"
                  :disabled="!trips.canEditContent"
                  type="time"
                  step="60"
                  tabindex="-1"
                  aria-hidden="true"
                  @change="commitPickerTime('popupStart', $event)"
                ></span></label>
                <label>Bis<span class="time-combo"><input
                  :value="manualTimeDraft.popupEnd"
                  type="text"
                  inputmode="numeric"
                  placeholder="--:--"
                  :aria-invalid="manualTimeInvalid.popupEnd"
                  :disabled="!trips.canEditContent"
                  aria-label="Ende manuell eingeben"
                  @input="manualTimeDraft.popupEnd = ($event.target as HTMLInputElement).value; manualTimeInvalid.popupEnd = false"
                  @blur="!suppressManualTimeBlur && commitManualTime('popupEnd', ($event.target as HTMLInputElement).value)"
                  @keydown.enter.prevent="commitManualTime('popupEnd', ($event.target as HTMLInputElement).value)"
                ><button
                  type="button"
                  :disabled="!trips.canEditContent"
                  aria-label="Ende über Uhr auswählen"
                  @pointerdown="suppressManualTimeBlur = true"
                  @click="openTimePicker"
                >◷</button><input
                  :value="popupEnd"
                  :disabled="!trips.canEditContent"
                  type="time"
                  step="60"
                  tabindex="-1"
                  aria-hidden="true"
                  @change="commitPickerTime('popupEnd', $event)"
                ></span></label>
              </div>
              <p v-if="manualTimeInvalid.popupStart || manualTimeInvalid.popupEnd" class="trip-error" role="alert">Bitte eine gültige Uhrzeit eingeben (z. B. 11:30). Die bisherige Zeit bleibt gespeichert.</p>
            </template>
            <div class="place-popup__actions">
              <p
                v-if="activePlace.category !== 'hotel' && trips.canEditContent"
                class="muted"
              >
                {{ planningSaving ? 'Speichert automatisch …' : 'Änderungen werden automatisch gespeichert' }}
              </p><p
                v-if="planningError"
                class="trip-error"
              >
                {{ planningError }}
              </p>
              <button
                v-if="activePlace.category !== 'hotel'"
                :disabled="!trips.canEditContent"
                class="popup-button popup-button--status"
                :class="{ 'popup-button--visited': activePlace.visited }"
                type="button"
                @click="toggleVisited"
              >
                <span class="popup-button__icon">{{ activePlace.visited ? '✓' : '○' }}</span><span>{{ activePlace.visited ? 'Besucht' : 'Als besucht markieren' }}</span>
              </button>
              <button
                v-if="trips.canEditContent"
                class="popup-button popup-button--edit"
                type="button"
                @click="editOriginalAddress = activePlace.address || ''; editingPlace = true"
              >
                <span class="popup-button__icon">✎</span><span>Bearbeiten</span>
              </button>
              <button
                v-if="trips.canEditContent"
                class="popup-button popup-button--danger"
                type="button"
                @click="removeActivePlace"
              >
                Aus Reise löschen
              </button>
            </div>
          </template>
          <template v-else>
            <h3>Ort bearbeiten</h3>
            <p v-if="planningError" class="trip-error" role="alert">{{ planningError }}</p>
            <label>Name<input v-model="activePlace.name"></label>
            <label>Adresse<input v-model="activePlace.address"></label>
            <label>Kategorie<select v-model="activePlace.category"><option
              v-for="category in placeCategories"
              :key="category"
              :value="category"
            >{{ label(category) }}</option></select></label>
            <div
              v-if="activePlace.category === 'hotel'"
              class="place-popup__times"
            >
              <label>Aufenthalt von<input
                v-model="activePlace.stay_from"
                type="date"
                :min="trips.currentTrip?.start_date"
                :max="trips.currentTrip?.end_date"
              ></label><label>Aufenthalt bis<input
                v-model="activePlace.stay_until"
                type="date"
                :min="activePlace.stay_from || trips.currentTrip?.start_date"
                :max="trips.currentTrip?.end_date"
              ></label>
              <small class="muted">Check-in- und Check-out-Uhrzeiten unter Mehr → Unterkünfte bearbeiten.</small>
            </div>
            <label>Notiz<textarea v-model="activePlace.note" /></label>
            <label class="place-popup__check"><input
              v-model="activePlace.is_local_tip"
              type="checkbox"
            > Local-Tipp</label>
            <button
              class="popup-button popup-button--primary"
              type="button"
              @click="savePlaceEdit"
            >
              Änderungen speichern
            </button>
            <button
              class="popup-button"
              type="button"
              @click="editingPlace = false"
            >
              Abbrechen
            </button>
          </template>
        </div>
      </section>
    </section>
    <div
      v-if="activityOpen"
      class="place-dialog-backdrop"
      @click.self="activityOpen = false"
    >
      <form
        class="place-dialog activity-form"
        role="dialog"
        aria-modal="true"
        aria-label="Aktivität hinzufügen"
        @submit.prevent="createActivity"
      >
        <h2>{{ editingActivityId ? "Aktivität bearbeiten" : "Aktivität hinzufügen" }}</h2>
        <label>Name<input
          v-model="activityName"
          required
        ></label>
        <label>Reisetag<select
          v-model="activityDayId"
          required
        ><option
          v-for="day in tripDays"
          :key="day.id"
          :value="day.id"
        >{{ day.day_date }}</option></select></label>
        <label>Beginn<span class="time-combo"><input
          :value="manualTimeDraft.activityStart"
          type="text"
          inputmode="numeric"
          placeholder="--:--"
          :aria-invalid="manualTimeInvalid.activityStart"
          required
          aria-label="Beginn manuell eingeben"
          @input="manualTimeDraft.activityStart = ($event.target as HTMLInputElement).value; manualTimeInvalid.activityStart = false"
          @blur="!suppressManualTimeBlur && commitManualTime('activityStart', ($event.target as HTMLInputElement).value)"
          @keydown.enter.prevent="commitManualTime('activityStart', ($event.target as HTMLInputElement).value)"
        ><button
          type="button"
          aria-label="Beginn über Uhr auswählen"
          @pointerdown="suppressManualTimeBlur = true"
          @click="openTimePicker"
        >◷</button><input
          :value="activityStart"
          type="time"
          step="60"
          tabindex="-1"
          aria-hidden="true"
          @change="commitPickerTime('activityStart', $event)"
        ></span></label>
        <p v-if="manualTimeInvalid.activityStart" class="trip-error" role="alert">Bitte eine gültige Uhrzeit eingeben (z. B. 11:30).</p>
        <label>Ende (optional)<input
          v-model="activityEnd"
          type="time"
          step="60"
        ></label>
        <label>Status<select v-model="activityStatus"><option value="planned">Geplant</option><option value="booked">Gebucht</option></select></label>
        <label>Notizen<textarea
          v-model="activityNote"
          rows="3"
          maxlength="800"
          placeholder="z. B. 15 Minuten vorher da sein"
        /></label>
        <label>Buchungs-/Ticket-Link<input
          v-model="activityBookingUrl"
          type="url"
          maxlength="1000"
          placeholder="https://…"
        ></label>
        <label>Treffpunkt über Google suchen<div
          ref="activityPlaceHost"
          class="google-place-host"
        /></label>
        <p
          v-if="activityPlaceError"
          class="muted"
        >
          {{ activityPlaceError }}
        </p>
        <p
          v-if="activityMeeting"
          class="muted"
        >
          Ausgewählt: {{ activityMeeting }}
        </p>
        <p
          v-if="activityAddress"
          class="muted"
        >
          {{ activityAddress }}
        </p>
        <p
          v-if="activityError"
          class="trip-error"
        >
          {{ activityError }}
        </p>
        <div class="place-dialog__actions">
          <button
            v-if="editingActivityId"
            type="button"
            :disabled="activitySaving"
            @click="deleteActivity"
          >
            Löschen
          </button><button
            type="button"
            @click="activityOpen = false"
          >
            Abbrechen
          </button><button
            type="submit"
            :disabled="activitySaving"
          >
            {{ activitySaving ? 'Speichern …' : 'Aktivität speichern' }}
          </button>
        </div>
      </form>
    </div>
    <div
      v-if="addPlaceOpen"
      class="place-dialog-backdrop"
      @click.self="addPlaceOpen = false"
    >
      <section
        class="place-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Ort hinzufügen"
      >
        <button
          class="place-dialog__close"
          type="button"
          @click="addPlaceOpen = false"
        >
          ✕
        </button>
        <p class="auth-card__eyebrow">
          Gemeinsame Reisedatenbank
        </p>
        <h2>Ort hinzufügen</h2>
        <label>Auf Google Maps suchen<div
          ref="addPlaceHost"
          class="google-place-host"
        /></label>
        <div class="place-dialog__divider">
          oder manuell eingeben
        </div>
        <label>Name<input
          v-model="addPlaceName"
          type="text"
        ></label>
        <label>Adresse<input
          v-model="addPlaceAddress"
          type="text"
        ></label>
        <label>Kategorie<select v-model="addPlaceCategory"><option
          v-for="category in placeCategories"
          :key="category"
          :value="category"
        >{{ label(category) }}</option></select></label>
        <div
          v-if="addPlaceCategory === 'hotel'"
          class="place-dialog__stay"
        >
          <label>Aufenthalt von<input
            v-model="addPlaceStayFrom"
            type="date"
            :min="trips.currentTrip?.start_date"
            :max="trips.currentTrip?.end_date"
          ></label><label>Aufenthalt bis<input
            v-model="addPlaceStayUntil"
            type="date"
            :min="addPlaceStayFrom || trips.currentTrip?.start_date"
            :max="trips.currentTrip?.end_date"
          ></label>
          <label>Check-in ab (optional)<input v-model="addPlaceCheckin" type="time"></label>
          <label>Check-out bis (optional)<input v-model="addPlaceCheckout" type="time"></label>
        </div>
        <label v-else>Reisetag<select v-model="addPlaceDay"><option value="">Noch offen</option><option
          v-for="day in tripDays"
          :key="day.id"
          :value="day.day_date"
        >{{ new Date(day.day_date + 'T12:00:00').toLocaleDateString('de-DE') }}</option></select></label>
        <label>Notiz<textarea v-model="addPlaceNote" /></label>
        <label class="place-dialog__check"><input
          v-model="addPlaceLocalTip"
          type="checkbox"
        > ⭐ Als Local-Tipp markieren</label>
        <p
          v-if="addPlaceMessage"
          :class="addPlaceDuplicateId ? 'place-dialog__duplicate' : 'muted'"
        >
          {{ addPlaceMessage }}
        </p>
        <div class="place-dialog__actions">
          <button
            type="button"
            @click="addPlaceOpen = false"
          >
            Abbrechen
          </button><button
            class="popup-button--primary"
            type="button"
            :disabled="addPlaceSaving"
            @click="saveNewPlace"
          >
            {{ addPlaceSaving ? 'Speichern …' : 'Ort speichern' }}
          </button>
        </div>
      </section>
    </div>
    <Teleport to="body">
      <div
        v-if="tripSwitchOpen"
        class="workspace-trip-switch-backdrop"
        @click.self="tripSwitchOpen=false"
        @keydown.esc="tripSwitchOpen=false"
      >
        <section
          class="workspace-trip-switch"
          role="dialog"
          aria-modal="true"
          aria-label="Reise wechseln"
        >
          <header>
            <h2>Reise wechseln</h2><button
              type="button"
              @click="tripSwitchOpen=false"
            >
              Schließen
            </button>
          </header>
          <p v-if="tripSwitchLoading">
            Reisen werden geladen …
          </p>
          <p
            v-if="tripSwitchError"
            role="alert"
          >
            {{ tripSwitchError }}
          </p>
          <p v-if="tripSwitchBlocked">
            Laufende Vorgänge bitte zuerst abwarten.
          </p>
          <div class="workspace-trip-switch-list">
            <button
              v-for="row in tripSwitchRows"
              :key="row.trip.id"
              type="button"
              :disabled="tripSwitchBlocked || (!row.snapshot && !tripSwitchOnline)"
              @click="switchWorkspaceTrip(row.trip)"
            >
              <strong>{{ row.trip.name }}{{ row.trip.id === trips.currentTrip?.id ? ' · Aktuell geöffnet' : '' }}</strong>
              <span>{{ row.trip.destination }} · {{ row.trip.start_date }} – {{ row.trip.end_date }}</span>
              <small>{{ row.snapshot ? 'Reisedaten offline gespeichert' : 'Keine Offline-Reisedaten' }} · {{ row.map ? 'Karte gespeichert' : 'Keine Offline-Karte' }}</small>
            </button>
          </div>
          <button
            type="button"
            :disabled="tripSwitchBlocked"
            @click="manageWorkspaceTrips"
          >
            Alle Reisen verwalten
          </button>
        </section>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.trip-header__trips-button{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 16px;border:1px solid #cbdad6;border-radius:11px;background:#fff;color:#245b53;font:700 .9rem Inter,ui-sans-serif,system-ui,sans-serif;box-shadow:0 2px 6px rgba(15,23,42,.06);cursor:pointer;transition:background .15s ease,border-color .15s ease}.trip-header__trips-button:hover{background:#edf7f4;border-color:#8fb9ae}.trip-header__trips-button:focus-visible{outline:3px solid #a6d4c8;outline-offset:2px}
.workspace-tabs{max-width:1400px;margin:0 auto 12px;display:flex;gap:8px}.workspace-tabs button{display:flex;align-items:center;justify-content:center;gap:7px;padding:10px 16px;border:1px solid #dce4e7;border-radius:12px;background:#fff;color:#26323d;cursor:pointer}.workspace-tabs .workspace-tabs__active{background:#2f625d;color:#fff;border-color:#2f625d}

:global(.v3-activity-pin){display:grid;place-items:center;min-width:32px;height:32px;padding:0 3px;border:3px solid #fff;border-radius:50%;background:#7c3aed;color:white;font:800 14px Inter,system-ui,sans-serif;box-shadow:0 2px 8px #0005;cursor:pointer}.day-plan-stop__edit{border:1px solid #dce5e2;border-radius:9px;background:white;color:#2f625d;min-width:36px;cursor:pointer}

.activity-form label{display:grid;gap:5px;margin:10px 0}.activity-form input,.activity-form select{width:100%;padding:9px;border:1px solid #ccd4dc;border-radius:8px;box-sizing:border-box}

.trip-workspace{min-height:100vh;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:24px;background:#f6f7f9}.trip-header{max-width:1400px;margin:0 auto 18px;display:flex;align-items:center;justify-content:space-between;gap:16px}.trip-header h1{margin:4px 0}.trip-header p{margin:0}.trip-map-layout{max-width:1400px;margin:auto;display:grid;grid-template-columns:minmax(300px,380px) 1fr;gap:16px;height:calc(100vh - 150px);min-height:560px}.places-panel,.map-panel{background:#fff;border:1px solid #dde2e8;border-radius:18px;overflow:hidden}.places-panel{padding:16px;overflow:auto}.places-panel__heading h2{margin:0 0 10px;display:flex;align-items:center;gap:8px}.count-badge{font-size:.72rem;color:#65717d;background:#f2f4f7;border:1px solid #e1e5ea;border-radius:999px;padding:3px 8px}.place-search{box-sizing:border-box;width:100%;padding:11px 12px;margin-bottom:10px;border:1px solid #d8dee6;border-radius:11px;background:#f8f9fb;color:inherit;font:inherit}.places-panel__toolbar{margin-bottom:12px;display:grid;gap:8px}.place-add-button,.place-sort-button{width:100%;padding:9px 10px;border:1px solid #d8dee6;border-radius:10px;background:#fff;color:#26323d;text-align:left;cursor:pointer}.place-add-button{background:#2f625d;color:#fff;border-color:#2f625d}.place-sort-button--active{background:#edf7f4;border-color:#b8d4ce;color:#245b53}.places-panel__toolbar select{box-sizing:border-box;width:100%;padding:9px 10px;border:1px solid #d8dee6;border-radius:10px;background:#fff}.trip-workspace button,.trip-workspace select{font:inherit}.trip-workspace button{font-weight:700}.place-row{width:100%;display:block;text-align:left;padding:10px 11px;margin:0 0 7px;background:#f8f9fb;border:1px solid #e1e5ea;border-radius:12px;color:inherit;cursor:pointer;transition:transform .12s ease,border-color .12s ease,background .12s ease}.place-row:hover{transform:translateY(-1px);border-color:#c7ced7;background:#fff}.place-row--active{border-color:#2f625d;background:#fff;box-shadow:0 0 0 2px rgba(47,98,93,.08)}.place-row__content{display:block;min-width:0}.place-row__title{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}.place-row strong{font-size:.9rem}.place-row small{display:block;overflow-wrap:anywhere}.place-row__meta{margin-top:4px;color:#65717d;font-size:.75rem}.place-row__note{margin-top:6px;color:#56616d;font-size:.75rem;line-height:1.35}.place-row .badge{margin:0;flex:0 0 auto;font-size:.68rem}.map-panel{position:relative}.map-toolbar{position:absolute;z-index:5;left:14px;top:14px;display:flex;gap:7px;flex-wrap:wrap}.map-toolbar button{padding:8px 10px;border:1px solid rgba(0,0,0,.12);border-radius:10px;background:rgba(255,255,255,.96);box-shadow:0 3px 12px rgba(0,0,0,.12);color:#26323d;cursor:pointer}.map-toolbar .map-toolbar__add{background:#2f625d;color:#fff;border-color:#2f625d}.trip-map{width:100%;height:100%;min-height:500px}.trip-error{max-width:1400px;margin:0 auto 16px;color:#a21d1d}.muted{color:#65717d}.mobile-sheet-handle,.mobile-panel-head,.map-mobile-actions{display:none}
:global(.v3-place-marker){position:relative;display:flex;align-items:center;justify-content:center;cursor:pointer;transform:translateY(-4px) scale(var(--marker-scale,1));transform-origin:50% 70%;isolation:isolate}
:global(.v3-place-marker__pin){position:relative;width:36px;height:36px;display:grid;place-items:center;border:3px solid #fff;border-radius:50%;background:var(--marker-color,#64748b);box-shadow:0 2px 7px rgba(15,23,42,.32);transition:transform .14s ease,box-shadow .14s ease}
:global(.v3-place-marker__icon){display:grid;place-items:center;width:20px;height:20px;color:#fff}
:global(.v3-place-marker__icon svg){width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
:global(.v3-place-marker__label){position:absolute;left:50%;top:44px;max-width:190px;padding:5px 8px;border:1px solid rgba(15,23,42,.12);border-radius:7px;background:rgba(255,255,255,.97);box-shadow:0 2px 8px rgba(15,23,42,.15);color:#172033;font:700 11px/1.2 Inter,ui-sans-serif,system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:0;pointer-events:none;transform:translateX(-50%)}

:global(.v3-place-marker--hotel .v3-place-marker__pin){width:40px;height:40px}

 :global(.v3-place-marker[data-opening='open'] .v3-place-marker__pin){outline:4px solid #16a34a;outline-offset:1px}
:global(.v3-place-marker[data-opening='closed'] .v3-place-marker__pin){outline:4px solid #dc2626;outline-offset:1px}
:global(.v3-place-marker[data-opening='unknown'] .v3-place-marker__pin){outline:3px solid #94a3b8;outline-offset:1px}
:global(.v3-place-marker__order),:global(.v3-place-marker__star){font-size:15px;font-weight:800;color:#fff}



:global(.v3-place-marker--selected){z-index:1100!important}
:global(.v3-place-marker--selected .v3-place-marker__pin){transform:scale(1.14);box-shadow:0 0 0 4px rgba(255,255,255,.95),0 4px 12px rgba(15,23,42,.42)}
:global(.v3-place-marker--selected .v3-place-marker__label){opacity:1}


:global(.v3-marker-cluster){min-width:38px;height:38px;padding:0 10px;border:3px solid rgba(255,255,255,.96);border-radius:999px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;background:#2f625d;color:#fff;font:700 14px/1 Inter,ui-sans-serif,system-ui,sans-serif;box-shadow:0 3px 10px rgba(15,23,42,.28);transform:translateY(-2px);user-select:none;cursor:pointer}
:global(.v3-map-info){font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:260px;line-height:1.4}
:global(.v3-map-info strong){display:block;margin-bottom:4px;font-size:15px}
.place-popup{position:absolute;z-index:8;right:18px;top:18px;width:min(360px,calc(100% - 36px));max-height:calc(100% - 36px);overflow:auto;box-sizing:border-box;padding:18px;border:1px solid #dce2e8;border-radius:14px;background:#fff;box-shadow:0 12px 34px rgba(15,23,42,.22)}.place-popup h3{margin:0 32px 5px 0}.place-popup__close{position:absolute;right:10px;top:10px;border:0;background:transparent}.place-popup label{display:grid;gap:5px;margin:10px 0;font-size:.82rem;font-weight:700}.place-popup input,.place-popup select,.place-popup textarea{box-sizing:border-box;width:100%;padding:8px;border:1px solid #ccd4dc;border-radius:8px;background:#fff}.place-popup textarea{min-height:72px;resize:vertical}.place-dialog__duplicate{margin:8px 0;padding:10px 12px;border:1px solid #e2a33a;border-radius:10px;background:#fff8e8;color:#7a4a00;font-weight:700}.place-popup__times,.place-dialog__stay{display:grid;grid-template-columns:1fr 1fr;gap:8px}.place-popup__stay-summary{display:grid;gap:4px;margin:12px 0;padding:10px 12px;border:1px solid #d8dee6;border-radius:10px;background:#f8f9fb;font-size:.82rem}.place-popup__stay-summary span{font-weight:600}.place-popup>button:not(.place-popup__close){margin:5px 5px 0 0}.place-popup__check{display:flex!important;grid-template-columns:none!important;align-items:center;gap:8px!important}.place-popup__check input{width:auto}.popup-button{min-height:42px;padding:9px 12px;margin:5px 5px 0 0;border:1px solid #cbd3db;border-radius:10px;background:#f7f8fa;color:#26323d;cursor:pointer}.popup-button--primary{border-color:#2f625d;background:#2f625d;color:#fff}.popup-button--danger{border-color:#efc5c5;background:#fff7f7;color:#a21d1d}.place-popup__close{border-radius:50%;cursor:pointer}.place-popup__actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:8px}.place-popup__actions .popup-button{width:100%;min-width:0;margin:0}.place-popup__actions .popup-button--primary,.place-popup__actions .popup-button--status{grid-column:1/-1}.popup-button--full{width:100%;margin-right:0}.popup-button--status,.popup-button--edit{display:flex;align-items:center;justify-content:flex-start;gap:7px;width:100%;margin-right:0;text-align:left;white-space:nowrap}.popup-button__icon{display:inline-flex;align-items:center;justify-content:center;flex:0 0 18px;font-size:1rem}.popup-button--visited{border-color:#b8d4ce;background:#edf7f4;color:#245b53;font-weight:700}.popup-button--edit{background:#fff}.place-popup__distance{color:#2f625d;font-weight:700}.place-popup__details{display:grid;gap:7px;margin:10px 0;padding-top:10px;border-top:1px solid #e4e7eb;font-size:.84rem;line-height:1.35}.place-popup__details a{color:#2f625d;font-weight:700;text-decoration:none}.place-popup__meta{margin-bottom:2px!important}.place-popup__address{margin-top:2px!important}.popup-button--maps{display:inline-flex;width:auto;box-sizing:border-box;align-items:center;justify-content:flex-start;text-align:left;font-weight:700;text-decoration:none;border-color:#cbd3db;background:#fff;color:#2f625d}
.today-route-controls{display:grid;gap:8px;margin:10px 0;padding:12px;border:1px solid #d8e3e0;border-radius:12px;background:#f4f8f7}.today-route-controls label{font-size:.82rem;font-weight:700}.today-route-controls select{width:100%;min-height:40px;padding:8px;border:1px solid #b9d3cc;border-radius:8px;background:#fff}.today-route-controls button:disabled{opacity:.65;cursor:wait}
.today-day-navigation{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;gap:10px;margin:10px 0;padding:10px;border:1px solid #d8e3e0;border-radius:12px;background:#f4f8f7}.today-day-navigation>div{display:grid;gap:3px;min-width:0;text-align:center}.today-day-navigation strong{font-weight:800;color:#245b53}.today-day-navigation span{font-size:.85rem;color:#53636a}.today-day-navigation button{width:44px;height:44px;border:1px solid #b9d3cc;border-radius:10px;background:#fff;color:#245b53;font-size:1.8rem;cursor:pointer}.today-day-navigation button:disabled{opacity:.3;cursor:not-allowed}
.day-plan-preview{display:grid;gap:8px;margin:10px 0;padding:12px;border:1px solid #d8e3e0;border-radius:12px;background:#f6faf9}.day-plan-stop{display:flex;align-items:stretch;gap:6px;border-radius:9px}.day-plan-stop--dragging{opacity:.18}.day-plan-ghost--out{opacity:0!important;transition:opacity 120ms ease}.day-plan-ghost{position:fixed;z-index:9999;pointer-events:none;opacity:.97;box-shadow:0 16px 35px #0003;border-radius:9px;background:white;display:flex;gap:6px}.day-plan-ghost .day-plan-stop__place{display:flex;align-items:center;gap:10px;text-align:left;border:1px solid #dce5e2;border-radius:9px;background:white;padding:9px}.day-plan-stop__handle{display:grid;place-items:center;min-width:38px;border:1px solid #dce5e2;border-radius:9px;background:#fff;cursor:grab;touch-action:none;user-select:none;font-size:23px;color:#526b66}.day-plan-stop__handle:active{cursor:grabbing}.day-plan-stop__place{flex:1;min-width:0}.day-plan-preview .day-plan-stop__place{display:flex;align-items:center;gap:10px;text-align:left;border:1px solid #dce5e2;border-radius:9px;background:white;padding:9px;cursor:pointer}.day-plan-preview .day-plan-stop__place small{display:block;color:#66746f;margin-top:3px}
.place-dialog-backdrop{position:fixed;z-index:50;inset:0;display:grid;place-items:center;padding:20px;background:rgba(15,23,42,.45)}.place-dialog{position:relative;width:min(520px,100%);max-height:calc(100dvh - 40px);overflow:auto;box-sizing:border-box;padding:22px;border-radius:18px;background:#fff;box-shadow:0 24px 70px rgba(15,23,42,.3)}.place-dialog h2{margin:4px 0 16px}.place-dialog>label{display:grid;gap:6px;margin:11px 0;font-size:.84rem;font-weight:700}.place-dialog input,.place-dialog select,.place-dialog textarea{box-sizing:border-box;width:100%;padding:9px;border:1px solid #ccd4dc;border-radius:9px;background:#fff;font:inherit}.place-dialog textarea{min-height:72px}.place-dialog__close{position:absolute;right:12px;top:12px;border:0;background:transparent;cursor:pointer}.place-dialog__check{display:flex!important;align-items:center;gap:8px!important}.place-dialog__check input{width:auto}.place-dialog__divider{text-align:center;color:#7a8590;font-size:.76rem;margin:12px 0}.google-place-host{margin-top:6px;min-height:44px;max-width:100%;overflow:visible}.google-place-host gmp-place-autocomplete{display:block;width:100%;max-width:100%;box-sizing:border-box}.place-dialog__actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}.place-dialog__actions button{min-height:40px;padding:8px 12px;border:1px solid #cbd3db;border-radius:10px;background:#fff;cursor:pointer}.place-dialog__actions .popup-button--primary{background:#2f625d;color:#fff;border-color:#2f625d}
@media(max-width:760px){.place-dialog-backdrop{padding:12px}.place-dialog{width:calc(100vw - 24px);max-width:none;padding:18px;overflow-x:visible}.place-dialog>*{min-width:0;max-width:100%;box-sizing:border-box}.google-place-host{display:block;width:100%;max-width:100%;min-width:0;overflow:visible;contain:inline-size}.google-place-host gmp-place-autocomplete{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;overflow:visible!important}.google-place-host gmp-place-autocomplete::part(input){width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.trip-workspace{position:fixed;inset:0;padding:0;background:#fff;overflow:hidden;overscroll-behavior:none}.workspace-tabs{position:fixed;z-index:25;bottom:0;left:0;right:0;max-width:none;margin:0;gap:0;padding:7px 5px max(7px,env(safe-area-inset-bottom));background:#fff;box-shadow:0 -3px 14px #0002;display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.workspace-tabs button{border:0;border-radius:9px;padding:6px 2px;flex-direction:column;gap:2px;font-size:.73rem!important}.workspace-tabs button span{font-size:1.25rem}.workspace-tabs .workspace-tabs__active{background:#e8f2ef;color:#245b53}.places-panel{bottom:62px!important;top:12px!important;height:auto!important;max-height:none!important}.trip-header{display:none}.trip-map-layout{position:absolute;inset:0;display:block;height:auto;min-height:0;margin:0}.map-panel{position:absolute;inset:0;height:auto;border:0;border-radius:0;overflow:hidden}.trip-map{position:absolute;inset:0;width:100%;height:auto;min-height:0}.map-toolbar{top:12px;left:12px;right:12px;padding-right:90px}.map-toolbar button{font-size:.76rem;padding:7px 8px}.map-mobile-actions{display:flex;position:absolute;left:12px;right:12px;top:12px;z-index:8;gap:8px;pointer-events:none}.map-mobile-trips{margin-left:auto;position:relative;z-index:1;pointer-events:auto;touch-action:manipulation;cursor:pointer;min-height:42px}.map-mobile-actions button{border:1px solid rgba(0,0,0,.1);border-radius:12px;background:rgba(255,255,255,.96);padding:10px 13px;box-shadow:0 5px 18px rgba(0,0,0,.15);color:#172033}.map-mobile-actions span{margin-left:5px;color:#65717d}.places-panel{display:block;position:fixed;z-index:20;inset:12px 0 62px 0;width:100%;height:auto;max-height:none;box-sizing:border-box;border:0;border-radius:20px 20px 0 0;padding:12px 16px max(20px,env(safe-area-inset-bottom));background:#fff;box-shadow:0 -10px 34px rgba(0,0,0,.18);transform:translateY(105%);transition:transform .2s ease;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}.places-panel--open{transform:translateY(0)}.mobile-sheet-handle{display:block;width:42px;height:4px;margin:0 auto 12px;border-radius:999px;background:#d2d7dd}.mobile-panel-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;font-size:1.08rem}.mobile-close{border:0;background:transparent;font-size:1.15rem;padding:6px;color:#34404c}.places-panel__heading h2{font-size:1rem;margin-bottom:10px}.place-row{padding:10px}.place-popup{position:fixed;z-index:15;left:auto;right:12px;top:82px;bottom:auto;width:min(78vw,320px);max-height:min(52dvh,460px);padding:12px;overflow-y:auto;overscroll-behavior:contain;border-radius:14px}.place-popup--editing{width:min(90vw,390px);max-height:calc(100dvh - 170px)}.place-popup h3{font-size:1rem;line-height:1.2;margin-bottom:3px}.place-popup p{font-size:.82rem;line-height:1.3;margin:5px 0}.place-popup label{margin:9px 0 5px}.place-popup input,.place-popup select{min-height:38px;padding:7px 9px}.place-popup__times{gap:8px}.popup-button{min-height:38px;padding:7px 10px;font-size:.8rem}.place-popup__actions{grid-template-columns:1fr;gap:7px}.place-popup__actions .popup-button--primary,.place-popup__actions .popup-button--status,.place-popup__actions .popup-button--edit,.place-popup__actions .popup-button--danger{grid-column:1;width:100%;justify-content:flex-start;text-align:left;white-space:nowrap}.place-popup__actions .popup-button--primary{justify-content:center;text-align:center}.popup-button--status,.popup-button--edit{font-size:.78rem}.trip-error{position:fixed;z-index:30;left:12px;right:12px;top:12px;background:#fff;padding:10px;border-radius:10px}}
.offline-day-row { display: grid; grid-template-columns: 18px minmax(0,1fr) minmax(0, 44%); gap: 8px; align-items: center; padding: 8px 0; border-bottom: 1px solid #dce5e1; }
.offline-day-row small { display: block; overflow-wrap: anywhere; }
.offline-day-row > small { text-align: right; }
.offline-day-ok { color: #28734c; }
.offline-day-warn { color: #a15c12; }
</style>

<style scoped>
.today-mobility-picker { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; padding: 4px; background: #e8eeeb; border-radius: 12px; }
.today-mobility-picker button { min-width: 0; padding: 10px 4px; border: 1px solid transparent; border-radius: 9px; background: transparent; color: #314f4a; font: inherit; font-size: 0.88rem; font-weight: 650; cursor: pointer; }
.today-mobility-picker button.today-mobility-picker__active { background: #fff; border-color: #aac6bd; box-shadow: 0 1px 4px #244d4220; }
.today-leg { margin: 5px 0 12px 20px; padding-left: 12px; border-left: 2px solid #d4e0db; min-width: 0; }
.today-leg__details { min-width: 0; }
.day-plan-inline-transit { margin: 0; padding-left: 0; border-left: 0; }
.today-inline-leg { margin: 4px 0 10px 24px; }
.today-leg__summary { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 9px 10px; border: 1px solid #dce6e1; border-radius: 10px; background: #f5f8f6; list-style: none; }
.today-leg__details > summary { cursor: pointer; }
.today-leg__details > summary::-webkit-details-marker { display: none; }
.today-leg__icon { flex: 0 0 24px; text-align: center; font-size: 1.15rem; }
.today-leg__body { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; line-height: 1.4; }
.today-leg__body strong { font-size: 0.92rem; }
.today-leg__body small { font-size: 0.8rem; color: #596c65; }
.today-leg__expand { flex: 0 0 auto; font-size: 0.75rem; color: #38675b; white-space: nowrap; }
.today-leg__details[open] .today-leg__expand span { display: inline-block; transform: rotate(180deg); }
.today-leg__connections { padding: 8px 9px 4px; }
.today-leg__connection { display: flex; flex-direction: column; gap: 5px; padding: 10px 3px; border-bottom: 1px solid #e0e9e5; overflow-wrap: anywhere; line-height: 1.4; }
.today-leg__connection:last-child { border-bottom: 0; }
.today-leg__connection strong { font-size: 0.87rem; }
.today-leg__connection small { font-size: 0.79rem; color: #556a63; }
</style>

<style scoped>
.today-transit-refresh { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.today-transit-refresh button { padding:8px 12px; border:1px solid #a6c8bf; background:white; border-radius:8px; font:inherit; cursor:pointer; }
.today-transit-refresh button:disabled { opacity:.6; cursor:wait; }
.today-transit-refresh small { color:#596c65; }
.today-transit-warning { margin:4px 0 8px; padding:8px; border-radius:8px; background:#fff3db; color:#78551b; font-size:.8rem; }
.today-transit-maplink { display:inline-block; margin:9px 0; font-size:.84rem; color:#2563eb; overflow-wrap:anywhere; }
</style>

<style scoped>
.today-navigation-v3 { display:grid; gap:8px; margin:10px 0; padding:12px; border:1px solid #b9d3cc; border-radius:12px; background:#f5faf8; }
.today-navigation-v3 p { margin:0; font-size:.87rem; }
.saved-navigation-banner { position:relative; z-index:30; margin:8px auto; max-width:1376px; box-sizing:border-box; }
@media (max-width:760px) {
  .saved-navigation-banner { position:fixed; top:max(12px,env(safe-area-inset-top)); left:12px; right:12px; margin:0; max-height:calc(100dvh - 92px); overflow:auto; box-shadow:0 6px 24px #0003; }
}
.today-navigation-v3__actions { display:flex; gap:7px; flex-wrap:wrap; }
.today-navigation-v3__actions button { padding:9px 11px; border:1px solid #b9d3cc; border-radius:8px; background:white; font:inherit; cursor:pointer; }
.today-navigation-v3__actions button:disabled { opacity:.5; cursor:not-allowed; }
</style>

<style scoped>
.today-navigation-v3__arrival { padding:10px; border:1px solid #90c3a6; border-radius:10px; background:#e9f7ee; }
.today-navigation-v3__arrival button { margin-top:8px; padding:9px 12px; border-radius:8px; border:1px solid #82b89d; background:white; cursor:pointer; }
</style>

<style scoped>
.navigation-map-overlay { position:absolute; z-index:24; left:12px; right:12px; bottom:88px; max-width:480px; margin:0 auto; padding:12px 14px; background:rgba(255,255,255,.97); border:1px solid #c7d9d3; border-radius:15px; box-shadow:0 4px 18px #0003; color:#233b35; }
.navigation-map-overlay__headline { display:flex; flex-direction:column; gap:3px; font-size:.82rem; }
.navigation-map-overlay__headline strong { font-size:1rem; overflow-wrap:anywhere; }
.navigation-map-overlay p { margin:6px 0; font-size:.82rem; }
.navigation-map-overlay__actions { display:flex; flex-wrap:wrap; gap:7px; margin-top:9px; }
.navigation-map-overlay__actions button { font:inherit; font-size:.8rem; border:1px solid #b8cdc6; background:#f6faf8; border-radius:8px; padding:8px 10px; cursor:pointer; }
.navigation-map-overlay__actions button:disabled { opacity:.5; cursor:not-allowed; }
@media (min-width: 768px) { .navigation-map-overlay { bottom:22px; } }
</style>

<style scoped>
.navigation-map-overlay { top: max(12px, env(safe-area-inset-top)); bottom:auto; left:50%; right:auto; transform:translateX(-50%); width:calc(100% - 24px); max-width:520px; box-sizing:border-box; padding:12px; z-index:24; }
.navigation-map-overlay__headline { text-align:center; gap:2px; }
.navigation-map-overlay__headline strong { font-size:1.08rem; }
.navigation-map-overlay > p { text-align:center; font-size:.85rem; }
.navigation-map-overlay__actions { justify-content:center; }
.navigation-map-overlay__actions button { padding:8px 9px; }
@media (min-width:768px) { .navigation-map-overlay { top:16px; bottom:auto; } }
</style>

<style scoped>
.navigation-map-overlay__orientation { display:flex; justify-content:center; gap:6px; margin-top:8px; }
.navigation-map-overlay__orientation button { border:1px solid #b8cdc6; background:#fff; border-radius:8px; padding:7px 12px; font:inherit; font-size:.8rem; }
.navigation-map-overlay__orientation button.selected { background:#dcefe8; border-color:#568a7c; font-weight:700; }
.navigation-map-overlay .navigation-map-overlay__hint { font-size:.72rem; color:#63736d; }
</style>

<style scoped>
.navigation-map-overlay__compact-actions { display:flex; justify-content:center; gap:8px; margin-top:9px; }
.navigation-map-overlay__compact-actions button { flex:1; max-width:190px; border:1px solid #b8cdc6; background:#f6faf8; border-radius:8px; padding:8px 10px; font:inherit; font-size:.84rem; cursor:pointer; }
.navigation-map-overlay__details { margin-top:8px; padding-top:7px; border-top:1px solid #e1e9e5; }
.navigation-map-overlay__details p { font-size:.77rem; color:#5b6f67; }
</style>

<style scoped>
.trip-navigation-position { width:44px; height:44px; border:3px solid white; border-radius:50%; background:#1478ef; box-shadow:0 2px 10px #0006; display:flex; justify-content:center; align-items:center; box-sizing:border-box; }
.trip-navigation-position__arrow { color:white; font-size:27px; line-height:1; transform-origin:center; text-shadow:0 1px 2px #123b7a; }
.navigation-map-overlay__next { font-weight:600; }
.navigation-map-overlay__details { max-height:180px; overflow:auto; text-align:left; }
.navigation-map-overlay__details ol { padding-left:22px; margin:7px 0 0; font-size:.82rem; }
.navigation-map-overlay__details li { margin:5px 0; }
.direct-route-button { width:100%; background:#2f625d; color:#fff; border-color:#2f625d; margin:4px 0; }
.direct-route-button:disabled { opacity:.5; cursor:not-allowed; }
.direct-directions-button { width:100%; border:1px solid #b8cdc6; border-radius:8px; background:#fff; color:#245b53; padding:7px; margin-top:6px; font:inherit; font-size:.84rem; cursor:pointer; }
.navigation-direction-current { font-weight:700; color:#245b53; }
.navigation-map-overlay--preview { display:flex; flex-direction:column; max-height:46%; overflow:auto; overscroll-behavior:contain; }
.navigation-map-overlay--preview > * { flex-shrink:0; }
.navigation-map-overlay--preview .navigation-map-overlay__details { order:1; flex-shrink:1; min-height:40px; max-height:min(140px,18dvh); }
.navigation-map-overlay--preview .navigation-map-overlay__guidance { gap:8px; }
@media (max-width:767px) {
  .navigation-map-overlay--v2.navigation-map-overlay--preview { padding:8px 10px; }
  .navigation-map-overlay--v2.navigation-map-overlay--preview .navigation-map-overlay__maneuver { min-width:32px; height:36px; font-size:1.2rem; }
  .navigation-map-overlay--preview .direct-preview-actions { margin-top:6px; gap:5px; }
  .navigation-map-overlay--preview .direct-preview-actions button { min-height:36px; padding:5px; font-size:.78rem; }
  .navigation-map-overlay--preview .direct-directions-button { padding:5px; }
}
.direct-preview-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
.direct-preview-actions button { flex:1; min-height:40px; padding:8px 10px; border-radius:8px; border:1px solid #b8cdc6; background:#fff; color:#245b53; font:inherit; font-weight:600; cursor:pointer; }
.direct-preview-actions .direct-preview-start { background:#2f625d; color:#fff; border-color:#2f625d; }
.direct-preview-actions button:disabled { opacity:.5; cursor:not-allowed; }
.navigation-map-overlay__actions { margin-top:8px; }
</style>

<style scoped>
.trip-navigation-position--idle { width:24px; height:24px; border:3px solid white; background:#1478ef; box-shadow:0 0 0 12px #1478ef25,0 2px 8px #0004; }
.trip-navigation-position--idle .trip-navigation-position__arrow { display:none; }
</style>

<style scoped>
.map-location-status { flex-basis:100%; width:fit-content; max-width:100%; background:#ffffffed; border-radius:8px; padding:5px 8px; color:#334b46; font-size:.7rem; box-shadow:0 2px 8px #0002; }
.map-toolbar button:disabled { opacity:.65; cursor:wait; }
</style>

<style scoped>
.map-location-fab { position:absolute; z-index:9; right:16px; bottom:95px; width:49px; height:49px; display:flex; align-items:center; justify-content:center; border:1px solid #d9e1df; border-radius:50%; background:#fff; color:#234a46; box-shadow:0 3px 14px #0003; cursor:pointer; }
.map-location-fab:disabled { opacity:.6; }
.navigation-map-overlay--v2 { text-align:left; padding:12px 14px; }
.navigation-map-overlay__topline { display:flex; justify-content:space-between; align-items:center; gap:10px; }
.navigation-map-overlay__topline > div:first-child { display:grid; gap:2px; min-width:0; }
.navigation-map-overlay__topline small { font-size:.72rem; color:#64756e; }
.navigation-map-overlay__topline strong { font-size:.96rem; overflow-wrap:anywhere; }
.navigation-map-overlay__topbuttons { display:flex; gap:5px; flex-shrink:0; }
.navigation-map-overlay__topbuttons button { border:1px solid #d3e0db; border-radius:8px; background:#f7faf9; padding:7px 10px; font:inherit; cursor:pointer; }
.navigation-map-overlay__guidance { display:flex; gap:12px; align-items:center; margin:9px 0 4px; }
.navigation-map-overlay__maneuver { font-size:2rem; color:#24635c; }
.navigation-map-overlay__guidance > div { display:grid; gap:5px; min-width:0; }
.navigation-map-overlay__guidance strong { font-size:.91rem; line-height:1.3; }
.navigation-map-overlay__guidance small { color:#556b64; font-size:.76rem; }
.navigation-map-overlay__footer { display:flex; flex-wrap:wrap; gap:6px; align-items:center; justify-content:space-between; margin-top:9px; border-top:1px solid #e1e9e5; padding-top:9px; }
.navigation-map-overlay__footer button { border:1px solid #c7d8d1; background:#f7faf9; border-radius:8px; padding:7px 9px; font:inherit; font-size:.75rem; cursor:pointer; }
.navigation-map-overlay__footer button:disabled { opacity:.45; }
.navigation-map-overlay__gps { font-size:.73rem; color:#536f63; }
@media (min-width:768px) { .map-location-fab { right:22px; bottom:22px; } }
</style>

<style scoped>
.navigation-map-overlay--v2 { border-radius:18px; box-shadow:0 6px 24px #0002; }
.navigation-map-overlay--v2 .navigation-map-overlay__topbuttons button { min-width:33px; padding:7px; }
.navigation-map-overlay--v2 .navigation-map-overlay__maneuver { display:grid; place-items:center; background:#edf4fd; border-radius:11px; min-width:45px; height:50px; font-size:1.6rem; }
.navigation-map-overlay--v2 .navigation-map-overlay__guidance { align-items:flex-start; }
.navigation-transit-cards { display:grid; gap:7px; margin-bottom:9px; }
.navigation-transit-cards article { display:flex; flex-direction:column; gap:3px; border-radius:10px; background:#eaf4f1; padding:9px 10px; font-size:.81rem; }
.navigation-transit-cards small { color:#5a6f67; }
</style>

<style scoped>
.map-location-fab { bottom:155px; }
@media (min-width:768px) { .map-location-fab { bottom:24px; } }
</style>

<style scoped>
.navigation-map-overlay__mode { display:flex; gap:6px; margin-top:8px; }
.navigation-map-overlay__mode button { flex:1; border:1px solid #ccd9d5; border-radius:8px; padding:7px 4px; background:#fff; font:inherit; font-size:.78rem; cursor:pointer; }
.navigation-map-overlay__mode button.selected { background:#dceee8; border-color:#498577; font-weight:700; }
</style>

<style scoped>
.navigation-control-icon { display:inline-block; vertical-align:middle; flex-shrink:0; }
</style>

<style scoped>
.navigation-connection-warning { margin-top: 7px; padding: 8px 10px; border-radius: 8px; background: #fff1d8; color: #694100; font-size: .82rem; }
.navigation-connection-actions { display: flex; justify-content: flex-end; margin-top: 5px; }
.navigation-connection-actions button { border: 0; background: transparent; color: inherit; text-decoration: underline; cursor: pointer; font: inherit; font-size: .8rem; padding: 4px; }
.navigation-connection-actions button:disabled { opacity: .5; cursor: wait; }
</style>

<style scoped>
.navigation-schedule-status { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 3px 10px; margin-top: 7px; padding: 8px 10px; border-radius: 8px; background: #e8f3ed; color: #1b5e3c; font-size: .83rem; }
.navigation-schedule-status--late { background: #fff1d8; color: #784300; }
.navigation-schedule-status small { font-size: .76rem; }
</style>

<style scoped>
.navigation-day-risks { display: grid; gap: 5px; margin-top: 7px; padding: 9px 10px; border-radius: 8px; background: #fff1d8; color: #784300; font-size: .82rem; }
.navigation-day-risks small { font-size: .74rem; opacity: .9; }
</style>

<style scoped>
.today-stop-forecast { display: block; margin-top: 5px; font-size: .78rem; font-weight: 600; color: #236548; }
.today-stop-forecast--late { color: #a44b18; }
</style>

<style scoped>
.today-stop-forecast--unknown { color: #70634b; font-weight: 400; }
</style>

<style scoped>
.today-feasibility { display: grid; gap: 5px; margin: 10px 0 15px; padding: 12px; border: 1px solid #c7d8d1; border-radius: 12px; background: #edf6f1; color: #254c3e; font-size: .85rem; }
.today-feasibility--tight, .today-feasibility--unknown { background: #fff7e8; border-color: #e8d8b7; color: #6c4c18; }
.today-feasibility--conflict { background: #fff0ec; border-color: #ecc4b7; color: #963f2a; }
.today-feasibility small { font-size: .74rem; opacity: .85; }
</style>

<style scoped>
.today-feasibility__reserve { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; font-size: .8rem; }
.today-feasibility__reserve select { border: 1px solid #c7d0cd; border-radius: 7px; background: white; color: #243c33; padding: 5px 7px; font: inherit; }
</style>

<style scoped>
.today-leg-buffer { margin: 4px 0 7px 24px; padding: 6px 9px; border-left: 3px solid #6c9d86; color: #285a43; background: #eef7f1; border-radius: 0 6px 6px 0; font-size: .77rem; font-weight: 600; }
.today-leg-buffer--tight { border-color: #d5a24c; color: #81530e; background: #fff8e8; }
.today-leg-buffer--conflict { border-color: #d36b54; color: #993d2d; background: #fff0ec; }
.today-leg-buffer--unknown { border-color: #a0a8ae; color: #5f666b; background: #f3f4f5; font-weight: 400; }
</style>

<style scoped>
.today-leg-buffer__recommendation { display: block; margin-top: 5px; line-height: 1.45; font-weight: 400; }
</style>

<style scoped>
.day-weather{margin:8px 0 12px;padding:12px;border:1px solid #dce7e2;border-radius:12px;background:#f6faf8}.day-weather strong{font-size:.86rem}.day-weather p{margin:6px 0 0}.day-weather__details{font-size:.9rem}
</style>

<style scoped>
.day-weather__hours{display:flex;gap:8px;overflow-x:auto;padding:10px 0 4px;scroll-snap-type:x proximity}.day-weather__hour{display:flex;flex:0 0 112px;flex-direction:column;gap:4px;padding:9px;border:1px solid #dce7e2;border-radius:10px;background:#fff;scroll-snap-align:start;font-size:.85rem}.day-weather__hour small{font-size:.72rem;color:#52645f}.place-popup__times input[inputmode="numeric"]{min-width:0;width:100%;box-sizing:border-box}
</style>

<style scoped>
.stop-weather{display:block;margin-top:4px;color:#356a60;font-weight:500;line-height:1.45}.stop-weather__detail{font-weight:400}@media(max-width:480px){.stop-weather__detail{display:block}}
</style>

<style scoped>
/* Preserve native clock picker while allowing taps on the numeric time area. */
.place-popup__times input[type="time"], input[type="time"][required]{min-height:42px;touch-action:manipulation;cursor:text}
</style>

<style scoped>
.manual-time-toggle{border:1px solid #ccd9d6;background:#fff;border-radius:8px;padding:7px 10px;cursor:pointer;color:#285b53;font-size:.8rem}.stop-weather{white-space:normal}
</style>

<style scoped>
.time-combo{display:flex;align-items:center;position:relative;border:1px solid #cbd5d1;border-radius:8px;background:#fff;overflow:hidden;min-height:40px}.time-combo>input[type="text"]{border:0!important;box-shadow:none!important;min-width:0;width:100%;flex:1;padding:9px 8px;font:inherit;background:transparent}.time-combo>button{border:0;background:transparent;padding:8px 12px;font-size:1.2rem;color:#425e58;cursor:pointer;flex:none;touch-action:manipulation}.time-combo>input[type="time"]{position:absolute;right:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none}
</style>

<style scoped>
.today-nearby{border:1px solid #d9e4e0;border-radius:14px;padding:14px;margin:12px 0;background:var(--surface,#fff);display:flex;flex-direction:column;gap:10px}
.today-nearby__heading{display:flex;flex-direction:column;gap:3px}.today-nearby__heading span{font-size:.85rem;opacity:.7}
.today-nearby__item{display:flex;justify-content:space-between;align-items:center;text-align:left;gap:12px;border:1px solid #dce5e1;border-radius:10px;background:transparent;padding:10px;cursor:pointer;width:100%}
.today-nearby__item>span{display:flex;flex-direction:column;gap:4px}.today-nearby__item>span:last-child{text-align:right;white-space:nowrap}.today-nearby__item small{font-size:.75rem;opacity:.75}
</style>

<style scoped>
.try-panel{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid #d9e4e0;border-radius:14px;margin-bottom:16px}
.try-panel__head{display:flex;align-items:start;justify-content:space-between;gap:8px}.try-panel__head p{margin:4px 0 0}.try-panel__head button,.try-panel__row button,.try-panel__actions button{border:1px solid #cbd7d2;border-radius:8px;background:transparent;padding:7px 10px;cursor:pointer}
.try-panel__progress{width:100%;height:8px;accent-color:#25665c}.try-panel__row{display:flex;gap:10px;align-items:center;border-bottom:1px solid #e4ebe8;padding:8px 0}.try-panel__row input{width:18px;height:18px}.try-panel__details{display:flex;flex:1;flex-direction:column;gap:3px;min-width:0}.try-panel__details small{opacity:.7}.try-panel__done{text-decoration:line-through;opacity:.6}.try-panel__form{display:flex;flex-direction:column;gap:10px;border-top:1px solid #e4ebe8;padding-top:12px}.try-panel__form label{display:flex;flex-direction:column;gap:4px}.try-panel__form input:not([type=checkbox]),.try-panel__form select,.try-panel__form textarea{border:1px solid #cbd7d2;border-radius:8px;padding:8px;max-width:100%}.try-panel__form .try-panel__checkbox{flex-direction:row;align-items:center}.try-panel__actions{display:flex;flex-wrap:wrap;gap:8px}
</style>

<style scoped>
.try-panel__toggle{display:flex;justify-content:space-between;align-items:center;width:100%;padding:2px 0;text-align:left;border:0;background:transparent;cursor:pointer;gap:12px}
.try-panel__toggle>span:first-child{display:flex;flex-direction:column;gap:5px}
.try-panel__toggle small{font-size:.8rem;opacity:.75;font-weight:400}
.try-panel__toggle>span:last-child{font-size:1.3rem}
.try-panel__content{display:flex;flex-direction:column;gap:10px}
.try-panel__add{align-self:flex-start;border:1px solid #cbd7d2;border-radius:8px;background:transparent;padding:7px 10px;cursor:pointer}
</style>

<style scoped>
.backup-export-panel{display:flex;flex-direction:column;gap:10px;margin-bottom:16px;padding:14px;border:1px solid #d9e4e0;border-radius:12px}
.backup-export-panel p{margin:0}
</style>

<style scoped>
.offline-map-hidden{visibility:hidden}
.offline-map-layer{position:absolute;inset:0;z-index:3}\n.map-panel:has(.offline-map-layer) .place-popup{z-index:10}
.offline-map-exit{position:absolute;top:12px;right:12px;z-index:5;border-radius:8px;padding:9px 12px;background:white;border:1px solid #cad6d2;cursor:pointer}
:deep(.offline-map-pin){background:transparent;border:0;font-size:23px;cursor:pointer}
</style>

<style scoped>
.today-visited-toggle{flex-shrink:0;align-self:center;border:1px solid #aabdb6;border-radius:999px;padding:7px 10px;background:#fff;color:#335f52;font:inherit;font-size:.78rem;font-weight:650;cursor:pointer;min-height:36px;white-space:nowrap}
.today-visited-toggle--active{background:#e0f2e9;border-color:#4d9778;color:#216345}
.today-visited-toggle:disabled{opacity:.5;cursor:wait}
</style>

<style scoped>
.day-plan-stop__mobility{display:flex;flex-direction:column;align-items:stretch;gap:7px;margin:5px 0 14px 0;padding:0 2px 0 48px;min-width:0;color:#42534e;font-size:13px}
.day-plan-stop__mobility>span{font-weight:600}
.day-plan-stop__mobility select{display:block;width:100%;max-width:100%;box-sizing:border-box;border:1px solid #d4dce0;border-radius:11px;background:#fff;color:#334155;font:inherit;font-size:14px;padding:11px 12px;cursor:pointer;min-height:44px}
.day-plan-stop__mobility select:disabled{opacity:.65}
@media(max-width:600px){.day-plan-stop__mobility{padding-left:42px}}
</style>

<style scoped>
.today-companion{display:grid;gap:13px;margin:12px 0;padding:14px;border:1px solid #d8e3e0;border-radius:14px;background:#fff}
.today-companion__head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.today-companion__head>span{font-size:12px;color:#64748b}
.today-companion__next{width:100%;text-align:left;display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0}
.today-companion__next>span:last-child{display:grid;gap:4px;min-width:0}
.today-companion__next small{color:#64748b}
.today-companion__actions{display:flex;gap:8px;flex-wrap:wrap}
.today-companion__actions button{flex:1;min-width:0}
.today-companion__timeline{display:grid;gap:5px}
.today-companion__item{display:flex;align-items:center;gap:8px;min-width:0}
.today-companion__check{flex:0 0 40px;min-height:40px;border-radius:10px}
.today-companion__stop{display:flex;align-items:center;gap:10px;flex:1;min-width:0;text-align:left;background:transparent;border:0;color:inherit;padding:8px 0}
.today-companion__stop small{flex:0 0 48px;color:#64748b}
.today-companion__stop span{overflow-wrap:anywhere}
.today-companion__visited{text-decoration:line-through;opacity:.6}
.today-companion__open-plan{width:100%}
.today-route-details>summary{cursor:pointer;font-weight:600;padding:5px 0}
</style>

<style scoped>
.day-plan-leg-info{display:flex;align-items:center;gap:10px;margin-top:10px;border-left:4px solid #2f625d;padding:9px 10px;background:#fff;border-radius:0 9px 9px 0;color:#334155}
.day-plan-leg-info>span:first-child{font-size:21px}
.day-plan-leg-info>span:last-child{display:grid;gap:3px;min-width:0}
.day-plan-leg-info small,.day-plan-leg-hint{color:#64748b;font-size:12px}
.day-plan-leg-hint{display:block;margin-top:8px}
</style>

<style scoped>
.today-companion{display:grid;gap:14px;margin:12px 0;padding:0;border:0;background:transparent}
.today-what-now-card,.today-progress-card{border:1px solid #dce5e0;border-radius:15px;background:#fff;padding:14px;display:grid;gap:11px;min-width:0}
.today-companion__head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap}
.today-companion__head>div{display:grid;gap:2px}
.today-companion__head>div>small,.today-companion__head>span{font-size:12px;color:#66776f}
.today-what-now-status{align-self:start;justify-self:start;border-radius:99px;background:#e9f4ef;color:#286252;font-size:12px;font-weight:650;padding:4px 9px}
.today-companion__next{display:flex;align-items:center;gap:11px;width:100%;text-align:left;background:#f8faf9;border:1px solid #dce5e0;border-radius:12px;padding:11px;color:inherit;min-width:0}
.today-companion__next-icon{flex:0 0 32px;font-size:23px;text-align:center}
.today-companion__next-info{display:grid;gap:4px;min-width:0;flex:1}
.today-companion__next-info strong{overflow-wrap:anywhere}
.today-companion__next-info small{color:#687871;font-size:12px}
.today-companion__actions{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:8px}
.today-companion__actions button{min-width:0;min-height:42px;padding:9px 11px;font:650 13px Inter,ui-sans-serif,system-ui,sans-serif;border:1px solid #b9d3cc;border-radius:11px;background:#fff;color:#245b53;box-shadow:none;cursor:pointer}
.today-companion__actions .today-companion__navigate{background:#2f625d;color:#fff;border-color:#2f625d}
.today-companion__complete{min-height:42px;width:100%;padding:9px 12px;border:1px solid #b9d3cc;border-radius:11px;background:#fff;color:#245b53;font:650 13px Inter,ui-sans-serif,system-ui,sans-serif;box-shadow:none;cursor:pointer}
.today-companion__location-hint{font-size:11px;color:#687871}
.today-progress-card__bar{width:100%;height:6px;accent-color:#2f625d}
.today-companion__timeline{display:grid;gap:0}
.today-companion__item{display:flex;align-items:center;gap:10px;min-height:46px;border-bottom:1px solid #e9eeeb;min-width:0}
.today-companion__check{flex:0 0 27px;width:27px;height:30px;min-height:30px;padding:0;border:0;box-shadow:none;background:transparent;color:#2f625d;font-size:21px;font-weight:400;border-radius:50%}
.today-companion__stop{display:grid;grid-template-columns:85px minmax(0,1fr);align-items:center;gap:8px;flex:1;min-width:0;padding:9px 0;text-align:left;background:transparent;border:0;color:inherit;box-shadow:none}
.today-companion__time{font-size:12px;color:#718078;font-weight:400;overflow-wrap:anywhere}
.today-companion__name{font-size:14px;font-weight:550;overflow-wrap:anywhere}
.today-companion__item--next .today-companion__name{color:#2f625d;font-weight:700}
.today-companion__item--visited .today-companion__name{text-decoration:line-through;opacity:.65}
.today-companion__open-plan{width:100%;min-height:40px;font-size:13px}
@media(max-width:380px){.today-companion__stop{grid-template-columns:72px minmax(0,1fr)}.today-companion__actions button{font-size:12px}}
</style>

<style scoped>
.today-day-check{display:grid;gap:7px;padding:13px;border:1px solid #d4e1dc;border-radius:13px;background:#f6faf8;font-size:13px;color:#2c5148}
.today-day-check--conflict{border-color:#e5b6b6;background:#fff5f4;color:#8b3434}
.today-day-check--tight{border-color:#e4d3a3;background:#fffbef;color:#76571d}
.today-day-check--unknown{background:#f8f9fa;color:#5d6873}
.today-day-check>button{justify-self:start;min-height:36px;padding:7px 12px;border:1px solid currentColor;border-radius:10px;background:#fff;color:inherit;font:inherit;cursor:pointer}
</style>

<style scoped>
.today-day-check__details{display:grid;gap:9px;margin-top:3px}
.today-day-check__item{display:grid;gap:5px;border-left:3px solid #b4c5c0;padding:8px 10px;background:#fff;border-radius:0 9px 9px 0;color:#334155;overflow-wrap:anywhere}
.today-day-check__item--conflict{border-left-color:#c85a5a}
.today-day-check__item--tight{border-left-color:#c59b3a}
.today-day-check__item>strong{font-size:13px}
.today-day-check__item>span{font-size:12px;line-height:1.5}
.today-day-check__item>small{font-size:12px;color:#52645e}
</style>

<style scoped>
.activity-form textarea{width:100%;padding:9px;border:1px solid #ccd4dc;border-radius:8px;box-sizing:border-box;font:inherit;resize:vertical}
</style>

<style scoped>
.activity-popup-note{white-space:pre-wrap;overflow-wrap:anywhere}
.activity-popup-ticket{display:flex;align-items:center;justify-content:center;margin-top:8px;min-height:40px;text-decoration:none;box-sizing:border-box}
</style>

<style scoped>
.day-plan-leg-comparison{display:block;font-size:12px;line-height:1.5;color:#52645e;white-space:normal;overflow-wrap:anywhere}

.today-what-now-status.today-what-now-status--info { color:#1d4ed8; background:#eff6ff; border-left:3px solid #3b82f6; padding:7px 10px; border-radius:6px; }
.today-what-now-status.today-what-now-status--warning { color:#92400e; background:#fffbeb; border-left:3px solid #d97706; padding:7px 10px; border-radius:6px; }
.today-what-now-status.today-what-now-status--urgent { color:#b91c1c; background:#fef2f2; border-left:3px solid #dc2626; padding:7px 10px; border-radius:6px; }
.map-all-menu-wrap { position: relative; }
.map-all-menu-v3 { position: absolute; top: calc(100% + 6px); right: 0; display: grid; gap: 4px; padding: 6px; width: max-content; max-width: 220px; background: white; border: 1px solid #d9e1df; border-radius: 12px; box-shadow: 0 4px 16px #0002; z-index: 20; }
.map-all-menu-v3 button { text-align: left; width: 100%; }
</style>

<style scoped>
.workspace-trip-switch-backdrop{position:fixed;inset:0;z-index:10000;background:#0006;display:grid;place-items:center;padding:16px}.workspace-trip-switch{background:var(--surface,#fff);color:#193d37;width:min(100%,480px);max-height:85dvh;overflow:auto;border-radius:16px;padding:18px;box-sizing:border-box;display:grid;gap:12px;box-shadow:0 12px 40px #0003}.workspace-trip-switch header{display:flex;align-items:center;justify-content:space-between;gap:12px}.workspace-trip-switch h2{margin:0;font-size:1.2rem}.workspace-trip-switch-list{display:grid;gap:8px}.workspace-trip-switch button{font:inherit;cursor:pointer;border:1px solid #cbdad6;border-radius:10px;padding:10px;background:#f4f8f7;color:#193d37}.workspace-trip-switch-list button{display:grid;text-align:left;gap:4px}.workspace-trip-switch-list small{font-size:.8rem}.workspace-trip-switch button:disabled{opacity:.5;cursor:not-allowed}
</style>

<style scoped>
.tools-workspace{display:grid;gap:12px;min-width:0;padding-bottom:12px}.tools-intro h2,.tools-intro p{margin:0}.tools-intro h2{font-size:19px}.tools-intro p{font-size:13px;margin-top:4px}.tools-workspace .backup-export-panel{margin:0;padding:14px;gap:10px;min-width:0;background:#fff}.tools-workspace h3{margin:0;font-size:16px;line-height:1.4}.tools-workspace p,.tools-workspace summary,.tools-workspace a{overflow-wrap:anywhere}.tools-workspace p{font-size:13px;line-height:1.5}.tools-workspace .place-sort-button{width:100%;min-height:44px;white-space:normal;text-align:center;line-height:1.35;font:inherit;font-size:14px;padding:10px 12px}.tools-workspace .tools-primary{background:#2f625d;color:white;border-color:#2f625d}.tools-workspace .tools-danger{color:#a32b2b;border-color:#e4c6c6}.tools-workspace button:disabled{opacity:.55;cursor:not-allowed}.tools-status{background:#f0f6f3;padding:10px;border-radius:8px}.tools-workspace summary{cursor:pointer;font-size:14px;padding:8px 0}.tools-workspace details[open] summary{margin-bottom:8px}.tools-workspace details p{margin:8px 0}.tools-workspace .offline-day-row{grid-template-columns:18px minmax(0,1fr) minmax(0,40%)}@media(max-width:600px){.tools-workspace{gap:10px}.tools-workspace .backup-export-panel{padding:12px}.tools-workspace .place-sort-button{min-height:46px}}
</style>

<style scoped>.version-link{font:inherit;color:#2f625d;text-decoration:underline;background:none;border:0;padding:0;cursor:pointer}</style>

<style scoped>
.trip-overview{display:grid;gap:8px;border:1px solid #dce5e1;border-radius:12px;padding:12px;margin:0 0 10px;background:#fff}.trip-overview summary{cursor:pointer;font-size:.86rem}.trip-overview__counts{display:flex;flex-wrap:wrap;gap:8px;font-size:.8rem;margin:10px 0}.trip-overview progress{width:100%;accent-color:#2f625d}.trip-overview__day{width:100%;display:flex;justify-content:space-between;align-items:center;text-align:left;border:1px solid #dce5e1;border-radius:9px;padding:9px;margin-top:6px;background:#fff;font:inherit;color:inherit;gap:8px}.trip-overview__day[aria-pressed=true]{background:#e8f2ef}.trip-overview__day small{display:block;font-size:.72rem;color:#596d65}
</style>

<style scoped>
.weather-current{border-bottom:1px solid #dce5e1;padding-bottom:8px;margin-bottom:8px}.weather-current p{margin:4px 0}.weather-periods{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:8px}.weather-periods>div{display:grid;gap:4px;background:#f4f7f6;border-radius:8px;padding:7px;min-width:0;font-size:.75rem}.weather-periods small{font-size:.7rem;overflow-wrap:anywhere}.today-hotel-row{display:flex;align-items:center;gap:8px}.today-hotel-row>.today-nearby__item{flex:1;min-width:0}.today-hotel-row>button:last-child{flex-shrink:0}
</style>

<style scoped>.planned-opening{display:block;font-size:.74rem;color:#596d65}.planned-opening--warning{color:#985c0d;font-weight:600}.planned-opening--open{color:#2f625d}</style>

<style scoped>
.more-menu-group{display:grid;gap:6px;min-width:0}.more-menu-group h3{margin:8px 0 2px;color:#596d65;font-size:.78rem;text-transform:uppercase;letter-spacing:.04em}
.more-menu-row{width:100%;display:flex;align-items:center;gap:10px;text-align:left;background:#fff;border:1px solid #dce5e1;border-radius:10px;padding:10px;box-sizing:border-box;color:#243b37;min-width:0;min-height:54px}
button.more-menu-row{cursor:pointer}button.more-menu-row:hover{background:#f0f6f3}button.more-menu-row:focus-visible,.more-back:focus-visible{outline:2px solid #2f625d;outline-offset:2px}
.more-menu-icon{display:grid;place-items:center;flex:0 0 32px;height:32px;border-radius:8px;background:#edf3f1;color:#2f625d;font-size:1.15rem}
.more-menu-copy{display:grid;gap:3px;flex:1;min-width:0;overflow-wrap:anywhere}.more-menu-copy small{color:#596d65;font-size:.76rem;line-height:1.35}
.more-menu-row--planned{background:#f8faf9;color:#65736e}.more-menu-row--planned>small{font-size:.69rem;color:#596d65;flex-shrink:0}
.more-section-head{display:grid;gap:10px}.more-back{justify-self:start;border:1px solid #dce5e1;background:#fff;border-radius:9px;padding:8px 12px;color:#2f625d;cursor:pointer;min-height:42px}
.more-trip-details{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 12px;margin:0;font-size:.86rem}.more-trip-details dt{color:#596d65}.more-trip-details dd{margin:0;overflow-wrap:anywhere}
.more-hotel-row{display:grid;gap:6px;border:1px solid #dce5e1;border-radius:9px;padding:10px;overflow-wrap:anywhere}.more-hotel-row small{color:#596d65}
</style>

<style scoped>
:global(.v3-activity-pin--completed){background:#64748b;opacity:.72}.activity-completion-toggle{min-width:36px;color:#2f625d}.activity-completion-toggle--active{background:#e8f2ef}.activity-completed-label{color:#2f625d;font-weight:600}.day-plan-stop--completed .day-plan-stop__place{opacity:.68}.activity-completion-error{color:#a22626;font-size:.86rem}.activity-completion-note{font-size:.82rem}.activity-completion-popup{width:100%;margin:8px 0}.activity-navigation-complete{width:100%;border:1px solid #b8cdc6;border-radius:9px;padding:8px;color:#245b53;background:#edf7f4;cursor:pointer}.activity-navigation-complete:disabled,.activity-completion-toggle:disabled,.activity-completion-popup:disabled{opacity:.5;cursor:not-allowed}
</style>

<style scoped>
/* Detailed GPS status remains available to assistive technology and in nearby places. */
.map-gps-detail { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
.map-location-fab--following { background:#e9f4f0; border-color:#81b1a3; color:#245d50; }
.map-location-fab__gps { position:absolute; top:2px; right:2px; width:11px; height:11px; box-sizing:border-box; border:2px solid #fff; border-radius:50%; background:#23965d; pointer-events:none; }
.map-location-fab__gps--delayed { background:#bc8622; }
</style>
