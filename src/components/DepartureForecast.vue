<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { TripPlace } from '../services/supabase/places'
import { getGoogleMaps, getPlacesLibrary, loadGoogleMaps } from '../services/google/maps'
import { defaultDepartureBuffer, departureForecast, forecastMinutes, forecastTime, localStayInstant, precedingConnection, transferSlack, transportPlaceTypes, transportSearchQuery } from '../utils/departureForecast'
import { validStayClock } from '../utils/hotelStays'
import { connectionInstant, connectionLabels, offsetLabel, type TripConnection } from '../utils/tripConnections'
import { validCoordinates } from '../utils/offlineRoutes'

type Point = { lat: number; lng: number }
type ResolvedPlace = { point:Point; label:string; detail?:string }
type PlaceSelection = { starts:ResolvedPlace[]; targets:ResolvedPlace[] }
type RouteMode = 'TRANSIT' | 'DRIVING' | 'WALKING'
type Leg = { steps?: Array<{ transitDetails?: { arrivalTime?: Date | string } }> }
type RouteResult = { durationMillis?: number; legs?: Leg[] }
type RouteLibrary = { Route?: { computeRoutes: (request: Record<string,unknown>) => Promise<{ routes?: RouteResult[] }> } }
const props = defineProps<{
  connection: TripConnection
  connections: TripConnection[]
  places: TripPlace[]
  stops: { id: string; name: string; start_time: string | null; end_time: string | null }[]
  currentLocation: Point | null
  locationLoading: boolean
  locationStatus: string
  online: boolean
  zone?: string
  clockTick: number
}>()
const emit = defineEmits<{locate: []}>()
const row = computed(()=>props.connection)
const open = ref(false)
const advanced = ref(false)
const source = ref<'route'|'manual'>('route')
const buffer = ref<string | number>(defaultDepartureBuffer[row.value.mode])
const reserve = ref<string | number>(0)
const manualMinutes = ref<string | number>('')
const mode = ref<RouteMode>('TRANSIT')
const validPlaces = computed(()=>props.places.filter(p=>validCoordinates(p.latitude,p.longitude)))
const departingHotels = computed(()=>props.places.filter(p=>p.category==='hotel'&&p.stay_until===row.value.departure_date))
const suggestedHotel = computed(()=>row.value.direction!=='arrival'&&departingHotels.value.length===1 ? departingHotels.value[0] : undefined)
const hotelAddress = (hotel:TripPlace) => hotel.address?.trim() || hotel.name
const previous = computed(()=>precedingConnection(row.value,props.connections))
const initialAddress = computed(()=>suggestedHotel.value ? hotelAddress(suggestedHotel.value) : '')
const startId = ref<'address'|'current'>('address')
const startAddress = ref(initialAddress.value)
const addressKey = (value:string) => value.trim().replace(/\s+/g,' ').toLocaleLowerCase('de')
const usePrevious = ref(false)
let addressBeforePrevious = ''
const linkedPrevious = computed(()=>startId.value==='address' && usePrevious.value && previous.value && addressKey(startAddress.value)===addressKey(previous.value.destination) ? previous.value : undefined)
const startPlace = computed(()=>{
  if(linkedPrevious.value||startId.value!=='address'||row.value.direction==='arrival'||!startAddress.value.trim())return undefined
  const matching=departingHotels.value.filter(hotel=>addressKey(hotelAddress(hotel))===addressKey(startAddress.value))
  return matching.length===1?matching[0]:undefined
})
watch(initialAddress,(next,previous)=>{
  if(startAddress.value===previous)startAddress.value=next
})
function togglePrevious(event:Event){
  const checked=(event.target as HTMLInputElement).checked
  if(checked&&previous.value){
    addressBeforePrevious=startAddress.value
    startId.value='address';startAddress.value=previous.value.destination;usePrevious.value=true
  } else {
    usePrevious.value=false
    if(previous.value&&addressKey(startAddress.value)===addressKey(previous.value.destination))startAddress.value=addressBeforePrevious
  }
}
watch(startAddress,value=>{if(usePrevious.value&&previous.value&&addressKey(value)!==addressKey(previous.value.destination))usePrevious.value=false})
watch(()=>previous.value?.id,()=>{usePrevious.value=false})
const targetId = ref('address')
const address = ref(row.value.origin)
watch(()=>row.value.origin,(next,old)=>{if(address.value===old)address.value=next})
const targetPlace = computed(()=>validPlaces.value.find(p=>p.id===targetId.value))
function point(place?: TripPlace): Point | null {
  return place && validCoordinates(place.latitude,place.longitude) ? {lat:Number(place.latitude),lng:Number(place.longitude)} : null
}
const startPoint = computed(()=>startId.value==='current' ? props.currentLocation : point(startPlace.value))
const hasStart = computed(()=>startId.value==='address' ? Boolean(startAddress.value.trim()) : Boolean(startPoint.value) && !props.locationLoading)
const routeResult = ref<{minutes:number;scheduledArrival:number|null;targetLabel:string;startLabel:string}|null>(null)
const selection = ref<PlaceSelection|null>(null)
const startOption = ref('')
const targetOption = ref('')
const selectedStart = computed(()=>selection.value && startOption.value!=='' ? selection.value.starts[Number(startOption.value)] : undefined)
const selectedTarget = computed(()=>selection.value && targetOption.value!=='' ? selection.value.targets[Number(targetOption.value)] : undefined)
const previousArrival = computed(()=>linkedPrevious.value ? connectionInstant(linkedPrevious.value.arrival_date,linkedPrevious.value.arrival_time,linkedPrevious.value.arrival_offset) : null)
const busy = ref(false)
const error = ref('')
let generation = 0
const minutes = computed(()=>source.value==='manual' ? forecastMinutes(manualMinutes.value,1440) : routeResult.value?.minutes ?? null)
const result = computed(()=>{
  const b=forecastMinutes(buffer.value,720), r=forecastMinutes(reserve.value,360)
  return b===null||r===null ? null : departureForecast(row.value,b,r,minutes.value,source.value==='route'?routeResult.value?.scheduledArrival:null)
})
const readyText = computed(()=>result.value ? forecastTime(result.value.readyBy,row.value.departure_offset) : '–')
const totalBuffer = computed(()=>(forecastMinutes(buffer.value,720)??0)+(forecastMinutes(reserve.value,360)??0))
const targetDisplay = computed(()=>routeResult.value?.targetLabel || targetPlace.value?.name || address.value || row.value.origin)
const leaveText = computed(()=>result.value?.leaveBy == null ? '' : forecastTime(result.value.leaveBy,row.value.departure_offset))
const slack = computed(()=>linkedPrevious.value && result.value?.leaveBy!=null ? transferSlack(result.value.leaveBy,linkedPrevious.value) : null)
const stateText = computed(()=>{
  void props.clockTick
  const leave=result.value?.leaveBy
  if (leave==null) return ''
  const now=Date.now()
  if (now>=result.value!.departure) return 'Geplanter Abfahrtszeitpunkt bereits vorbei'
  if (now>=leave) return 'Empfohlener Aufbruchzeitpunkt erreicht oder überschritten'
  return ''
})
const startHotel = computed(()=>startPlace.value ?? null)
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
  // On inbound connections the today's agenda belongs to the destination, not the origin.
  if(leave==null||!props.zone||row.value.direction==='arrival')return []
  return props.stops.filter(stop=>{
    const time=localStayInstant(row.value.departure_date,stop.end_time||stop.start_time,props.zone)
    return time!==null&&time>leave
  }).map(stop=>stop.name)
})
const inputKey = computed(()=>JSON.stringify([row.value.id,row.value.departure_date,row.value.departure_time,row.value.departure_offset,row.value.origin,row.value.mode,row.value.direction,source.value,buffer.value,reserve.value,mode.value,startId.value,startId.value==='current'?Boolean(startPoint.value):startPoint.value,startId.value==='current'&&props.locationLoading,startAddress.value,targetId.value,point(targetPlace.value),address.value,props.online,linkedPrevious.value?.id,linkedPrevious.value?.mode,previousArrival.value]))
watch(inputKey,()=>{++generation;busy.value=false;routeResult.value=null;selection.value=null;startOption.value='';targetOption.value='';error.value=''},{flush:'sync'})
watch(()=>row.value.mode, mode=>{buffer.value=defaultDepartureBuffer[mode]})
onUnmounted(()=>{++generation})
function resolvedPoint(place?:TripPlace, fallback?:Point|null, label?:string):ResolvedPlace[] {
  const coordinates=fallback||point(place)
  return coordinates?[{point:coordinates,label:label||place?.name||''}]:[]
}
async function resolveAddress(value:string, label:string, travelMode?:TripConnection['mode']):Promise<ResolvedPlace[]> {
  if(!value.trim())throw new Error('Bitte '+label+' eingeben.')
  const types=travelMode?transportPlaceTypes[travelMode]:undefined
  if(types?.length&&travelMode){
    const {Place}=await getPlacesLibrary()
    if(!Place.searchByText)throw new Error('Verkehrsortsuche nicht verfügbar. Bitte einen gespeicherten Ort auswählen oder Wegzeit manuell eingeben.')
    const {places}=await Place.searchByText({textQuery:transportSearchQuery(value,travelMode),fields:['id','displayName','formattedAddress','location','types','primaryType'],...(types.length===1||travelMode==='flight'?{includedType:types[0],useStrictTypeFiltering:true}:{}),maxResultCount:10})
    const matches=places.flatMap(place=>{
      const location=place.location
      if(!location||!place.displayName||!types.some(type=>place.primaryType===type||place.types?.includes(type)))return []
      const point={lat:location.lat(),lng:location.lng()}
      return validCoordinates(point.lat,point.lng)?[{point,label:place.displayName,detail:place.formattedAddress}]:[]
    })
    if(!matches.length)throw new Error(label+' nicht als passender Verkehrsort gefunden. Bitte Bahnhof, Flughafen oder Haltestelle genauer benennen oder einen gespeicherten Ort auswählen.')
    return matches
  }
  const answer=await new (getGoogleMaps().Geocoder)().geocode({address:value.trim()})
  const matches=(answer.results||[]).flatMap(found=>{
    const location=found.geometry?.location
    if(!location||!found.formatted_address)return []
    const point={lat:location.lat(),lng:location.lng()}
    return validCoordinates(point.lat,point.lng)?[{point,label:found.formatted_address}]:[]
  }).slice(0,8)
  if(!matches.length)throw new Error(label+' konnte nicht gefunden werden. Bitte Adresse präzisieren.')
  return matches
}
async function calculate() {
  const plan=result.value,target=targetPlace.value
  const startSnapshot=startPoint.value ? {...startPoint.value} : null
  if(busy.value||!props.online||!hasStart.value||!plan||source.value!=='route'||(!target&&targetId.value!=='address'))return
  const myGeneration=++generation
  busy.value=true;error.value='';routeResult.value=null;selection.value=null
  try {
    await loadGoogleMaps()
    const starts=startSnapshot?resolvedPoint(startPlace.value,startSnapshot,startId.value==='current'?'Aktueller Standort':startPlace.value?.name):await resolveAddress(startAddress.value,'Startadresse',linkedPrevious.value?.mode)
    if(myGeneration!==generation)return
    const targets=target?resolvedPoint(target):await resolveAddress(address.value,'Abfahrtsort',row.value.mode)
    if(myGeneration!==generation)return
    if(!starts.length||!targets.length)throw new Error('Start- oder Abfahrtsort fehlt.')
    // Calculate directly for unique endpoints; ask only when the search yields several plausible places.
    if(starts.length>1||targets.length>1){
      selection.value={starts,targets}
      startOption.value=starts.length===1?'0':''
      targetOption.value=targets.length===1?'0':''
      return
    }
    await computeRoute(starts[0],targets[0],myGeneration)
  } catch(cause) {
    if(myGeneration===generation)error.value=cause instanceof Error?cause.message:'Route konnte nicht berechnet werden. Bitte manuelle Wegzeit eingeben.'
  } finally {if(myGeneration===generation)busy.value=false}
}
async function confirmSelection(){
  if(!selectedStart.value||!selectedTarget.value||busy.value)return
  const start=selectedStart.value,target=selectedTarget.value,myGeneration=++generation
  busy.value=true;error.value='';routeResult.value=null
  try {await computeRoute(start,target,myGeneration)}
  catch(cause){if(myGeneration===generation)error.value=cause instanceof Error?cause.message:'Route konnte nicht berechnet werden. Bitte manuelle Wegzeit eingeben.'}
  finally{if(myGeneration===generation)busy.value=false}
}
async function computeRoute(start:ResolvedPlace,target:ResolvedPlace,myGeneration:number){
    const plan=result.value
    if(!plan||myGeneration!==generation)return
    const origin=start.point,destination=target.point,startLabel=start.label,targetLabel=target.label
    // An identical confirmed point needs no route service call; buffers still apply.
    if(origin.lat===destination.lat&&origin.lng===destination.lng&&addressKey(startLabel)===addressKey(targetLabel)){routeResult.value={minutes:0,scheduledArrival:null,startLabel,targetLabel};selection.value=null;return}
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
    routeResult.value={minutes:Math.ceil(duration/60000),scheduledArrival,targetLabel,startLabel}
    selection.value=null
}
</script>
<template>
  <div class="departure-forecast" :data-departure-id="row.id">
    <button class="forecast-button forecast-toggle" type="button" :aria-expanded="open" @click="open=!open">Abreiseprognose {{ open ? '▴' : '▾' }}</button>
    <div v-if="open" class="forecast-content" aria-label="Abreiseprognose">
      <div class="forecast-result">
        <small>Reiseverbindung</small>
        <strong>{{ row.origin }} → {{ row.destination }}</strong>
        <template v-if="leaveText">
          <small>Empfohlener spätester Aufbruch</small>
          <strong class="forecast-leave">{{ leaveText }} <small>{{ offsetLabel(row.departure_offset) }}</small></strong>
          <small>{{ minutes }} Min. Anfahrt · {{ totalBuffer }} Min. Zeitpuffer</small>
          <small v-if="routeResult && source==='route'">Route nach {{ routeResult.targetLabel }} · Start: {{ routeResult.startLabel }}{{ startId==='current' ? ' bei Berechnung' : '' }} · Schätzung</small>
          <small v-else>Manuell angegebene Wegzeit · Schätzung</small>
        </template>
        <small>Spätestens vor Ort: {{ readyText }} ({{ offsetLabel(row.departure_offset) }})</small>
        <small v-if="stateText" class="forecast-warning">{{ stateText }}</small>
        <small v-if="slack!==null" :class="slack<0?'forecast-warning':''"><strong>{{ slack<0 ? 'Anschluss gefährdet: ' + Math.abs(slack) + ' Min. zu wenig Zeit' : 'Anschluss: ' + slack + ' Min. verbleibender Puffer' }}</strong></small>
      </div>
      <label>Startpunkt<select v-model="startId" aria-label="Startpunkt"><option value="address">Feste Adresse</option><option value="current">Aktueller Standort</option></select></label>
      <label v-if="startId==='address'">Startadresse<input v-model="startAddress" aria-label="Startadresse" maxlength="250" placeholder="Straße, Hausnummer, Ort"></label>
      <div v-else class="forecast-hotel">
        <button type="button" class="forecast-button" :disabled="locationLoading" @click="emit('locate')">{{ locationLoading ? 'Standort wird ermittelt …' : currentLocation ? 'Standort aktualisieren' : 'Standort ermitteln' }}</button>
        <small v-if="locationStatus">{{ locationStatus }}</small>
        <small>Hier wird dein jetziger Standort verwendet.</small>
        <small v-if="!currentLocation && !locationLoading">Standortfreigabe erforderlich.</small>
      </div>
      <div class="forecast-to"><small>Fahrt zum Abfahrtsort</small><strong>{{ targetDisplay }}</strong></div>
      <template v-if="source==='route'">
        <label>Verkehrsmittel<select v-model="mode" aria-label="Verkehrsmittel"><option value="TRANSIT">ÖPNV</option><option value="DRIVING">Auto</option><option value="WALKING">Zu Fuß</option></select></label>
        <button type="button" class="forecast-button forecast-primary" :disabled="busy || !!selection || !online || !hasStart || !targetId || !result || (targetId==='address' && !address.trim())" @click="calculate">{{ busy ? 'Wird berechnet …' : 'Abfahrt berechnen' }}</button>
        <div v-if="selection" class="forecast-hotel" aria-label="Ortsauswahl für Anfahrt">
          <strong>Mehrere mögliche Orte gefunden</strong>
          <label v-if="selection.starts.length>1">Start auswählen<select v-model="startOption" aria-label="Start auswählen" :disabled="busy"><option value="" disabled>Bitte auswählen</option><option v-for="(item,i) in selection.starts" :key="i" :value="String(i)">{{ item.label }}{{ item.detail ? ' – '+item.detail : '' }}</option></select></label>
          <small v-else>Start: {{ selectedStart?.label }}</small>
          <label v-if="selection.targets.length>1">Ziel auswählen<select v-model="targetOption" aria-label="Ziel auswählen" :disabled="busy"><option value="" disabled>Bitte auswählen</option><option v-for="(item,i) in selection.targets" :key="i" :value="String(i)">{{ item.label }}{{ item.detail ? ' – '+item.detail : '' }}</option></select></label>
          <small v-else>Ziel: {{ selectedTarget?.label }}{{ selectedTarget?.detail ? ' – '+selectedTarget.detail : '' }}</small>
          <button type="button" class="forecast-button forecast-primary" :disabled="busy || !selectedStart || !selectedTarget" @click="confirmSelection">{{ busy ? 'Route wird berechnet …' : 'Auswahl bestätigen und Route berechnen' }}</button>
          <button type="button" class="forecast-button" :disabled="busy" @click="selection=null">Abbrechen</button>
        </div>
        <small v-if="!online">Offline: Wegzeit in den erweiterten Einstellungen manuell eingeben.</small>
      </template>
      <small v-else>Manuelle Anfahrtsdauer: {{ minutes===null?'noch nicht eingegeben':minutes+' Min.' }}</small>
      <small v-if="error" role="alert" class="forecast-warning">{{ error }}</small>
      <small v-if="!result" role="alert" class="forecast-warning">Bitte gültige Pufferzeiten angeben.</small>
      <div v-if="startHotel" class="forecast-hotel">
        <small><strong>{{ startHotel.name }}</strong> · <template v-if="validStayClock(checkoutClock)">Check-out bis {{ checkoutClock.slice(0,5) }} Uhr</template><template v-else>Check-out-Uhrzeit fehlt</template></small>
        <small v-if="checkoutBy"><strong>Check-out spätestens: {{ checkoutBy }}</strong> (Ortszeit)</small>
        <small v-if="relevantCheckout && checkout!==null && result?.leaveBy!=null && result.leaveBy > checkout" class="forecast-warning">Zimmerabgabe liegt vor dem Aufbruch. Gegebenenfalls Gepäckaufbewahrung einplanen.</small>
        <small v-if="relevantCheckout && checkout===null && validStayClock(checkoutClock)" class="forecast-warning">Hotelzeitzone nicht eindeutig: Check-out separat prüfen.</small>
        <small v-if="checkin!==null && result?.leaveBy!=null && checkin>result.leaveBy" class="forecast-warning">Der Aufbruch liegt vor der hinterlegten Check-in-Zeit.</small>
      </div>
      <div v-if="conflicts.length" class="forecast-warning"><strong>Tagesplanung prüfen</strong><small>Geplante Stopps nach dem empfohlenen Aufbruch: {{ conflicts.join(', ') }}</small></div>
      <button type="button" class="forecast-button forecast-advanced" :aria-expanded="advanced" @click="advanced=!advanced">Erweiterte Einstellungen {{ advanced ? '▴' : '▾' }}</button>
      <div v-if="advanced" class="forecast-settings" aria-label="Erweiterte Einstellungen">
        <div class="forecast-fields">
          <label>Vor Abfahrt vor Ort (Min.)<input v-model="buffer" type="number" min="0" max="720" step="1"></label>
          <label>Zusätzliche Reserve (Min.)<input v-model="reserve" type="number" min="0" max="360" step="1"></label>
        </div>
        <small>Planungswerte; Check-in- und Boardingfristen des Anbieters prüfen. Routen sind Schätzungen.</small>
        <label>Anfahrtsdauer<select v-model="source" aria-label="Anfahrtsdauer"><option value="route">Route berechnen</option><option value="manual">Manuell eingeben</option></select></label>
        <label v-if="source==='manual'">Wegzeit in Minuten<input v-model="manualMinutes" type="number" min="0" max="1440" step="1" placeholder="z. B. 45"></label>
        <template v-else>
          <label>Abfahrtsort<select v-model="targetId" aria-label="Abfahrtsort"><option value="">Bitte auswählen</option><option value="address">{{ connectionLabels[row.mode].origin }} suchen</option><option v-for="place in validPlaces" :key="place.id" :value="place.id">{{ place.name }}</option></select></label>
          <label v-if="targetId==='address'">{{ connectionLabels[row.mode].origin }} (Name oder Adresse)<input v-model="address" aria-label="Adresse des Abfahrtsorts" maxlength="250" :placeholder="connectionLabels[row.mode].origin"></label>
          <button v-if="targetId!=='address'||address!==row.origin" type="button" class="forecast-button" @click="targetId='address';address=row.origin">Abfahrtsort aus Verbindung übernehmen</button>
        </template>
        <div v-if="previous" class="forecast-hotel">
          <label class="forecast-check"><input :checked="!!linkedPrevious" type="checkbox" @change="togglePrevious"> Vorherige Verbindung berücksichtigen</label>
          <template v-if="linkedPrevious && previousArrival!==null">
            <small><strong>Vorherige Ankunft: {{ linkedPrevious.destination }}</strong> · {{ forecastTime(previousArrival,linkedPrevious.arrival_offset) }} ({{ offsetLabel(linkedPrevious.arrival_offset) }})</small>
            <small>Vorgeschlagener Umstieg; Verspätungen nicht enthalten.</small>
          </template>
        </div>
        <small v-if="startHotel && validStayClock(checkinClock)">Check-in ab {{ checkinClock.slice(0,5) }} Uhr (Ortszeit)</small>
      </div>
    </div>
  </div>
</template>
<style scoped>
.departure-forecast,.forecast-content,.forecast-result,.forecast-hotel,.forecast-settings,.forecast-to{display:grid;gap:8px;min-width:0}
.forecast-content{background:#f6f9f7;border:1px solid #dce5e1;border-radius:9px;padding:10px}
.forecast-result{background:white;border-radius:7px;padding:10px}
.forecast-result strong{font-size:.92rem;color:#243b37}
.forecast-result .forecast-leave{color:#2f625d;font-size:1.04rem}
.forecast-to{background:white;border-radius:7px;padding:8px;gap:3px;color:#243b37;font-size:.84rem}.forecast-settings{border-top:1px solid #dce5e1;padding-top:8px}.forecast-advanced{min-height:36px;border-color:transparent;background:transparent}.forecast-content small{display:block;color:#596d65;font-size:.76rem;overflow-wrap:anywhere;line-height:1.4}
.forecast-content .forecast-warning{display:grid;gap:3px;background:#fff3dc;color:#87530d;padding:7px;border-radius:6px;overflow-wrap:anywhere}
.forecast-warning small{color:#87530d}
.forecast-hotel{background:white;padding:8px;border-radius:7px}
.forecast-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.forecast-content label{font-size:.78rem;display:grid;gap:4px;min-width:0;font-weight:600;color:#243b37}
.forecast-content .forecast-check{display:flex;align-items:center;gap:8px}.forecast-content .forecast-check input{width:auto;min-height:0}.forecast-content input,.forecast-content select{box-sizing:border-box;min-width:0;width:100%;font:inherit;border:1px solid #dce5e1;background:white;color:#243b37;border-radius:7px;padding:7px;min-height:40px}
.forecast-button{font:inherit;font-size:.84rem;min-height:42px;border-radius:8px;border:1px solid #dce5e1;background:white;color:#2f625d;cursor:pointer;padding:7px}
.forecast-primary{background:#2f625d;color:white}
.forecast-button:disabled{opacity:.55;cursor:not-allowed}
</style>
