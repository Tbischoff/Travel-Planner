<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue'
import { searchStations, stationBoard, resolveStops, londonLineStatus } from '../services/transit/service'
import type { Station, Movement, Provider, LineNotice } from '../services/transit/model'
const provider=ref<Provider>('db'), query=ref(''), stations=ref<Station[]>([]), children=ref<Station[]>([]), selected=ref<Station|null>(null)
const kind=ref<'arrival'|'departure'>('departure'), rows=ref<Movement[]>([]), notices=ref<LineNotice[]>([]), busy=ref(false), error=ref(''), message=ref(''), updated=ref('')
const expanded=ref(false), statusView=ref(false)
let generation=0
function reset(){generation++;busy.value=false;error.value='';message.value='';updated.value='';stations.value=[];children.value=[];selected.value=null;rows.value=[];notices.value=[];statusView.value=false}
watch(provider,()=>{reset();kind.value=provider.value==='db'?'departure':'arrival'})
onUnmounted(()=>{generation++})
async function run(fn:(id:number)=>Promise<void>){const id=++generation;busy.value=true;error.value='';message.value='';updated.value='';try{if(!navigator.onLine)throw new Error('Live-Fahrplan benötigt Internet.');await fn(id)}catch(e){if(id===generation)error.value=e instanceof Error?e.message:'Abfrage fehlgeschlagen.'}finally{if(id===generation)busy.value=false}}
function search(){reset();void run(async id=>{const result=await searchStations(provider.value,query.value.trim());if(id!==generation)return;stations.value=result.stations;message.value=result.hasMore?'Weitere Treffer vorhanden – Suche eingrenzen.':result.stations.length?'':'Keine Haltestellen gefunden.'})}
function choose(s:Station){selected.value=s;children.value=[];rows.value=[];notices.value=[];statusView.value=false;if(s.provider==='tfl'&&s.id.startsWith('HUB')){void run(async id=>{const stops=await resolveStops(s);if(id!==generation)return;children.value=stops;message.value=stops.length?'Bitte eine Teilstation auswählen.':'Keine Teilstationen gefunden.'});return}refresh()}
function refresh(){const s=selected.value;if(!s)return;rows.value=[];statusView.value=false;void run(async id=>{const result=await stationBoard(s,kind.value);if(id!==generation)return;rows.value=result;updated.value=new Date().toISOString();message.value=result.length?'':'Keine Fahrplandaten verfügbar.'})}
function changeKind(k:'arrival'|'departure'){kind.value=k;if(selected.value)refresh()}
function status(){rows.value=[];notices.value=[];statusView.value=true;void run(async id=>{const result=await londonLineStatus();if(id!==generation)return;notices.value=result.filter(n=>n.status!=='Good Service');updated.value=new Date().toISOString();message.value=notices.value.length?'':'Keine Einschränkungen gemeldet.'})}
function time(v:string|null){if(!v||!Number.isFinite(Date.parse(v)))return '–';return new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',timeZone:provider.value==='db'?'Europe/Berlin':'Europe/London'}).format(new Date(v))}
</script>
<template>
  <section class="transit-board">
    <h3>🚆 Live-Fahrplan</h3><button
      type="button"
      @click="expanded=!expanded"
    >
      {{ expanded?'Live-Fahrplan schließen':'Live-Fahrplan öffnen' }}
    </button>
    <div
      v-if="expanded"
      class="transit-content"
    >
      <label>Verkehrsanbieter<select v-model="provider"><option value="db">Deutschland – DB</option><option value="tfl">London – TfL</option></select></label>
      <form @submit.prevent="search">
        <label>Bahnhof / Haltestelle<input
          v-model="query"
          placeholder="z. B. Koblenz Hbf oder Euston"
          minlength="3"
          maxlength="80"
          required
        ></label><button :disabled="busy || query.trim().length<3">
          Suchen
        </button>
      </form>
      <button
        v-for="s in stations"
        :key="s.id"
        type="button"
        :disabled="busy"
        @click="choose(s)"
      >
        {{ s.name }} <small>{{ s.modes.join(', ') }}</small>
      </button>
      <button
        v-for="s in children"
        :key="s.id"
        type="button"
        :disabled="busy"
        @click="choose(s)"
      >
        {{ s.name }} <small>{{ s.modes.join(', ') }}</small>
      </button>
      <strong v-if="selected">{{ selected.name }}</strong>
      <div class="transit-actions">
        <template v-if="provider==='db'">
          <button
            :disabled="busy"
            :aria-pressed="kind==='departure'"
            @click="changeKind('departure')"
          >
            Abfahrten
          </button><button
            :disabled="busy"
            :aria-pressed="kind==='arrival'"
            @click="changeKind('arrival')"
          >
            Ankünfte
          </button>
        </template><button
          v-if="provider==='tfl'"
          :disabled="busy"
          @click="status"
        >
          Linienstatus
        </button><button
          v-if="selected && !selected.id.startsWith('HUB')"
          :disabled="busy"
          @click="refresh"
        >
          Aktualisieren
        </button>
      </div>
      <p
        v-if="busy"
        role="status"
      >
        Daten werden geladen …
      </p><p
        v-if="error"
        role="alert"
      >
        {{ error }}
      </p><p v-if="message">
        {{ message }}
      </p>
      <small v-if="updated">Abgerufen: {{ time(updated) }} Uhr Ortszeit · {{ provider==='db'?'DB':'TfL' }}</small>
      <div
        v-for="m in rows"
        :key="m.id"
        class="transit-row"
      >
        <div><strong>{{ time(m.expected??m.scheduled) }}</strong><small v-if="m.expected && m.scheduled && m.expected!==m.scheduled">Soll {{ time(m.scheduled) }}</small></div><div><strong>{{ m.line }}</strong><span>{{ m.kind==='arrival'&&m.origin?'Von '+m.origin:m.destination }}</span><small>{{ m.cancelled?'Halt fällt aus':m.delayMinutes!==null?(m.delayMinutes>0?'+':'')+m.delayMinutes+' Min.':m.freshness==='scheduled'?'Nur Sollzeit':'Prognose / keine Verspätungsangabe' }}</small></div><div>{{ m.platform||'–' }}<small v-if="m.platform && m.scheduledPlatform && m.platform!==m.scheduledPlatform">statt {{ m.scheduledPlatform }}</small></div>
      </div>
      <div v-if="statusView">
        <div
          v-for="(n,i) in notices"
          :key="n.lineId+'-'+i"
          class="transit-notice"
        >
          <strong>{{ n.line }} – {{ n.status }}</strong><p>{{ n.reason }}</p>
        </div>
      </div>
    </div>
  </section>
</template>
<style scoped>
.transit-board{border:1px solid #d9e4e0;border-radius:12px;padding:12px;background:white;color:#243b37}.transit-board h3{margin:0 0 8px}.transit-content,.transit-content form,.transit-content label{display:grid;gap:8px}.transit-content{margin-top:12px}.transit-board button,.transit-board input,.transit-board select{font:inherit;border:1px solid #c9d9d4;border-radius:8px;padding:8px;background:white;color:inherit;min-width:0}.transit-board button{cursor:pointer}.transit-board button:disabled{opacity:.55}.transit-board button[aria-pressed=true]{background:#2f625d;color:white}.transit-actions{display:flex;flex-wrap:wrap;gap:6px}.transit-row{display:grid;grid-template-columns:58px minmax(0,1fr) 65px;gap:8px;border-top:1px solid #d9e4e0;padding:10px 0;overflow-wrap:anywhere}.transit-row small,.transit-row span{display:block}.transit-notice{border-top:1px solid #d9e4e0;padding:8px 0}.transit-notice p{margin:4px 0;overflow-wrap:anywhere}
</style>
