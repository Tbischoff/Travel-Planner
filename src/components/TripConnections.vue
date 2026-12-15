<script setup lang="ts">
import { computed, ref } from 'vue'
import { connectionModes, connectionDirections, connectionDate, offsetLabel, connectionError, sortConnections, type ConnectionInput, type TripConnection } from '../utils/tripConnections'
const props = defineProps<{ rows: TripConnection[]; startDate: string; canEdit: boolean; busy: boolean; error: string; available: boolean }>()
const emit = defineEmits<{ save: [input: ConnectionInput, id: string | null]; remove: [row: TripConnection] }>()
const editing = ref(false)
const editId = ref<string | null>(null)
const localError = ref('')
const draft = ref<ConnectionInput>(empty())
const offsets = Array.from({length:105},(_,i)=>-720+i*15).filter(x=>x<=840)
function empty(): ConnectionInput {
  return { direction:'arrival', mode:'flight', origin:'', destination:'', departure_date:props.startDate, departure_time:'', departure_offset:60, arrival_date:props.startDate, arrival_time:'', arrival_offset:60, connection_number:'', booking_reference:'', departure_details:'', arrival_details:'', notes:'' }
}
const ordered = computed(()=>sortConnections(props.rows))
function open(row?:TripConnection) {
  editId.value=row?.id||null
  draft.value=row?{direction:row.direction,mode:row.mode,origin:row.origin,destination:row.destination,departure_date:row.departure_date,departure_time:row.departure_time.slice(0,5),departure_offset:row.departure_offset,arrival_date:row.arrival_date,arrival_time:row.arrival_time.slice(0,5),arrival_offset:row.arrival_offset,connection_number:row.connection_number,booking_reference:row.booking_reference,departure_details:row.departure_details,arrival_details:row.arrival_details,notes:row.notes}:empty()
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
    <p class="muted">Flüge, Züge und weitere Verbindungen dieser Reise. Alle Zeiten sind Ortszeiten mit eigener UTC-Abweichung.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="!available" class="muted">Nur gespeicherte Daten verfügbar. Zum Bearbeiten ist eine Internetverbindung und die eingerichtete Datenbank erforderlich.</p>
    <button v-if="canEdit" class="connection-button primary" type="button" :disabled="busy || !available" @click="open()">Verbindung hinzufügen</button>
    <form v-if="editing" class="connection-form" @submit.prevent="save">
      <h3>{{ editId ? 'Verbindung bearbeiten' : 'Neue Verbindung' }}</h3>
      <label>Reiseabschnitt <select v-model="draft.direction"><option v-for="(label,key) in connectionDirections" :key="key" :value="key">{{ label }}</option></select></label>
      <label>Verkehrsmittel <select v-model="draft.mode"><option v-for="(label,key) in connectionModes" :key="key" :value="key">{{ label }}</option></select></label>
      <fieldset><legend>Abfahrt</legend>
        <label>Start / Flughafen / Bahnhof <input v-model="draft.origin" required maxlength="200"></label>
        <label>Abfahrtsdatum <input v-model="draft.departure_date" type="date" required></label>
        <label>Abfahrtszeit <input v-model="draft.departure_time" type="time" required></label>
        <label>Zeitzone Abfahrt <select v-model.number="draft.departure_offset"><option v-for="offset in offsets" :key="offset" :value="offset">{{ offsetLabel(offset) }}</option></select></label>
        <label>Terminal / Gate / Gleis Abfahrt <input v-model="draft.departure_details" maxlength="300"></label>
      </fieldset>
      <fieldset><legend>Ankunft</legend>
        <label>Ziel / Flughafen / Bahnhof <input v-model="draft.destination" required maxlength="200"></label>
        <label>Ankunftsdatum <input v-model="draft.arrival_date" type="date" required></label>
        <label>Ankunftszeit <input v-model="draft.arrival_time" type="time" required></label>
        <label>Zeitzone Ankunft <select v-model.number="draft.arrival_offset"><option v-for="offset in offsets" :key="offset" :value="offset">{{ offsetLabel(offset) }}</option></select></label>
        <label>Terminal / Gleis Ankunft <input v-model="draft.arrival_details" maxlength="300"></label>
      </fieldset>
      <label>Flug- / Zug- / Verbindungsnummer <input v-model="draft.connection_number" maxlength="100"></label>
      <label>Buchungsnummer <input v-model="draft.booking_reference" maxlength="200"></label>
      <label>Notizen <textarea v-model="draft.notes" maxlength="2000" rows="3" /></label>
      <small>UTC-Abweichungen bitte für das tatsächliche Reisedatum wählen (Sommerzeit beachten). Standard: UTC+01:00.</small>
      <p v-if="localError" role="alert">{{ localError }}</p>
      <button class="connection-button primary" :disabled="busy || !available || !canEdit" type="submit">Verbindung speichern</button>
      <button class="connection-button" :disabled="busy" type="button" @click="close">Abbrechen</button>
    </form>
    <p v-if="!ordered.length" class="muted">Noch keine Verbindungen hinterlegt.</p>
    <article v-for="row in ordered" :key="row.id" class="connection-card">
      <strong>{{ connectionDirections[row.direction] }} · {{ connectionModes[row.mode] }} {{ row.connection_number }}</strong>
      <div class="connection-route"><div><strong>{{ row.origin }}</strong><small>{{ connectionDate(row.departure_date) }} · {{ row.departure_time.slice(0,5) }} · {{ offsetLabel(row.departure_offset) }}</small><small v-if="row.departure_details">{{ row.departure_details }}</small></div><span aria-hidden="true">→</span><div><strong>{{ row.destination }}</strong><small>{{ connectionDate(row.arrival_date) }} · {{ row.arrival_time.slice(0,5) }} · {{ offsetLabel(row.arrival_offset) }}</small><small v-if="row.arrival_details">{{ row.arrival_details }}</small></div></div>
      <small v-if="row.booking_reference">Buchung: {{ row.booking_reference }}</small><small v-if="row.notes">{{ row.notes }}</small>
      <template v-if="canEdit"><button type="button" class="connection-button" :disabled="busy || !available" @click="open(row)">Verbindung bearbeiten</button><button type="button" class="connection-button danger" :disabled="busy || !available" @click="emit('remove',row)">Verbindung löschen</button></template>
    </article>
  </section>
</template>
<style scoped>
.connections,.connection-card,.connection-form,.connection-form fieldset{display:grid;gap:10px;min-width:0}.connection-card,.connection-form{border:1px solid #dce5e1;border-radius:12px;padding:12px;overflow-wrap:anywhere}.connection-route{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:center}.connection-route>div{display:grid;gap:4px;min-width:0}.connection-route small,.connection-card small{color:#596d65;font-size:.78rem}.connection-form label{display:grid;gap:4px;font-size:.85rem}.connection-form fieldset{border:1px solid #dce5e1;border-radius:8px;margin:0;padding:10px}.connection-form input,.connection-form select,.connection-form textarea{font:inherit;width:100%;min-width:0;box-sizing:border-box;padding:9px;border:1px solid #cbdad6;border-radius:8px;background:#fff;color:#243b37}.connection-button{font:inherit;border:1px solid #cbdad6;border-radius:9px;padding:10px;min-height:44px;background:white;color:#2f625d;cursor:pointer}.primary{background:#2f625d;color:white}.danger{color:#a32b2b}.connection-button:disabled{opacity:.55;cursor:not-allowed}.connection-form h3{margin:0}.connections p[role=alert]{color:#a32b2b}
</style>
