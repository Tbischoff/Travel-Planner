<script setup lang="ts">
import {ref,watch,onUnmounted,computed} from 'vue'
import {searchStations,resolveStops,stationBoard,tflStopLetterFor,nearbyTflStops,tflLineStops,tflRouteSequence} from '../services/transit/service'
import {exactStations,matchDbConnection,tflCandidates,tflSearchTerms,tflStationMatches,tflStopLetter,rankNearbyStops,tflLineKey,tflRouteLineId,tflReachableCandidates,type TflRouteSequence,type PlannedConnection} from '../services/transit/match'
import type {Movement,Station} from '../services/transit/model'
const props=defineProps<{connection:PlannedConnection;country:string}>()
const busy=ref(false),message=ref(''),rows=ref<Movement[]>([]),updated=ref('')
const diagnostics=ref<string[]>([])
const stationCache=new Map<string,{station:Station;until:number}>()
const manualProvider=ref<'db'|'tfl'|''>('')
const countryCode=computed(()=>props.country.trim().toUpperCase())
const providerChoice=computed(()=>countryCode.value==='DE'?'db':countryCode.value==='GB'||countryCode.value==='UK'?'tfl':manualProvider.value)
watch(()=>props.country,()=>{manualProvider.value=''})
watch(manualProvider,reset)
let generation=0
let countdownTimer:ReturnType<typeof setInterval>|undefined
const countdownNow=ref(Date.now())
function reset(){if(countdownTimer!==undefined){clearInterval(countdownTimer);countdownTimer=undefined}generation++;busy.value=false;message.value='';rows.value=[];updated.value='';diagnostics.value=[]}
watch(()=>[props.country,props.connection.line,props.connection.from,props.connection.to,props.connection.headsign,props.connection.departureEpoch,props.connection.position?.lat,props.connection.position?.lng,props.connection.vehicleType],reset)
onUnmounted(reset)
async function load(){
 reset();const id=generation;busy.value=true
 try{
 if(!navigator.onLine)throw new Error('Keine Internetverbindung.')
 const c={...props.connection},provider=providerChoice.value
 if(!provider)throw new Error('Bitte einen Verkehrsanbieter auswählen. DB und TfL werden unterstützt.')
 if(!c.from||!c.headsign||!c.line)throw new Error('Verbindungsdetails fehlen.')
 if(provider==='db'&&(!c.departureEpoch||c.departureEpoch<Date.now()-60000||c.departureEpoch>Date.now()+3600000))throw new Error('DB-Live-Abfrage nur für bevorstehende Abfahrten innerhalb einer Stunde.')
 let station:Station
 if(provider==='db'){
  const result=await searchStations(provider,c.from)
  if(id!==generation)return
  const stations=exactStations(c.from,result.stations)
  if(stations.length!==1){message.value='Einstiegsstation nicht eindeutig gefunden.';return}
  station=stations[0]
 }else{
  diagnostics.value.push('Google: '+c.from+' · '+c.line+' · '+c.headsign+' · '+(c.vehicleType||'Verkehrsmittel unbekannt'))
  const cacheKey=JSON.stringify([c.from,c.line,c.headsign,c.position,c.vehicleType])
  const cached=stationCache.get(cacheKey)
  if(c.position){
   diagnostics.value.push('Google-Haltestellenposition: '+c.position.lat.toFixed(6)+', '+c.position.lng.toFixed(6))
   if(cached&&cached.until>Date.now()){
    station=cached.station
    diagnostics.value.push('Zwischengespeicherte TfL-ID: '+station.id)
   }else{
    const lineId=tflRouteLineId(c.line)
    let nearby:Station[]
    if(lineId){
     try {
      nearby=await tflLineStops(lineId)
      if(id!==generation)return
      diagnostics.value.push('TfL-Linienhaltestellen '+lineId+': '+nearby.length+' Treffer')
     }catch(e){
      if(id!==generation)return
      diagnostics.value.push('Linienhaltestellen fehlgeschlagen: '+(e instanceof Error?e.message:'unbekannter Fehler'))
      nearby=await nearbyTflStops(c.position)
      if(id!==generation)return
      diagnostics.value.push('Ersatzabfrage: TfL-Umkreissuche')
     }
    }else{
     nearby=await nearbyTflStops(c.position)
     if(id!==generation)return
     diagnostics.value.push('Ersatzabfrage: TfL-Umkreissuche')
    }
    const closeStops=rankNearbyStops(c,nearby).filter(x=>x.distance<=150)
    const letter=tflStopLetter(c.from)
    for(const x of closeStops.filter(x=>x.sameName&&x.sameLine&&x.sameMode&&letter&&!x.station.stopLetter).slice(0,8)){
     try{x.station.stopLetter=await tflStopLetterFor(x.station)}
     catch(e){if(id===generation)diagnostics.value.push('Haltestellenbuchstabe '+x.station.id+': '+(e instanceof Error?e.message:'nicht verfügbar'))}
     if(id!==generation)return
    }
    const ranked=rankNearbyStops(c,nearby).filter(x=>x.distance<=150)
    diagnostics.value.push('Lokaler Entfernungsfilter 150 m: '+ranked.length+' Treffer')
    diagnostics.value.push(...ranked.slice(0,20).map(x=>x.station.name+' · '+x.station.id+' · '+Math.round(x.distance)+' m · Stop '+(x.station.stopLetter||'–')+' · Linien '+(x.station.lines||[]).join(', ')+' · '+(x.eligible?'passend':'Name '+(x.sameName?'✓':'✗')+' / Buchstabe '+(x.sameLetter?'✓':'✗')+' / Linie '+(x.sameLine?'✓':'✗')+' / Verkehrsmittel '+(x.sameMode?'✓':'✗'))))
    const matches=ranked.filter(x=>x.eligible)
    if(matches.length!==1){message.value='TfL: '+matches.length+' eindeutig passende Haltestellen. Details unter Diagnose.';return}
    station=matches[0].station
    stationCache.set(cacheKey,{station,until:Date.now()+15*60000})
   }
  }else{
  diagnostics.value.push('Keine Google-Haltestellenkoordinaten vorhanden; Namenssuche als Rückfall.')
  const terms=tflSearchTerms(c.from)
  const hits:Station[]=[]
  for(const term of terms){
   const result=await searchStations('tfl',term)
   if(id!==generation)return
   hits.push(...result.stations)
   if(tflStationMatches(c.from,hits).length)break
  }
  diagnostics.value.push(...hits.slice(0,20).map(s=>s.name+' · '+s.id+' · '+s.modes.join(', ')))
  const exact=[...new Map(tflStationMatches(c.from,hits).map(s=>[s.id,s])).values()]
  const letter=tflStopLetter(c.from)
  const pool:Station[]=[]
  for(const s of exact.slice(0,8)){
   if(s.id.startsWith('HUB')||s.id.startsWith('490G'))pool.push(...await resolveStops(s))
   else pool.push(s)
   if(id!==generation)return
  }
  const matching=[...new Map(tflStationMatches(c.from,pool).map(s=>[s.id,s])).values()]
  let candidates:Station[]=[]
  if(letter){
   for(const s of matching.filter(s=>s.modes.includes('bus')).slice(0,8)){
    if(await tflStopLetterFor(s)===letter)candidates.push(s)
    if(id!==generation)return
   }
  }else{
   const tube=matching.filter(s=>/^940GZZLU[A-Z]{3}$/.test(s.id)&&s.modes.includes('tube'))
   candidates=tube.length?tube:matching
  }
  if(candidates.length!==1){message.value='TfL-Einstiegsstation nicht eindeutig gefunden. Bitte Live-Fahrplan unter Werkzeuge nutzen.';return}
  station=candidates[0]
  }
  diagnostics.value.push('Gewählte TfL-ID: '+station.id+' · '+station.name)
 }
 const board=await stationBoard(station,provider==='db'?'departure':'arrival')
 if(id!==generation)return
 if(provider==='db'){const m=matchDbConnection(c,board.filter(m=>station.evaNumbers.includes(m.stationId)));rows.value=m?[m]:[]}
 else {
  const lineRows=board.filter(m=>[m.line,m.lineId??''].some(v=>tflLineKey(v)===tflLineKey(c.line)))
  diagnostics.value.push('Ankünfte gesamt: '+board.length+' · passende Linie: '+lineRows.length)
  diagnostics.value.push(...lineRows.slice(0,20).map(m=>m.line+' → '+m.destination+' · '+(m.expected||'–')+' · '+(m.platform||'–')+' · ID '+m.stationId))
  const exact=tflCandidates(c,station.id,board)
  const isRail=/SUBWAY|METRO|TRAIN|RAIL/i.test(c.vehicleType||'')||station.modes.some(m=>['tube','dlr','overground','elizabeth-line'].includes(m))
  const lineId=tflRouteLineId(c.line)
  if(isRail&&c.to&&lineId){
   const sequences:TflRouteSequence[]=[]
   const results=await Promise.allSettled((['inbound','outbound'] as const).map(direction=>tflRouteSequence(lineId,direction)))
   if(id!==generation)return
   for(const result of results){
    if(result.status==='fulfilled')sequences.push(result.value)
    else diagnostics.value.push('Streckenprüfung fehlgeschlagen: '+(result.reason instanceof Error?result.reason.message:'unbekannter Fehler'))
   }
   if(sequences.length){
    diagnostics.value.push('Geordnete Strecken: '+sequences.reduce((sum,seq)=>sum+seq.routes.length,0)+' · Ausstieg: '+c.to)
    rows.value=tflReachableCandidates(c,station.id,board,sequences).slice(0,3)
   }else rows.value=exact.slice(0,3)
  }else rows.value=exact.slice(0,3)
 }
 updated.value=new Date().toISOString()
 countdownNow.value=Date.now()
 if(provider==='tfl'&&rows.value.length)countdownTimer=setInterval(()=>{countdownNow.value=Date.now()},1000)
 if(!rows.value.length)message.value=provider==='tfl'?'Haltestelle erkannt, aber aktuell keine eindeutig passende Ankunftsprognose. Siehe Diagnose.':'Keine eindeutig passenden Live-Daten verfügbar. Google-Route bleibt unverändert.'
 }catch(e){if(id===generation)message.value=e instanceof Error?e.message:'Live-Abfrage fehlgeschlagen.'}
 finally{if(id===generation)busy.value=false}
}
function waiting(m:Movement){const t=Date.parse(m.expected||'');const at=countdownNow.value;return Number.isFinite(t)&&t>=at?'in '+Math.ceil((t-at)/60000)+' Min.':'Zeit verstrichen'}
function platformText(m:Movement){const value=m.platform||'';if(m.provider==='tfl'&&m.mode==='bus')return 'Haltestelle '+value.replace(/^stop\s+/i,'');if(m.provider==='tfl')return value.replace(/Eastbound\s*-\s*/i,'Ostwärts · ').replace(/Westbound\s*-\s*/i,'Westwärts · ').replace(/Northbound\s*-\s*/i,'Nordwärts · ').replace(/Southbound\s*-\s*/i,'Südwärts · ').replace(/Platform\s*/i,'Bahnsteig ');return 'Gleis '+value}
function clock(v:string|null){return v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',timeZone:providerChoice.value==='db'?'Europe/Berlin':'Europe/London'}).format(new Date(v)):'–'}
</script>
<template>
<div class="live-hint" @click.stop>
<label v-if="!['DE','GB','UK'].includes(countryCode)">Verkehrsanbieter ({{countryCode || 'Reiseland unbekannt'}})<select v-model="manualProvider"><option value="">Bitte auswählen</option><option value="db">Deutschland – DB</option><option value="tfl">London – TfL</option></select></label>
<button type="button" :disabled="busy" @click="load">{{busy?'Live-Daten werden geladen …':'Live-Daten prüfen'}}</button>
<small v-if="message" role="status">{{message}}</small>
<details v-if="diagnostics.length" :open="!!message"><summary>Diagnose der Live-Daten</summary><small v-for="(entry,i) in diagnostics" :key="i" style="overflow-wrap:anywhere">{{entry}}</small></details>
<template v-if="rows.length">
<small>{{providerChoice==='db'?'DB · Zugeordnete Verbindung':'TfL · Aktuelle Ankunftsprognosen (Ortszeit London), nicht für den geplanten Reisetag'}}</small>
<div v-for="m in rows" :key="m.id" class="live-prediction">
<strong v-if="providerChoice==='tfl'">Richtung {{m.destination}}</strong>
<small>{{m.cancelled?'Halt fällt aus':m.expected?'Prognose '+clock(m.expected):'Soll '+clock(m.scheduled)}}<span v-if="providerChoice==='tfl' && waiting(m)"> · {{waiting(m)}}</span><span v-if="m.delayMinutes!==null"> · {{m.delayMinutes>0?'+':''}}{{m.delayMinutes}} Min.</span><span v-if="m.platform"> · {{platformText(m)}}</span><span v-if="m.platform && m.scheduledPlatform && m.platform!==m.scheduledPlatform"> statt {{m.scheduledPlatform}}</span></small>
</div>
<small>Stand {{clock(updated)}} Uhr · Momentaufnahme<span v-if="providerChoice==='tfl' && countdownNow-Date.parse(updated)>60000"> · Bitte aktualisieren</span></small>
</template></div>
</template>
<style scoped>
.live-hint{display:grid;gap:4px;margin:6px 0}.live-hint button{font:inherit;font-size:12px;border:1px solid #c9d9d4;background:white;color:#2f625d;border-radius:6px;padding:5px 8px;justify-self:start}.live-hint small{display:block}.live-prediction{padding:6px 0;border-bottom:1px solid #dce5e1}.live-prediction strong{font-size:.85em}
</style>
