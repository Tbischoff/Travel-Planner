<script setup lang="ts">
import {ref,watch,onMounted,onUnmounted,computed} from 'vue'
import {searchStations,resolveStops,stationBoard,tflStopLetterFor,nearbyTflStops,tflLineStops,tflRouteSequence} from '../services/transit/service'
import {exactStations,matchDbConnection,tflCandidates,tflSearchTerms,tflStationMatches,tflStopLetter,rankNearbyStops,tflLineKey,tflRouteLineId,tflReachableCandidates,type TflRouteSequence,type PlannedConnection} from '../services/transit/match'
import type {Movement,Station} from '../services/transit/model'
import {tflLiveScope,tflLiveQuery,getTflLiveSession,setTflLiveActivation,saveTflLiveSnapshot,freshTflRows,shouldRefreshTfl} from '../services/transit/live-session'
const props=defineProps<{connection:PlannedConnection;country:string;contextKey?:string;tripPreview?:boolean}>()
const busy=ref(false),message=ref(''),rows=ref<Movement[]>([]),updated=ref('')
const diagnostics=ref<string[]>([])
const stationCache=new Map<string,{station:Station;until:number}>()
const manualProvider=ref<'db'|'tfl'|''>('')
const countryCode=computed(()=>props.country.trim().toUpperCase())
const providerChoice=computed(()=>countryCode.value==='DE'?'db':countryCode.value==='GB'||countryCode.value==='UK'?'tfl':manualProvider.value)
watch(()=>props.country,()=>{manualProvider.value=''})
let generation=0
const root=ref<HTMLElement|null>(null)
const autoEnabled=ref(false)
const activated=ref(false)
const verifiedIds=ref<string[]>([])
const countdownNow=ref(Date.now())
const scopeKey=computed(()=>tflLiveScope(props.contextKey||'',props.connection))
const queryKey=computed(()=>tflLiveQuery(props.connection))
let lastAttempt=0
let timer:ReturnType<typeof setInterval>|undefined
function reset(){generation++;activated.value=false;autoEnabled.value=false;busy.value=false;message.value='';rows.value=[];updated.value='';diagnostics.value=[];verifiedIds.value=[];lastAttempt=0}
function restore(){
 reset()
 if(providerChoice.value!=='tfl')return
 const saved=getTflLiveSession(scopeKey.value,queryKey.value)
 if(!saved)return
 activated.value=saved.activated;autoEnabled.value=saved.auto
 if(saved.snapshot){
  rows.value=saved.snapshot.rows
  verifiedIds.value=saved.snapshot.verifiedIds
  updated.value=saved.snapshot.updated
 }
 countdownNow.value=Date.now()
}
function setAuto(event:Event){
 autoEnabled.value=(event.target as HTMLInputElement).checked
 if(providerChoice.value==='tfl'&&activated.value)setTflLiveActivation(scopeKey.value,autoEnabled.value)
 if(autoEnabled.value)lastAttempt=0
}
function isVisible(){
 const el=root.value
 if(!el||document.visibilityState!=='visible'||!el.getClientRects().length)return false
 for(let parent=el.parentElement;parent;parent=parent.parentElement){
  if(parent instanceof HTMLDetailsElement&&!parent.open)return false
 }
 return true
}
const visibleRows=computed(()=>providerChoice.value==='tfl'?freshTflRows(rows.value,countdownNow.value):rows.value)
const staleRows=computed(()=>providerChoice.value==='tfl'&&!visibleRows.value.length?rows.value.filter(m=>Date.parse(m.expected||'')>=countdownNow.value):[])
onMounted(()=>{restore();timer=setInterval(()=>{
 countdownNow.value=Date.now()
 if(autoEnabled.value&&providerChoice.value==='tfl'&&!busy.value&&navigator.onLine&&isVisible()&&shouldRefreshTfl(lastAttempt,visibleRows.value.length>0,countdownNow.value))void load(true)
},1000)})
onUnmounted(()=>{if(timer!==undefined)clearInterval(timer);reset()})
watch(()=>[providerChoice.value,scopeKey.value,queryKey.value,providerChoice.value==='db'?props.connection.departureEpoch:undefined],restore)
async function load(automatic=false){
 if(busy.value)return
 if(!automatic&&providerChoice.value==='tfl'){
  if(!activated.value)autoEnabled.value=true
  activated.value=true
  setTflLiveActivation(scopeKey.value,autoEnabled.value)
 }
 const id=++generation
 lastAttempt=Date.now()
 busy.value=true;message.value='';diagnostics.value=[]
 if(providerChoice.value!=='tfl'&&!automatic){rows.value=[];verifiedIds.value=[];updated.value=''}

 try{
 if(!navigator.onLine)throw new Error('Keine Internetverbindung.')
 const c={...props.connection},provider=providerChoice.value
 const scope=scopeKey.value,query=queryKey.value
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
    if(matches.length!==1){message.value='TfL: '+matches.length+' eindeutig passende Haltestellen. Bitte später erneut versuchen.';return}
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
  if(candidates.length!==1){message.value='Einstiegsstation nicht eindeutig gefunden. Bitte Live-Fahrplan unter Werkzeuge nutzen.';return}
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
  const matched:Movement[]=[]
  const verified:string[]=[]
  if(isRail&&c.to&&lineId){
   const plannedKey=tflLineKey(c.line)
   const alternatives=[...new Set(board.filter(m=>m.mode==='tube'&&station.id===m.stationId&&Date.parse(m.expected||'')>=Date.now()).map(m=>tflRouteLineId(m.lineId||m.line)).filter(v=>v&&tflLineKey(v)!==plannedKey))].slice(0,4)
   const railLines=[lineId,...alternatives]
   const results=await Promise.all(railLines.map(async candidateLine=>{
    const sequences:TflRouteSequence[]=[]
    const errors:string[]=[]
    const directions=await Promise.allSettled((['inbound','outbound'] as const).map(direction=>tflRouteSequence(candidateLine,direction)))
    for(const result of directions){
     if(result.status==='fulfilled')sequences.push(result.value)
     else errors.push(candidateLine+': '+(result.reason instanceof Error?result.reason.message:'unbekannter Fehler'))
    }
    const planned=tflLineKey(candidateLine)===plannedKey
    const relevant=planned?board:board.filter(m=>m.mode==='tube')
    const candidates=sequences.length?tflReachableCandidates({...c,line:candidateLine},station.id,relevant,sequences):planned?exact:[]
    return {candidateLine,sequences,errors,candidates}
   }))
   if(id!==generation)return
   for(const result of results){
    diagnostics.value.push(...result.errors.map(e=>'Streckenprüfung fehlgeschlagen: '+e))
    diagnostics.value.push(result.candidateLine+' · Geordnete Strecken: '+result.sequences.reduce((sum,seq)=>sum+seq.routes.length,0)+' · Ausstieg: '+c.to+' · Treffer: '+result.candidates.length)
    matched.push(...result.candidates)
    if(result.sequences.length)verified.push(...result.candidates.map(m=>m.id))
   }
  }else matched.push(...exact)
  rows.value=[...new Map(matched.map(m=>[m.id,m])).values()].sort((a,b)=>Date.parse(a.expected||'')-Date.parse(b.expected||'')).slice(0,3)
  verifiedIds.value=verified
 }
 updated.value=new Date().toISOString()
 countdownNow.value=Date.now()
 if(provider==='tfl')saveTflLiveSnapshot(scope,query,{rows:rows.value,verifiedIds:verifiedIds.value,updated:updated.value})
 if(!rows.value.length)message.value=provider==='tfl'?'Haltestelle erkannt, aber aktuell keine eindeutig passende Live-Verbindung.':'Keine eindeutig passenden Live-Daten verfügbar. Google-Route bleibt unverändert.'
 }catch(e){if(id===generation)message.value=(e instanceof Error?e.message:'Live-Abfrage fehlgeschlagen.')+(automatic&&rows.value.length?' · Letzte Prognosen bleiben bis zum Ablauf sichtbar.':'')}
 finally{if(id===generation)busy.value=false}
}
function waiting(m:Movement){const t=Date.parse(m.expected||'');const at=countdownNow.value;return Number.isFinite(t)&&t>=at?Math.ceil((t-at)/60000)+' Min.':'–'}
function platformText(m:Movement){const value=m.platform||'';if(m.provider==='tfl'&&m.mode==='bus')return 'Haltestelle '+value.replace(/^stop\s+/i,'');if(m.provider==='tfl')return value.replace(/Eastbound\s*-\s*/i,'Ostwärts · ').replace(/Westbound\s*-\s*/i,'Westwärts · ').replace(/Northbound\s*-\s*/i,'Nordwärts · ').replace(/Southbound\s*-\s*/i,'Südwärts · ').replace(/Platform\s*/i,'Bahnsteig ');return 'Gleis '+value}
function clock(v:string|null){return v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',timeZone:providerChoice.value==='db'?'Europe/Berlin':'Europe/London'}).format(new Date(v)):'–'}
</script>
<template>
  <div
    ref="root"
    class="live-hint"
    @click.stop
  >
    <label v-if="!['DE','GB','UK'].includes(countryCode)">Verkehrsanbieter ({{ countryCode || 'Reiseland unbekannt' }})<select v-model="manualProvider"><option value="">Bitte auswählen</option><option value="db">Deutschland – DB</option><option value="tfl">London – TfL</option></select></label>
    <small
      v-if="message"
      role="status"
    >{{ message }}</small>
    <template v-if="visibleRows.length">
      <small v-if="providerChoice==='db'">DB · Zugeordnete Verbindung</small>
      <small v-if="providerChoice==='tfl' && tripPreview !== false">Aktuelle Daten, nicht für den geplanten Reisetag.</small>
      <div
        v-for="(m,i) in visibleRows"
        :key="m.id"
        class="live-prediction"
        :class="{'live-prediction--next':i===0&&providerChoice==='tfl'}"
      >
        <div class="live-prediction__info">
          <strong>{{ providerChoice==='tfl'?m.line+' · '+m.destination:(m.cancelled?'Halt fällt aus':m.line+' · '+m.destination) }}</strong>
          <small>{{ m.cancelled?'Halt fällt aus':m.expected?clock(m.expected)+' Uhr':'Soll '+clock(m.scheduled) }}<span v-if="m.delayMinutes!==null"> · {{ m.delayMinutes>0?'+':'' }}{{ m.delayMinutes }} Min.</span><span v-if="m.platform"> · {{ platformText(m) }}</span><span v-if="m.platform && m.scheduledPlatform && m.platform!==m.scheduledPlatform"> statt {{ m.scheduledPlatform }}</span></small>
          <small
            v-if="verifiedIds.includes(m.id)"
            class="live-verified"
          >✓ Hält in {{ connection.to }}<span v-if="tflLineKey(m.lineId||m.line)!==tflLineKey(connection.line)"> · Alternative Linie</span></small>
        </div>
        <strong
          v-if="providerChoice==='tfl'"
          class="live-prediction__wait"
        >{{ waiting(m) }}</strong>
      </div>
    </template>
    <template v-else-if="providerChoice==='tfl' && activated">
      <small role="status">{{ busy?'Neue Live-Daten werden geladen …':autoEnabled?'Keine gültige Prognose. Automatische Aktualisierung bleibt aktiv.':'Keine gültige Prognose. Bitte aktualisieren.' }}</small>
      <div
        v-if="staleRows.length"
        class="live-stale"
      >
        <small>Letzte bekannte Prognosen · nicht mehr aktuell</small>
        <small
          v-for="m in staleRows"
          :key="m.id"
        >{{ m.line }} · {{ m.destination }} · {{ clock(m.expected) }} Uhr</small>
      </div>
    </template>
    <small v-else-if="updated && !message">Keine noch gültigen Prognosen vorhanden.</small>
    <small v-if="updated">Aktualisiert: {{ clock(updated) }} Uhr<span v-if="providerChoice==='tfl'"> · Ortszeit London</span><span v-if="providerChoice==='tfl' && countdownNow-Date.parse(updated)>60000"> · Bitte aktualisieren</span></small>
    <div class="live-actions">
      <button
        type="button"
        :disabled="busy"
        @click="load()"
      >
        {{ busy?'Live-Daten werden geladen …':updated||activated?'↻ Live-Daten aktualisieren':'Live-Daten prüfen' }}
      </button>
      <label
        v-if="providerChoice==='tfl' && activated"
        class="live-auto"
      ><input
        :checked="autoEnabled"
        type="checkbox"
        @change="setAuto"
      > Automatisch alle 30 Sek.</label>
    </div>
  </div>
</template>
<style scoped>
.live-hint{display:grid;gap:6px;margin:6px 0}.live-hint button{font:inherit;font-size:12px;border:1px solid #c9d9d4;background:white;color:#2f625d;border-radius:6px;padding:6px 9px;justify-self:start}.live-hint small{display:block}.live-prediction{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 8px;border-bottom:1px solid #dce5e1}.live-prediction--next{border:1px solid #c9d9d4;border-radius:8px;background:var(--surface,#fff)}.live-prediction__info{min-width:0;flex:1;overflow-wrap:anywhere}.live-prediction__info strong{font-size:.85em}.live-prediction__wait{font-size:1.15em;white-space:nowrap;font-variant-numeric:tabular-nums}.live-prediction--next .live-prediction__wait,.live-verified{color:#2f625d}.live-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.live-auto{font-size:.75rem;display:flex;gap:5px;align-items:center}.live-stale{opacity:.7;padding:6px;border:1px dashed #c9d9d4;border-radius:6px}
</style>
