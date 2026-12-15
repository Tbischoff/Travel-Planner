<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TripPlace } from '../services/supabase/places'
import { nightLabel, sortStays, stayCoverage, stayDate, stayError, stayNights, stayTimeError, validStayClock } from '../utils/hotelStays'

const props = defineProps<{
  rows: TripPlace[]
  startDate: string | null
  endDate: string | null
  canEdit: boolean
  available: boolean
  busy: boolean
  error: string
}>()
const emit = defineEmits<{
  add: []
  open: [hotel: TripPlace]
  save: [id: string, from: string, until: string, checkin: string | null, checkout: string | null]
  remove: [hotel: TripPlace]
}>()
const ordered = computed(() => sortStays(props.rows))
const coverage = computed(() => stayCoverage(props.startDate, props.endDate, props.rows))
const editId = ref<string | null>(null)
const from = ref('')
const until = ref('')
const checkin = ref('')
const checkout = ref('')
const initialCheckin = ref<string | null | undefined>()
const initialCheckout = ref<string | null | undefined>()
const initialFrom = ref<string | null>(null)
const initialUntil = ref<string | null>(null)
const localError = ref('')
function edit(hotel: TripPlace) {
  editId.value = hotel.id
  initialFrom.value = hotel.stay_from
  initialUntil.value = hotel.stay_until
  from.value = hotel.stay_from || ''
  until.value = hotel.stay_until || ''
  initialCheckin.value = hotel.stay_checkin_time
  initialCheckout.value = hotel.stay_checkout_time
  checkin.value = hotel.stay_checkin_time?.slice(0,5) || ''
  checkout.value = hotel.stay_checkout_time?.slice(0,5) || ''
  localError.value = ''
}
function close() { editId.value = null; localError.value = '' }
function save(hotel: TripPlace) {
  if (!props.canEdit || !props.available || props.busy || editId.value !== hotel.id) return
  localError.value = stayError(from.value, until.value) || stayTimeError(from.value, until.value, checkin.value, checkout.value)
  if (localError.value) return
  if (hotel.stay_from !== initialFrom.value || hotel.stay_until !== initialUntil.value || hotel.stay_checkin_time !== initialCheckin.value || hotel.stay_checkout_time !== initialCheckout.value) {
    localError.value = 'Der Zeitraum wurde zwischenzeitlich geändert. Bitte abbrechen und neu öffnen.'
    return
  }
  emit('save', hotel.id, from.value, until.value, checkin.value || null, checkout.value || null)
}
watch(() => props.rows, rows => {
  if (editId.value && !rows.some(hotel => hotel.id === editId.value)) close()
})
defineExpose({ close })
</script>
<template>
  <section class="hotel-panel" aria-label="Unterkünfte">
    <div v-if="coverage" class="hotel-summary" aria-label="Übernachtungsübersicht">
      <strong v-if="coverage.total">{{ coverage.covered }} von {{ coverage.total }} Nächten abgedeckt</strong>
      <strong v-else>Keine Übernachtung im Reisezeitraum erforderlich</strong>
      <div v-if="coverage.total" class="hotel-progress" aria-hidden="true">
        <span :style="{ width: (coverage.covered / coverage.total * 100) + '%' }" />
      </div>
      <div v-for="range in coverage.missing" :key="'missing-' + range.from" class="hotel-warning">
        <strong>{{ nightLabel(range.nights) }} ohne hinterlegte Unterkunft</strong>
        <small>{{ stayDate(range.from) }} – {{ stayDate(range.until) }}</small>
      </div>
      <div v-for="range in coverage.overlapping" :key="'overlap-' + range.from" class="hotel-warning">
        <strong>{{ nightLabel(range.nights) }} mit mehreren Unterkünften</strong>
        <small>{{ stayDate(range.from) }} – {{ stayDate(range.until) }}</small>
      </div>
      <small v-if="coverage.missing.length || coverage.overlapping.length">Hinweise dienen der Planung; Überschneidungen sind zulässig.</small>
    </div>
    <p v-if="error" role="alert" class="hotel-error">{{ error }}</p>
    <p v-if="!available" class="muted">Gespeicherte Unterkunftsdaten sind lesbar; Änderungen benötigen Internet.</p>
    <button v-if="canEdit" type="button" class="hotel-button hotel-primary" :disabled="!available || busy" @click="emit('add')">Unterkunft hinzufügen</button>
    <p v-if="!ordered.length" class="muted">Noch keine Unterkunft gespeichert.</p>
    <article v-for="hotel in ordered" :key="hotel.id" class="hotel-card" :data-hotel-id="hotel.id">
      <h3>{{ hotel.name }}</h3>
      <small>{{ hotel.address || 'Keine Adresse hinterlegt' }}</small>
      <form v-if="editId === hotel.id" class="hotel-form" novalidate @submit.prevent="save(hotel)">
        <label>Check-in <input v-model="from" type="date" required :disabled="busy || !available"></label>
        <label>Check-out <input v-model="until" type="date" required :min="from || undefined" :disabled="busy || !available"></label>
        <label>Check-in ab (optional) <input v-model="checkin" type="time" :disabled="busy || !available"></label>
        <label>Check-out bis (optional) <input v-model="checkout" type="time" :disabled="busy || !available"></label>
        <small class="muted">Uhrzeiten gelten in der Ortszeit der Unterkunft.</small>
        <p v-if="localError" role="alert" class="hotel-error">{{ localError }}</p>
        <div class="hotel-actions">
          <button type="submit" class="hotel-button hotel-primary" :disabled="busy || !available || !canEdit">{{ busy ? 'Speichert …' : 'Zeitraum speichern' }}</button>
          <button type="button" class="hotel-button" :disabled="busy" @click="close">Abbrechen</button>
        </div>
      </form>
      <template v-else>
        <dl v-if="stayNights(hotel) !== null" class="hotel-dates">
          <div><dt>Check-in</dt><dd>{{ stayDate(hotel.stay_from) }}<small v-if="validStayClock(hotel.stay_checkin_time)">ab {{ hotel.stay_checkin_time.slice(0,5) }} Uhr</small></dd></div>
          <div><dt>Check-out</dt><dd>{{ stayDate(hotel.stay_until) }}<small v-if="validStayClock(hotel.stay_checkout_time)">bis {{ hotel.stay_checkout_time.slice(0,5) }} Uhr</small></dd></div>
          <div><dt>Aufenthalt</dt><dd>{{ nightLabel(stayNights(hotel)!) }}</dd></div>
        </dl>
        <small v-else class="hotel-warning">Kein gültiger Aufenthaltszeitraum hinterlegt.</small>
        <p v-if="hotel.note" class="hotel-note">{{ hotel.note }}</p>
        <div class="hotel-actions">
          <button type="button" class="hotel-button" :disabled="!available || busy" @click="emit('open', hotel)">Unterkunft öffnen</button>
          <button v-if="canEdit" type="button" class="hotel-button" :disabled="!available || busy" @click="edit(hotel)">Zeitraum bearbeiten</button>
          <button v-if="canEdit" type="button" class="hotel-button hotel-danger" :disabled="!available || busy" @click="emit('remove', hotel)">Unterkunft löschen</button>
        </div>
      </template>
    </article>
  </section>
</template>
<style scoped>
.hotel-panel{display:grid;gap:12px;min-width:0;margin:0}
.hotel-summary,.hotel-card{display:grid;gap:9px;min-width:0;background:#fff;border:1px solid #dce5e1;border-radius:12px;padding:12px;overflow-wrap:anywhere}
.hotel-summary{background:#f0f6f3}
.hotel-summary strong{font-size:.92rem;color:#243b37}
.hotel-summary small,.hotel-card small,.hotel-dates dt{font-size:.78rem;color:#596d65}
.hotel-progress{height:8px;background:#dce5e1;border-radius:8px;overflow:hidden}
.hotel-progress span{display:block;height:100%;background:#2f625d}
.hotel-warning{display:grid;gap:3px;border-radius:7px;background:#fff3dc;color:#87530d;padding:8px;font-size:.81rem}
.hotel-warning strong,.hotel-warning small{color:#87530d}
.hotel-card h3,.hotel-card p,.hotel-panel p,.hotel-dates{margin:0}
.hotel-dates{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;background:#f6f9f7;border-radius:8px;padding:10px}
.hotel-dates div{min-width:0}
.hotel-dates dd small{display:block;margin-top:3px;font-weight:400}.hotel-dates dd{margin:3px 0 0;font-weight:600;font-size:.88rem;color:#243b37;font-variant-numeric:tabular-nums}
.hotel-button{font:inherit;font-size:.86rem;color:#2f625d;background:#fff;border:1px solid #dce5e1;min-height:44px;border-radius:8px;padding:8px 10px;cursor:pointer;white-space:normal}
.hotel-button:disabled{opacity:.55;cursor:not-allowed}
.hotel-primary{background:#2f625d;border-color:#2f625d;color:white}
.hotel-danger{color:#a32b2b;border-color:#e4c6c6}
.hotel-actions,.hotel-form{display:grid;gap:8px}
.hotel-form label{display:grid;gap:5px;font-size:.83rem;color:#243b37;font-weight:600;min-width:0}
.hotel-form input{font:inherit;box-sizing:border-box;min-width:0;width:100%;min-height:44px;border:1px solid #dce5e1;border-radius:8px;padding:8px;background:white;color:#243b37}
.hotel-error{font-size:.83rem;color:#a32b2b}
.hotel-note{white-space:pre-wrap}
</style>
