import { Buffer } from 'node:buffer'
import { expect } from '@playwright/test'

export const appOrigin = 'http://127.0.0.1:4173'
export const apiOrigin = 'https://qa-supabase.invalid'
const user = {
  id: '00000000-0000-4000-8000-000000000001',
  aud: 'authenticated', role: 'authenticated', email: 'qa@example.invalid',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {},
  created_at: '2020-01-01T00:00:00Z',
}
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
function session() {
  const now = Math.floor(Date.now() / 1000)
  return {
    access_token: encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: user.id, aud: 'authenticated', role: 'authenticated', iat: now, exp: now + 3600 }) + '.fixture',
    token_type: 'bearer', expires_in: 3600, expires_at: now + 3600,
    refresh_token: 'qa-refresh-fixture', user,
  }
}
function initialTrips() {
  return [
    { id: 'owner-trip', name: 'QA London', destination: 'London', start_date: '2099-01-01', end_date: '2099-01-05', updated_at: null, role: 'owner' },
    { id: 'viewer-trip', name: 'QA Paris', destination: 'Paris', start_date: '2099-02-01', end_date: '2099-02-05', updated_at: null, role: 'viewer' },
    { id: 'past-trip', name: 'QA Berlin', destination: 'Berlin', start_date: '2000-01-01', end_date: '2000-01-05', updated_at: null, role: 'editor' },
  ]
}

// All external HTTP requests are intercepted. No real credentials or databases.
export async function installFixtures(context, rows = initialTrips(), workspace = false) {
  const calls = []
  const unexpected = []
  let serial = 0
  const days = [
    { id: 'day-one', trip_id: 'owner-trip', day_date: '2099-01-01', start_place_id: null, end_place_id: null },
    { id: 'day-two', trip_id: 'owner-trip', day_date: '2099-01-02', start_place_id: null, end_place_id: null },
  ]
  const seed = (id, name, category, extra = {}) => ({ id, name, category, address: name + ' London', latitude: 51.5, longitude: -0.12, note: null, website: null, phone: null, opening_hours: 'Täglich 09:00-18:00', google_place_id: null, is_local_tip: false, favorite: false, ...extra })
  const places = [seed('museum', 'QA Museum', 'culture'), seed('cafe', 'QA Café', 'cafe', { is_local_tip: true }), seed('tower', 'QA Tower', 'sight'), seed('hotel', 'QA Hotel', 'hotel')]
  const relation = (id, day, extra = {}) => ({ id: 'rel-' + id, place_id: id, trip_id: 'owner-trip', trip_day_id: day, visited: false, planned_order: null, planned_time: null, planned_end_time: null, stay_from: null, stay_until: null, stay_checkin_time: null, stay_checkout_time: null, travel_mode_to_next: null, ...extra })
  const relations = [relation('museum', 'day-one', { planned_order: 1 }), relation('cafe', null), relation('tower', 'day-two', { visited: true, planned_order: 1 }), relation('hotel', null, { stay_from: '2099-01-01', stay_until: '2099-01-05' })]
  const activities = []
  const connections = []
  const bookings = [], bookingFiles = [], bookingObjects = new Map()
  const tryItems = []
  if (workspace) await context.routeWebSocket('**/*', ws => ws.close())
  await context.addInitScript(() => {
    class Geocoder {
      async geocode(request) {
        if (request?.location) return { results: [{ formatted_address: 'QA Street 12, London', types: ['street_address'] }] }
        if (request?.address === 'QA Home Koblenz') return { results: [{ formatted_address: 'QA Home, Koblenz, Deutschland', geometry: { location: { lat: () => 50.35, lng: () => 7.59 } } }] }
        if (request?.address === 'QA Airport Frankfurt') return { results: [{ formatted_address: 'QA Airport, Frankfurt, Deutschland', geometry: { location: { lat: () => 50.04, lng: () => 8.57 } } }] }
        return { results: [{ geometry: { location: { lat: () => 51.5, lng: () => -0.12 } }, address_components: [{ types: ['country'], short_name: 'GB' }] }] }
      }
    }
    class Map {
      constructor(host, options) { this.host = host; this.zoom = options.zoom; this.center = options.center; window.__qaMapCenter = this.center; window.__qaMapZoom = this.zoom }
      addListener(event, handler) {
        if (event === 'click') window.__qaClickMapPoi = placeId => handler({ placeId, stop() {} })
        if (event === 'dragstart') window.__qaDragMap = center => { handler(); this.setCenter(center) }
        window.__qaZoomMap = zoom => this.setZoom(zoom)
        const timer = event === 'idle' ? setTimeout(handler, 0) : null
        return { remove() { if (timer !== null) clearTimeout(timer) } }
      }
      fitBounds(bounds, padding) { window.__qaLastMapFit = { points: bounds.points, padding } }
      panTo(center) { this.setCenter(center); window.__qaLastMapPan = center }
      panBy() {}
      setZoom(zoom) { this.zoom = zoom; window.__qaMapZoom = zoom }
      getZoom() { return this.zoom }
      setCenter(center) { this.center = center; window.__qaMapCenter = center }
      getCenter() { return this.center }
      setHeading(heading) { this.heading = heading }
      getHeading() { return this.heading || 0 }
      setTilt(tilt) { this.tilt = tilt }
      moveCamera(options) {
        if (options.center) this.setCenter(options.center)
        if (options.zoom !== undefined) this.setZoom(options.zoom)
        if (options.heading !== undefined) this.setHeading(options.heading)
        if (options.tilt !== undefined) this.setTilt(options.tilt)
      }
    }
    class AdvancedMarkerElement {
      constructor(options) { this.content = options.content; this.title = options.title; this.position = options.position; this.map = options.map }
      set position(value) { this.coords = value; if (this.title === 'Aktueller Standort') window.__qaPositionMarker = value }
      get position() { return this.coords }
      set map(value) {
        this.owner = value
        if (!this.content) return
        if (value) value.host.appendChild(this.content)
        else this.content.remove()
      }
      get map() { return this.owner }
      addEventListener(event, handler) { if (event === 'gmp-click') this.content?.addEventListener('click', handler) }
    }
    class InfoWindow {
      close() { this.element?.remove(); this.element = null }
      setPosition() {}
      setContent(content) { this.content = content }
      open({map}) {
        this.close()
        this.element = document.createElement('div')
        this.element.className = 'qa-google-info-window'
        if (this.content) this.element.append(this.content)
        map.host.appendChild(this.element)
      }
    }
    class LatLngBounds {
      constructor() { this.points = [] }
      extend(point) { this.points.push({ lat: typeof point.lat === 'function' ? point.lat() : point.lat, lng: typeof point.lng === 'function' ? point.lng() : point.lng }) }
    }
    class Polyline {
      constructor(options) { this.line = { color: options.strokeColor, path: options.path, origin: options.path[0], destination: options.path.at(-1), explicitGeometry: true } }
      setMap(map) {
        window.__qaActiveRouteLines ||= []
        window.__qaActiveRouteLines = window.__qaActiveRouteLines.filter(item => item !== this.line)
        if (map) window.__qaActiveRouteLines.push(this.line)
      }
    }
    class AutocompleteSessionToken {}
    class AutocompleteSuggestion {
      static async fetchAutocompleteSuggestions(request) {
        const input=request.input.toLowerCase()
        const entries=[
          {id:'qa-lhr-station',name:'Heathrow Terminals 2 & 3',address:'London, Vereinigtes Königreich',type:'train_station',lat:51.471,lng:-0.453},
          {id:'qa-lhr-airport',name:'Heathrow Flughafen',address:'London, Vereinigtes Königreich',type:'airport',lat:51.47,lng:-0.454},
          {id:'qa-paddington',name:'London Paddington',address:'London, Vereinigtes Königreich',type:'train_station',lat:51.516,lng:-0.177},
          {id:'qa-koblenz-hbf-auto',name:'Koblenz Hbf',address:'Koblenz, Deutschland',type:'train_station',lat:50.35,lng:7.59},
          {id:'qa-frankfurt-airport-auto',name:'Frankfurt Flughafen',address:'Frankfurt, Deutschland',type:'airport',lat:50.04,lng:8.57},
        ]
        return {suggestions:entries.filter(p=>p.name.toLowerCase().includes(input)&&(!request.includedPrimaryTypes||request.includedPrimaryTypes.includes(p.type))).map(p=>({placePrediction:{
          placeId:p.id,mainText:{toString:()=>p.name},secondaryText:{toString:()=>p.address},text:{toString:()=>p.name+', '+p.address},
          toPlace:()=>({id:p.id,formattedAddress:p.address,location:{lat:()=>p.lat,lng:()=>p.lng},async fetchFields(){}})
        }}))}
      }
    }
    class Place {
      static async searchByText(request) {
        const airport={id:'qa-airport',displayName:'QA Airport Frankfurt',formattedAddress:'Frankfurt, Deutschland',types:['airport'],location:{lat:()=>50.04,lng:()=>8.57}}
        const city={id:'qa-city',displayName:'Frankfurt am Main',formattedAddress:'Deutschland',types:['locality'],location:{lat:()=>50.11,lng:()=>8.68}}
        const station={id:'qa-station',displayName:'QA Frankfurt Fernbahnhof',formattedAddress:'Frankfurt Flughafen, Deutschland',types:['train_station'],location:{lat:()=>50.052,lng:()=>8.57}}
        const hbf={...station,id:'qa-hbf',displayName:'QA Frankfurt Hbf',location:{lat:()=>50.107,lng:()=>8.66}}
        if(request.textQuery.includes('Koblenz') && /Bahnhof|Hbf/i.test(request.textQuery))return {places:[{id:'qa-koblenz-city',displayName:'Koblenz',types:['locality'],location:{lat:()=>50.36,lng:()=>7.60}},{id:'qa-koblenz-hbf',displayName:'QA Koblenz Hbf',formattedAddress:'Koblenz, Deutschland',types:['train_station'],location:{lat:()=>50.35,lng:()=>7.58}}]}
        if(request.textQuery.includes('Bahnhof'))return {places:[city,station,hbf]}
        if(request.textQuery.includes('Frankfurt'))return {places:[city,airport]}
        return {places:[]}
      }
      static async searchNearby() {
        return { places: [{ id: 'qa-public-parking', displayName: 'QA Parkhaus', formattedAddress: 'QA Park Street 5, London', primaryType: 'parking', types: ['parking'], location: { lat: () => 51.5011, lng: () => -0.123 } }] }
      }
      constructor({ id }) {
        this.id = id
        this.displayName = 'QA Treffpunkt'
        this.formattedAddress = 'QA Street London'
        this.location = { lat: () => 51.501, lng: () => -0.121 }
        this.types = ['museum']
      }
      async fetchFields() {}
    }
    class PlaceAutocompleteElement {
      constructor() {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = 'QA Google-Treffpunkt auswählen'
        button.setAttribute('aria-label', 'QA Google-Treffpunkt auswählen')
        button.dataset.testid = 'qa-google-autocomplete'
        button.addEventListener('click', () => {
          const event = new Event('gmp-select')
          Object.defineProperty(event, 'placePrediction', { value: { toPlace: () => new Place({ id: 'qa-google-meeting' }) } })
          button.dispatchEvent(event)
        })
        return button
      }
    }
    window.google = { maps: { Geocoder, Map, InfoWindow, LatLngBounds, Polyline, marker: { AdvancedMarkerElement },
      async importLibrary(name) {
        if (name === 'marker') return { AdvancedMarkerElement }
        if (name === 'places') return { Place, PlaceAutocompleteElement, AutocompleteSessionToken, AutocompleteSuggestion }
        if (name === 'routes') return { Route: {
        async computeRoutes(request) {
          // Explicit deterministic scenario, enabled only by route tests.
          const durations = window.__qaRouteDurations
          if (!durations) return { routes: [] }
          const minutes = durations[request.travelMode]
          if (!Number.isFinite(minutes)) return { routes: [] }
          window.__qaRouteRequests = (window.__qaRouteRequests || 0) + 1
          window.__qaRouteRequestLog ||= []
          window.__qaRouteRequestLog.push({ origin: request.origin, destination: request.destination })
          window.__qaLastRouteMode = request.travelMode
          const path = window.__qaUseBentRoute ? [request.origin, { lat: () => 51.495, lng: () => -0.145 }, request.destination] : [request.origin, request.destination]
          return { routes: [{
            path,
            distanceMeters: request.travelMode === 'WALKING' ? 1200 : 1800,
            durationMillis: minutes * 60000,
            legs: window.__qaDirections ? [{ steps: [
              { distanceMeters: 500, navigationInstruction: { instructions: 'QA Geradeaus gehen' } },
              { distanceMeters: 700, navigationInstruction: { instructions: 'QA Rechts abbiegen' } },
            ] }] : [],
            createPolylines(options = {}) {
              if (window.__qaNoRouteHelper) return []
              const line = { color: options.polylineOptions?.strokeColor, origin: request.origin, destination: request.destination, mode: request.travelMode }
              window.__qaActiveRouteLines ||= []
              return [{ setMap(map) {
                window.__qaActiveRouteLines = window.__qaActiveRouteLines.filter(item => item !== line)
                if (map) window.__qaActiveRouteLines.push(line)
              } }]
            },
          }] }
        },
      } }
        return {}
      },
    } }
    // Clustering and real route geometry are deliberately not emulated in this suite.
    Object.defineProperty(window, 'markerClusterer', { configurable: true, get: () => undefined, set() {} })
  })
  await context.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === appOrigin) return route.continue()
    if (workspace && url.origin === 'https://api.open-meteo.com') {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({
        current: { time: '2099-01-01T10:00', temperature_2m: 7, apparent_temperature: 5, weather_code: 2, wind_speed_10m: 12 },
        daily: { time: ['2099-01-01'], weather_code: [2], temperature_2m_max: [9], temperature_2m_min: [3], precipitation_probability_max: [40] },
        hourly: { time: ['2099-01-01T09:00','2099-01-01T10:00','2099-01-01T13:00','2099-01-01T18:00'], temperature_2m: [6,7,9,4], apparent_temperature: [4,5,7,2], precipitation_probability: [20,30,40,10], weather_code: [2,2,3,1], wind_speed_10m: [10,12,12,8] },
      }) })
    }
    if (url.origin !== apiOrigin) return route.abort('blockedbyclient')
    const method = req.method()
    const path = url.pathname
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*',
    }
    const reply = (json, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(json) })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const body = req.postData() && !path.startsWith('/storage/v1/object/') ? req.postDataJSON() : null
    calls.push({ method, path, body, search: url.search })
    if (path === '/auth/v1/token' && method === 'POST') {
      if (url.searchParams.get('grant_type') === 'refresh_token' || (body?.email === user.email && body?.password === 'qa-password')) return reply(session())
      return reply({ code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
    }
    if (path === '/auth/v1/user' && method === 'GET') return reply(user)
    if (path === '/auth/v1/logout' && method === 'POST') return route.fulfill({ status: 204, headers: cors })
    if (path === '/auth/v1/recover' && method === 'POST') return reply({})
    if (method === 'GET' && path === '/rest/v1/trips') {
      const id = url.searchParams.get('id')
      const selected = rows.filter(row => !id || id === 'eq.' + row.id).map(({ role, ...row }) => { void role; return row })
      return req.headers().accept?.includes('object+json') ? selected.length === 1 ? reply(selected[0]) : reply({ message: 'Expected one trip' }, 406) : reply(selected)
    }
    if (method === 'GET' && path === '/rest/v1/trip_members') return reply(rows.map(row => ({ trip_id: row.id, role: row.role })))
    if (method === 'GET' && path === '/rest/v1/trip_user_preferences') return reply([])
    if (workspace) {
      // Private Storage fixture; no real backend access. Preserve binary content and use role/trip checks.
      const storagePrefix='/storage/v1/object/'
      if(path.startsWith(storagePrefix)){
        const suffix=path.slice(storagePrefix.length).replace(/^authenticated\//,'')
        const bucket='travel-booking-documents'
        const canEdit=tripId=>['owner','editor'].includes(rows.find(row=>row.id===tripId)?.role)
        const recordFor=key=>bookingFiles.find(file=>[file.trip_id,file.booking_id,file.id].join('/')===key)
        if(method==='DELETE'&&suffix===bucket){
          const prefixes=req.postDataJSON()?.prefixes||[]
          if(prefixes.some(key=>!recordFor(key)||!canEdit(recordFor(key).trip_id)))return reply({message:'Not allowed'},403)
          const removed=prefixes.filter(key=>bookingObjects.delete(key)).map(name=>({name}))
          return reply(removed)
        }
        if(!suffix.startsWith(bucket+'/'))return reply({message:'Unknown bucket'},404)
        const key=suffix.slice(bucket.length+1),record=recordFor(key)
        if(!record||!rows.some(row=>row.id===record.trip_id&&row.role))return reply({message:'Not allowed'},403)
        if(method==='POST'){
          if(!canEdit(record.trip_id))return reply({message:'Not allowed'},403)
          const raw=req.postDataBuffer(), signature=record.mime_type==='application/pdf'?Buffer.from('%PDF-'):Buffer.from([137,80,78,71,13,10,26,10])
          const offset=raw?.indexOf(signature)??-1
          if(offset<0||raw.length<offset+record.size_bytes)return reply({message:'Unexpected binary fixture'},400)
          bookingObjects.set(key,raw.subarray(offset,offset+record.size_bytes))
          return reply({Key:bucket+'/'+key,Id:record.id},201)
        }
        if(method==='GET'){
          const bytes=bookingObjects.get(key)
          if(!bytes)return reply({message:'Not found'},404)
          return route.fulfill({status:200,headers:cors,contentType:record.mime_type,body:bytes})
        }
        return reply({message:'Unsupported storage action'},405)
      }
      const tables = { places, trip_days: days, trip_places: relations, trip_activities: activities, trip_try_items: tryItems, trip_connections: connections, trip_bookings: bookings, trip_booking_files: bookingFiles }
      const table = tables[path.split('/').pop()]
      const matches = row => [...url.searchParams].every(([key, value]) => {
        if (value.startsWith('eq.')) return String(row[key]) === value.slice(3)
        if (value.startsWith('in.(')) return value.slice(4, -1).split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(row[key]))
        if (value.startsWith('not.in.(')) return !value.slice(8, -1).split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(row[key]))
        return true
      })
      const empty = () => route.fulfill({ status: 204, headers: cors })
      if (table) {
        if (method === 'GET') return reply(table.filter(matches))
        if (method === 'PATCH') {
          const selected = table.filter(matches)
          selected.forEach(row => Object.assign(row, body))
          if (req.headers().accept?.includes('object+json')) return selected.length === 1 ? reply(selected[0]) : reply({ message: 'Expected one row' }, 406)
          return req.headers().prefer?.includes('return=representation') ? reply(selected) : empty()
        }
        if (method === 'POST' && req.headers().prefer?.includes('resolution=merge-duplicates')) {
          const columns = (url.searchParams.get('on_conflict') || 'id').split(',')
          const batch = Array.isArray(body) ? body : [body]
          for (const row of batch) {
            const existing = table.find(item => columns.every(column => item[column] === row[column]))
            if (existing) Object.assign(existing, row)
            else table.push({ ...row })
          }
          return empty()
        }
        if (method === 'POST') {
          const inserted = { id: table === connections ? '00000000-0000-4000-8000-' + String(++serial).padStart(12,'0') : 'qa-row-' + (++serial), ...body }
          if (table === activities && inserted.completed === undefined) inserted.completed = false
          if (table === bookings || table === bookingFiles) inserted.created_at = '2026-12-18T00:00:00Z'
          if (table === relations) Object.assign(inserted, { visited: false, planned_time: null, planned_end_time: null })
          table.push(inserted)
          return req.headers().accept?.includes('object+json') ? reply(inserted, 201) : req.headers().prefer?.includes('return=representation') ? reply([inserted], 201) : empty()
        }
        if (method === 'DELETE') {
          for (let i = table.length - 1; i >= 0; i--) if (matches(table[i])) table.splice(i, 1)
          return empty()
        }
      }
      if (method === 'POST' && path === '/rest/v1/rpc/delete_place_from_trip') {
        const index = relations.findIndex(row => row.trip_id === body.p_trip_id && row.place_id === body.p_place_id)
        if (index >= 0) relations.splice(index, 1)
        return reply(null)
      }
      if (method === 'POST' && path === '/rest/v1/rpc/get_google_place_status') {
        const place = places.find(row => row.google_place_id === body.p_google_place_id)
        return reply({ exists: !!place, in_trip: !!place && relations.some(row => row.place_id === place.id && row.trip_id === body.p_trip_id), place_id: place?.id || null })
      }
      // Map generation is out of scope: reject locally, never create a real job.
      if (method === 'GET' && path === '/rest/v1/offline_map_jobs') return reply([])
      if (method === 'POST' && path === '/functions/v1/prepare-offline-map') return reply({ error: 'Offline map intentionally disabled in planning fixture' }, 503)
    }
    if (method === 'POST' && path === '/rest/v1/rpc/create_trip') {
      if (rows.some(row => row.name === body.p_name && row.destination === body.p_destination && row.start_date === body.p_start_date && row.end_date === body.p_end_date)) {
        return reply({ message: 'Diese Reise existiert bereits.', code: 'P0001', details: null, hint: null }, 400)
      }
      rows.push({ id: 'created-' + (++serial), name: body.p_name, destination: body.p_destination, start_date: body.p_start_date, end_date: body.p_end_date, updated_at: null, role: 'owner' })
      return reply(null)
    }
    if (method === 'POST' && path === '/rest/v1/rpc/update_trip') {
      const row = rows.find(row => row.id === body.p_trip_id && row.role === 'owner')
      if (!row) return reply({ message: 'Forbidden' }, 403)
      Object.assign(row, { name: body.p_name, destination: body.p_destination, start_date: body.p_start_date, end_date: body.p_end_date })
      return reply(null)
    }
    if (method === 'POST' && path === '/rest/v1/rpc/delete_trip') {
      const index = rows.findIndex(row => row.id === body.p_trip_id && row.role === 'owner')
      if (index < 0) return reply({ message: 'Forbidden' }, 403)
      rows.splice(index, 1)
      return reply(null)
    }
    unexpected.push(method + ' ' + path)
    return reply({ message: 'Unmocked QA request' }, 501)
  })
  return { calls, rows, unexpected, places, relations, days, activities, tryItems, connections, bookings, bookingFiles, bookingObjects }
}

export async function login(page) {
  await page.goto('/login')
  await page.getByLabel('E-Mail').fill(user.email)
  await page.getByLabel('Passwort', { exact: true }).fill('qa-password')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Meine Reisen' })).toBeVisible()
  await expect(page.getByText('QA London', { exact: true })).toBeVisible()
}
