<script setup lang="ts">
import { computed, ref } from 'vue'
import ConnectionPlaceInput from './ConnectionPlaceInput.vue'
import { connectionOffsetHint } from '../utils/connectionPlaces'
import { connectionModes, connectionDirections, connectionDate, offsetLabel, timezoneLabel, timezoneHelp, timezoneExamples, availableOffsets, connectionLabels, connectionError, sortConnections, type ConnectionInput, type TripConnection } from '../utils/tripConnections'
const props = defineProps<{ rows: TripConnection[]; startDate: string; canEdit: boolean; busy: boolean; error: string; available: boolean }>()
const emit = defineEmits<{ save: [input: ConnectionInput, id: string | null]; remove: [row: TripConnection] }>()
const editing = ref(false)
const editId = ref<string | null>(null)
const localError = ref('')
const draft = ref<ConnectionInput>(empty())
const departureExamples = computed(() => timezoneExamples(draft.value.departure_date))
const arrivalExamples = computed(() => timezoneExamples(draft.value.arrival_date))
const departureOffsets = computed(() => availableOffsets(draft.value.departure_offset,...Object.keys(departureExamples.value).map(Number)))
const arrivalOffsets = computed(() => availableOffsets(draft.value.arrival_offset,...Object.keys(arrivalExamples.value).map(Number)))
const departureZone = ref<string|null>(null), arrivalZone = ref<string|null>(null)
const departureHint = computed(()=>connectionOffsetHint(departureZone.value,draft.value.departure_date,draft.value.departure_time))
const arrivalHint = computed(()=>connectionOffsetHint(arrivalZone.value,draft.value.arrival_date,draft.value.arrival_time))
function applyOffset(side:'departure'|'arrival'){
  const hint=side==='departure'?departureHint.value:arrivalHint.value
  if(hint!==null){if(side==='departure')draft.value.departure_offset=hint;else draft.value.arrival_offset=hint}
}
const labels = computed(() => connectionLabels[draft.value.mode])
function empty(): ConnectionInput {
  return { direction:'arrival', mode:'flight', origin:'', destination:'', departure_date:props.startDate, departure_time:'', departure_offset:60, arrival_date:props.startDate, arrival_time:'', arrival_offset:60, connection_number:'', booking_reference:'', departure_details:'', arrival_details:'', notes:'' }
}
const ordered = computed(()=>sortConnections(props.rows))
function open(row?:TripConnection) {
  editId.value=row?.id||null
  draft.value=row?{direction:row.direction,mode:row.mode,origin:row.origin,destination:row.destination,departure_date:row.departure_date,departure_time:row.departure_time.slice(0,5),departure_offset:row.departure_offset,arrival_date:row.arrival_date,arrival_time:row.arrival_time.slice(0,5),arrival_offset:row.arrival_offset,connection_number:row.connection_number,booking_reference:row.booking_reference,departure_details:row.departure_details,arrival_details:row.arrival_details,notes:row.notes}:empty()
  departureZone.value=null;arrivalZone.value=null
  localError.value=''; editing.value=true
}
function save() {
  const input={...draft.value,origin:draft.value.origin.trim(),destination:draft.value.destination.trim()}
  localError.value=connectionError(input)
  if (!localError.value && props.canEdit && props.available && !props.busy) emit('save',input,editId.value)
}
function close() {editing.value=false;localError.value=''}
defineExpose({close})
</script>
<template>
  <section class="connections" aria-label="An- und Abreise">
    <p class="muted">Flüge, Züge und weitere Verbindungen dieser Reise. Alle Zeiten sind Ortszeiten mit eigener GMT-Abweichung.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="!available" class="muted">Nur gespeicherte Daten verfügbar. Zum Bearbeiten ist eine Internetverbindung und die eingerichtete Datenbank erforderlich.</p>
    <button v-if="canEdit" class="connection-button primary" type="button" :disabled="busy || !available" @click="open()">Verbindung hinzufügen</button>
    <template v-for="row in [null,...ordered]" :key="row?.id || 'new'">
      <article v-if="row || (editing && !editId)" :class="row ? 'connection-card' : 'connection-new'" :data-connection-id="row?.id">
    <form v-if="editing && editId === (row?.id || null)" class="connection-form" @submit.prevent="save">
      <h3>{{ editId ? 'Verbindung bearbeiten' : 'Neue Verbindung' }}</h3>
      <label>Reiseabschnitt <select v-model="draft.direction"><option v-for="(label,key) in connectionDirections" :key="key" :value="key">{{ label }}</option></select></label>
      <label>Verkehrsmittel <select v-model="draft.mode"><option v-for="(label,key) in connectionModes" :key="key" :value="key">{{ label }}</option></select></label>
      <fieldset><legend>{{ labels.departure }}</legend>
        <ConnectionPlaceInput v-model="draft.origin" :label="labels.origin" :mode="draft.mode" :disabled="busy || !available" @zone="departureZone=$event" />
        <label>{{ labels.departure === 'Abflug' ? 'Abflugdatum' : 'Abfahrtsdatum' }} <input v-model="draft.departure_date" type="date" required></label>
        <label>{{ labels.departure === 'Abflug' ? 'Abflugzeit' : 'Abfahrtszeit' }} <input v-model="draft.departure_time" type="time" required></label>
        <label>Zeitzone {{ labels.departure }} <select v-model.number="draft.departure_offset" :title="timezoneHelp" aria-describedby="connection-timezone-help"><option v-for="offset in departureOffsets" :key="offset" :value="offset">{{ timezoneLabel(offset, departureExamples) }}</option></select></label>
        <button v-if="departureHint!==null&&departureHint!==draft.departure_offset" type="button" class="timezone-proposal" :disabled="busy" @click="applyOffset('departure')">Vorschlag Abfahrt: {{ timezoneLabel(departureHint,departureExamples) }} übernehmen</button>
        <small v-else-if="departureHint!==null" class="timezone-confirmed">Zeitzone passend zum gewählten Ort und Datum.</small>
        <label>{{ labels.departureDetails }} <input v-model="draft.departure_details" maxlength="300"></label>
      </fieldset>
      <fieldset><legend>Ankunft</legend>
        <ConnectionPlaceInput v-model="draft.destination" :label="labels.destination" :mode="draft.mode" :disabled="busy || !available" @zone="arrivalZone=$event" />
        <label>Ankunftsdatum <input v-model="draft.arrival_date" type="date" required></label>
        <label>Ankunftszeit <input v-model="draft.arrival_time" type="time" required></label>
        <label>Zeitzone Ankunft <select v-model.number="draft.arrival_offset" :title="timezoneHelp" aria-describedby="connection-timezone-help"><option v-for="offset in arrivalOffsets" :key="offset" :value="offset">{{ timezoneLabel(offset, arrivalExamples) }}</option></select></label>
        <button v-if="arrivalHint!==null&&arrivalHint!==draft.arrival_offset" type="button" class="timezone-proposal" :disabled="busy" @click="applyOffset('arrival')">Vorschlag Ankunft: {{ timezoneLabel(arrivalHint,arrivalExamples) }} übernehmen</button>
        <small v-else-if="arrivalHint!==null" class="timezone-confirmed">Zeitzone passend zum gewählten Ort und Datum.</small>
        <label>{{ labels.arrivalDetails }} <input v-model="draft.arrival_details" maxlength="300"></label>
      </fieldset>
      <label>{{ labels.number }} <input v-model="draft.connection_number" maxlength="100"></label>
      <label>Buchungsnummer <input v-model="draft.booking_reference" maxlength="200"></label>
      <label>Notizen <textarea v-model="draft.notes" maxlength="2000" rows="3" /></label>
      <details class="timezone-help" id="connection-timezone-help"><summary>ⓘ Hilfe zu Zeitzonen</summary><small>{{ timezoneHelp }}</small></details>
      <p v-if="localError" role="alert">{{ localError }}</p>
      <button class="connection-button primary" :disabled="busy || !available || !canEdit" type="submit">Verbindung speichern</button>
      <button class="connection-button" :disabled="busy" type="button" @click="close">Abbrechen</button>
    </form>
    <template v-else-if="row">
      <strong>{{ connectionDirections[row.direction] }} · {{ connectionModes[row.mode] }} {{ row.connection_number }}</strong>
      <div class="connection-route"><div><strong>{{ row.origin }}</strong><small>{{ connectionLabels[row.mode].departure }} · {{ connectionDate(row.departure_date) }} · {{ row.departure_time.slice(0,5) }} · {{ offsetLabel(row.departure_offset) }}</small><small v-if="row.departure_details">{{ connectionLabels[row.mode].departureDetails }}: {{ row.departure_details }}</small></div><span aria-hidden="true">→</span><div><strong>{{ row.destination }}</strong><small>Ankunft · {{ connectionDate(row.arrival_date) }} · {{ row.arrival_time.slice(0,5) }} · {{ offsetLabel(row.arrival_offset) }}</small><small v-if="row.arrival_details">{{ connectionLabels[row.mode].arrivalDetails }}: {{ row.arrival_details }}</small></div></div>
      <small v-if="row.booking_reference">Buchung: {{ row.booking_reference }}</small><small v-if="row.notes">{{ row.notes }}</small>
      <template v-if="canEdit"><button type="button" class="connection-button" :disabled="busy || !available" @click="open(row)">Verbindung bearbeiten</button><button type="button" class="connection-button danger" :disabled="busy || !available" @click="emit('remove',row)">Verbindung löschen</button></template>
    </template>
      </article>
    </template>
    <p v-if="!ordered.length && !editing" class="muted">Noch keine Verbindungen hinterlegt.</p>
  </section>
</template>
<style scoped>
.connections,.connection-card,.connection-form,.connection-form fieldset{display:grid;gap:10px;min-width:0}.connection-card,.connection-form{border:1px solid #dce5e1;border-radius:12px;padding:12px;overflow-wrap:anywhere}.connection-route{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:center}.connection-route>div{display:grid;gap:4px;min-width:0}.connection-route small,.connection-card small{color:#596d65;font-size:.78rem}.connection-form label{display:grid;gap:4px;font-size:.85rem}.connection-form fieldset{border:1px solid #dce5e1;border-radius:8px;margin:0;padding:10px}.connection-form input,.connection-form select,.connection-form textarea{font:inherit;width:100%;min-width:0;box-sizing:border-box;padding:9px;border:1px solid #cbdad6;border-radius:8px;background:#fff;color:#243b37}.connection-button{font:inherit;border:1px solid #cbdad6;border-radius:9px;padding:10px;min-height:44px;background:white;color:#2f625d;cursor:pointer}.primary{background:#2f625d;color:white}.danger{color:#a32b2b}.connection-button:disabled{opacity:.55;cursor:not-allowed}.connection-form h3{margin:0}.connection-card>.connection-form{padding:0;border:0}.timezone-proposal{font:inherit;font-size:.81rem;text-align:left;background:#e8f3ee;color:#2f625d;border:1px solid #cbdad6;border-radius:8px;padding:8px;cursor:pointer;min-height:40px}.timezone-confirmed{font-size:.76rem;color:#596d65}.timezone-help{font-size:.8rem;color:#596d65}.timezone-help summary{cursor:pointer;padding:6px 0}.timezone-help small{line-height:1.5}.connections p[role=alert]{color:#a32b2b}
</style>
