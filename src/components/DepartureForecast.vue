<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { TripPlace } from '../services/supabase/places'
import { getGoogleMaps, loadGoogleMaps } from '../services/google/maps'
import { defaultDepartureBuffer, departureForecast, forecastMinutes, forecastTime, localStayInstant } from '../utils/departureForecast'
import { validStayClock } from '../utils/hotelStays'
import { offsetLabel, type TripConnection } from '../utils/tripConnections'
import { validCoordinates } from '../utils/offlineRoutes'

type Point = { lat: number; lng: number }
type RouteMode = 'TRANSIT' | 'DRIVING' | 'WALKING'
type Leg = { steps?: Array<{ transitDetails?: { arrivalTime?: Date | string } }> }
type RouteResult = { durationMillis?: number; legs?: Leg[] }
type RouteLibrary = { Route?: { computeRoutes: (request: Record<string,unknown>) => Promise<{ routes?: RouteResult[] }> } }
const props = defineProps<{
  connection: TripConnection
  places: TripPlace[]
  stops: { id: string; name: string; start_time: string | null; end_time: string | null }[]
  currentLocation: Point | null
  online: boolean
  zone?: string
  clockTick: number
}>()
const row = computed(()=>props.connection)
const open = ref(false)
const source = ref<'route'|'manual'>('route')
const buffer = ref<string | number>(defaultDepartureBuffer[row.value.mode])
const reserve = ref<string | number>(15)
const manualMinutes = ref<string | number>('')
const mode = ref<RouteMode>('TRANSIT')
const validPlaces = computed(()=>props.places.filter(p=>validCoordinates(p.latitude,p.longitude)))
const departingHotels = computed(()=>validPlaces.value.filter(p=>p.category==='hotel'&&p.stay_until===row.value.departure_date))
const startId = ref(departingHotels.value.length===1 ? departingHotels.value[0]!.id : '')
const targetId = ref('address')
const address = ref(row.value.origin)
const startPlace = computed(()=>validPlaces.value.find(p=>p.id===startId.value))
const targetPlace = computed(()=>validPlaces.value.find(p=>p.id===targetId.value))
function point(place?: TripPlace): Point | null {
  return place && validCoordinates(place.latitude,place.longitude) ? {lat:Number(place.latitude),lng:Number(place.longitude)} : null
}
const startPoint = computed(()=>startId.value==='current' ? props.currentLocation : point(startPlace.value))
const routeResult = ref<{minutes:number;scheduledArrival:number|null;targetLabel:string}|null>(null)
const busy = ref(false)
const error = ref('')
let generation = 0
const minutes = computed(()=>source.value==='manual' ? forecastMinutes(manualMinutes.value,1440) : routeResult.value?.minutes ?? null)
const result = computed(()=>{
  const b=forecastMinutes(buffer.value,720), r=forecastMinutes(reserve.value,360)
  return b===null||r===null ? null : departureForecast(row.value,b,r,minutes.value,source.value==='route'?routeResult.value?.scheduledArrival:null)
})
const readyText = computed(()=>result.value ? forecastTime(result.value.readyBy,row.value.departure_offset) : '–')
const leaveText = computed(()=>result.value?.leaveBy == null ? '' : forecastTime(result.value.leaveBy,row.value.departure_offset))
const stateText = computed(()=>{
  void props.clockTick
  const leave=result.value?.leaveBy
  if (leave==null) return ''
  const now=Date.now()
  if (now>=result.value!.departure) return 'Geplanter Abfahrtszeitpunkt bereits vorbei'
  if (now>=leave) return 'Empfohlener Aufbruchzeitpunkt erreicht oder überschritten'
  return ''
})
const startHotel = computed(()=>startPlace.value?.category==='hotel' ? startPlace.value : null)
const checkoutDate = computed(()=>startHotel.value?.stay_until || null)
const checkoutClock = computed(()=>startHotel.value?.stay_checkout_time)
const checkinClock = computed(()=>startHotel.value?.stay_checkin_time)
const checkout = computed(()=>checkoutDate.value ? localStayInstant(checkoutDate.value,checkoutClock.value,props.zone) : null)
const checkin = computed(()=>startHotel.value?.stay_from ? localStayInstant(startHotel.value.stay_from,checkinClock.value,props.zone) : null)
const relevantCheckout = computed(()=>!!checkoutDate.value && checkoutDate.value<=row.value.departure_date)
const checkoutBy = computed(()=>{
  const leave=result.value?.leaveBy
  if (!relevantCheckout.value || checkout.value===null || leave==null || !props.zone) return ''
  return new Intl.DateTimeFormat('de-DE',{timeZone:props.zone,dateStyle:'short',timeStyle:'short'}).format(new Date(Math.min(checkout.value,leave)))+' Uhr'
})
const conflicts = computed(()=>{
  const leave=result.value?.leaveBy
  if(leave==null||!props.zone)return []
  return props.stops.filter(stop=>{
    const time=localStayInstant(row.value.departure_date,stop.end_time||stop.start_time,props.zone)
    return time!==null&&time>leave
  }).map(stop=>stop.name)
})
const inputKey = computed(()=>JSON.stringify([row.value.id,row.value.departure_date,row.value.departure_time,row.value.departure_offset,row.value.origin,row.value.mode,source.value,buffer.value,reserve.value,mode.value,startId.value,startPoint.value,targetId.value,point(targetPlace.value),address.value,props.online]))
watch(inputKey,()=>{++generation;busy.value=false;routeResult.value=null;error.value=''},{flush:'sync'})
watch(()=>row.value.mode, mode=>{buffer.value=defaultDepartureBuffer[mode]})
onUnmounted(()=>{++generation})
async function calculate() {
  const origin=startPoint.value, target=targetPlace.value, plan=result.value
  if (busy.value||!props.online||!origin||!plan||source.value!=='route'||(!target&&targetId.value!=='address'))return
  const myGeneration=++generation
  busy.value=true;error.value='';routeResult.value=null
  try {
    await loadGoogleMaps()
    let destination=point(target)
    let targetLabel=target?.name||''
    if (targetId.value==='address') {
      if(!address.value.trim())throw new Error('Bitte Flughafen, Bahnhof oder konkrete Adresse eingeben.')
      const answer=await new (getGoogleMaps().Geocoder)().geocode({address:address.value.trim()})
      const found=answer.results?.[0]
      const location=found?.geometry?.location
      if(!location||!found.formatted_address)throw new Error('Abfahrtsort konnte nicht eindeutig gefunden werden. Bitte einen gespeicherten Ort auswählen oder die Adresse präzisieren.')
      if(myGeneration!==generation)return
      targetLabel=found.formatted_address
      if(!window.confirm('Ist dies der richtige Abfahrtsort für deine Verbindung?\n'+targetLabel))return
      destination={lat:location.lat(),lng:location.lng()}
    }
    if(!destination||!validCoordinates(destination.lat,destination.lng))throw new Error('Abfahrtsort fehlt.')
    if(myGeneration!==generation)return
    if(mode.value==='TRANSIT'&&plan.routeTarget<=Date.now())throw new Error('Die gewünschte Ankunftszeit liegt in der Vergangenheit. Bitte eine manuelle Wegzeit eingeben.')
    const query:Record<string,unknown>={origin,destination,travelMode:mode.value,fields:['path','distanceMeters','durationMillis','legs']}
    if(mode.value==='TRANSIT'){
      query.arrivalTime=new Date(plan.routeTarget)
      query.transitPreference={allowedTransitModes:['BUS','SUBWAY','TRAIN','LIGHT_RAIL','RAIL'],routingPreference:'FEWER_TRANSFERS'}
    }
    const library=await getGoogleMaps().importLibrary('routes') as RouteLibrary
    if(!library.Route)throw new Error('Google Routes ist nicht verfügbar.')
    if(myGeneration!==generation)return
    const response=await library.Route.computeRoutes(query)
    if(myGeneration!==generation)return
    const route=response.routes?.[0]
    const duration=route?.durationMillis
    if(typeof duration!=='number'||!Number.isFinite(duration)||duration<0||duration>86400000)throw new Error('Keine passende Route für die gewählte Verbindung verfügbar. Bitte Wegzeit manuell eingeben.')
    const arrivals=(route?.legs||[]).flatMap(leg=>(leg.steps||[]).flatMap(step=>{
      const time=step.transitDetails?.arrivalTime
      const epoch=time ? new Date(time).getTime() : NaN
      return Number.isFinite(epoch)?[epoch]:[]
    }))
    const scheduledArrival=mode.value==='TRANSIT'&&arrivals.length?Math.max(...arrivals):null
    if(scheduledArrival!==null&&scheduledArrival>plan.routeTarget)throw new Error('Die ÖPNV-Verbindung erreicht den Abfahrtsort zu spät. Bitte eine frühere Verbindung oder andere Anfahrtsart wählen.')
    routeResult.value={minutes:Math.ceil(duration/60000),scheduledArrival,targetLabel}
  } catch(cause) {
    if(myGeneration===generation)error.value=cause instanceof Error?cause.message:'Route konnte nicht berechnet werden. Bitte manuelle Wegzeit eingeben.'
  } finally {if(myGeneration===generation)busy.value=false}
}
</script>
<template>
  <div class="departure-forecast" :data-departure-id="row.id">
    <button class="forecast-button forecast-toggle" type="button" :aria-expanded="open" @click="open=!open">Abreiseprognose {{ open ? '▴' : '▾' }}</button>
    <div v-if="open" class="forecast-content" aria-label="Abreiseprognose">
      <div class="forecast-result">
        <small>Spätestens vor Ort sein</small>
        <strong>{{ readyText }} <small>{{ offsetLabel(row.departure_offset) }}</small></strong>
        <template v-if="leaveText">
          <small>Empfohlener spätester Aufbruch</small>
          <strong class="forecast-leave">{{ leaveText }} <small>{{ offsetLabel(row.departure_offset) }}</small></strong>
          <small>{{ minutes }} Min. Anfahrt · {{ buffer }} Min. vor Abfahrt · {{ reserve }} Min. zusätzliche Reserve</small>
          <small v-if="routeResult && source==='route'">Route nach {{ routeResult.targetLabel }} · Schätzung, keine Garantie</small>
          <small v-else>Manuell angegebene Wegzeit · Schätzung</small>
          <small v-if="stateText" class="forecast-warning">{{ stateText }}</small>
        </template>
        <small v-else>Aufbruchzeit erst mit bekannter Anfahrtsdauer berechenbar.</small>
      </div>
      <label>Startpunkt<select v-model="startId"><option value="">Bitte auswählen (optional bei manueller Wegzeit)</option><option v-if="currentLocation" value="current">Aktueller Standort</option><option v-for="place in validPlaces" :key="place.id" :value="place.id">{{ place.name }}</option></select></label>
      <div v-if="startHotel" class="forecast-hotel">
        <small v-if="validStayClock(checkinClock)">Check-in ab {{ checkinClock.slice(0,5) }} Uhr (Ortszeit)</small>
        <small v-if="validStayClock(checkoutClock)">Check-out bis {{ checkoutClock.slice(0,5) }} Uhr (Ortszeit)</small>
        <small v-else>Check-out-Uhrzeit noch nicht hinterlegt.</small>
        <small v-if="checkoutBy"><strong>Check-out spätestens: {{ checkoutBy }}</strong> · Zeitzone des Reiseziels ({{ zone }})</small>
        <small v-if="relevantCheckout && checkout!==null && result?.leaveBy!=null && result.leaveBy > checkout" class="forecast-warning">Zimmerabgabe liegt vor dem Aufbruch. Gegebenenfalls Gepäckaufbewahrung einplanen.</small>
        <small v-if="relevantCheckout && checkout===null && validStayClock(checkoutClock)">Hotelzeitzone nicht eindeutig: Check-out separat prüfen.</small>
        <small v-if="checkin!==null && result?.leaveBy!=null && checkin>result.leaveBy" class="forecast-warning">Der Aufbruch liegt vor der hinterlegten Check-in-Zeit.</small>
      </div>
      <div class="forecast-fields">
        <label>Vor Abfahrt vor Ort (Min.)<input v-model="buffer" type="number" min="0" max="720" step="1"></label>
        <label>Zusätzliche Reserve (Min.)<input v-model="reserve" type="number" min="0" max="360" step="1"></label>
      </div>
      <small>Vorgaben sind anpassbare Planungswerte. Check-in-/Boardingfristen des Anbieters prüfen.</small>
      <label>Anfahrtsdauer<select v-model="source"><option value="route">Route berechnen</option><option value="manual">Manuell eingeben</option></select></label>
      <template v-if="source==='manual'">
        <label>Wegzeit in Minuten<input v-model="manualMinutes" type="number" min="0" max="1440" step="1" placeholder="z. B. 45"></label>
      </template>
      <template v-else>
        <label>Abfahrtsort<select v-model="targetId"><option value="">Bitte auswählen</option><option value="address">Adresse suchen und bestätigen</option><option v-for="place in validPlaces" :key="place.id" :value="place.id">{{ place.name }}</option></select></label>
        <label v-if="targetId==='address'">Adresse des Abfahrtsorts<input v-model="address" maxlength="250"></label>
        <label>Verkehrsmittel<select v-model="mode"><option value="TRANSIT">ÖPNV</option><option value="DRIVING">Auto</option><option value="WALKING">Zu Fuß</option></select></label>
        <button type="button" class="forecast-button forecast-primary" :disabled="busy || !online || !startPoint || !targetId || !result" @click="calculate">{{ busy ? 'Route wird berechnet …' : 'Anfahrt berechnen' }}</button>
        <small v-if="!online">Online-Verbindung für neue Routen erforderlich. Manuelle Wegzeit ist offline nutzbar.</small>
      </template>
      <small v-if="error" role="alert" class="forecast-warning">{{ error }}</small>
      <small v-if="!result" role="alert" class="forecast-warning">Bitte gültige Pufferzeiten angeben.</small>
      <div v-if="conflicts.length" class="forecast-warning"><strong>Tagesplanung prüfen</strong><small>Geplante Stopps nach dem empfohlenen Aufbruch: {{ conflicts.join(', ') }}</small></div>
    </div>
  </div>
</template>
<style scoped>
.departure-forecast,.forecast-content,.forecast-result,.forecast-hotel{display:grid;gap:8px;min-width:0}
.forecast-content{background:#f6f9f7;border:1px solid #dce5e1;border-radius:9px;padding:10px}
.forecast-result{background:white;border-radius:7px;padding:10px}
.forecast-result strong{font-size:.92rem;color:#243b37}
.forecast-result .forecast-leave{color:#2f625d;font-size:1.04rem}
.forecast-content small{display:block;color:#596d65;font-size:.76rem;overflow-wrap:anywhere;line-height:1.4}
.forecast-content .forecast-warning{display:grid;gap:3px;background:#fff3dc;color:#87530d;padding:7px;border-radius:6px;overflow-wrap:anywhere}
.forecast-warning small{color:#87530d}
.forecast-hotel{background:white;padding:8px;border-radius:7px}
.forecast-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.forecast-content label{font-size:.78rem;display:grid;gap:4px;min-width:0;font-weight:600;color:#243b37}
.forecast-content input,.forecast-content select{box-sizing:border-box;min-width:0;width:100%;font:inherit;border:1px solid #dce5e1;background:white;color:#243b37;border-radius:7px;padding:7px;min-height:40px}
.forecast-button{font:inherit;font-size:.84rem;min-height:42px;border-radius:8px;border:1px solid #dce5e1;background:white;color:#2f625d;cursor:pointer;padding:7px}
.forecast-primary{background:#2f625d;color:white}
.forecast-button:disabled{opacity:.55;cursor:not-allowed}
</style>
