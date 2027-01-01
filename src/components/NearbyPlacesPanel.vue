<script setup lang="ts">
import { computed } from 'vue'
import type { TripPlace } from '../services/supabase/places'

type NearbyRow = { place: TripPlace; distanceKm: number; openingLabel: string }
const props = defineProps<{
  items: NearbyRow[]
  radius: number
  full: boolean
  locationAvailable: boolean
  locationLoading: boolean
  locationStatus: string
  mapAllowed: boolean
  mapActive: boolean
}>()
const emit = defineEmits<{
  radius: [number]
  refresh: []
  open: [TripPlace]
  all: []
  map: []
  back: []
}>()
const radiusOptions = [0.5, 1, 2, 5, 10]
function changeRadius(event: Event) {
  const value = Number((event.target as HTMLSelectElement).value)
  if (radiusOptions.includes(value)) emit('radius', value)
}
function radiusLabel(value: number) {
  return value < 1 ? value * 1000 + ' m' : value + ' km'
}
const displayed = computed(() => props.full ? props.items : props.items.slice(0, 5))
function distanceLabel(km: number) {
  return km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1).replace('.', ',') + ' km'
}
function placeStatus(place: TripPlace) {
  return (place.planned_day ? 'Geplant am ' + new Date(place.planned_day + 'T12:00:00').toLocaleDateString('de-DE') : 'Noch offen') + (place.visited ? ' · Besucht' : '')
}
</script>

<template>
  <section
    class="nearby-panel"
    :aria-label="full ? 'Alle Orte in meiner Nähe' : 'In meiner Nähe'"
  >
    <button v-if="full" type="button" class="nearby-action nearby-back" @click="emit('back')">
      ← Zurück zu Heute
    </button>
    <div class="nearby-heading">
      <strong>📍 {{ full ? 'Alle Orte in meiner Nähe' : 'In meiner Nähe' }}</strong>
      <span>Gespeicherte Orte · nach Entfernung</span>
    </div>
    <label class="nearby-radius">
      Umkreis
      <select :value="radius" @change="changeRadius">
        <option v-for="option in radiusOptions" :key="option" :value="option">{{ radiusLabel(option) }}</option>
      </select>
    </label>
    <button class="nearby-action" type="button" :disabled="locationLoading" @click="emit('refresh')">
      {{ locationLoading ? 'Standort wird ermittelt …' : locationAvailable ? 'Standort aktualisieren' : '📍 Standort verwenden' }}
    </button>
    <small v-if="locationStatus" class="nearby-muted" role="status">{{ locationStatus }}</small>
    <template v-if="locationAvailable">
      <p v-if="items.length" class="nearby-muted nearby-count" role="status">
        {{ full || items.length <= 5 ? items.length + (items.length === 1 ? ' Ort' : ' Orte') : '5 von ' + items.length + ' Orten' }} im Umkreis von {{ radiusLabel(radius) }}
      </p>
      <div v-if="items.length" class="nearby-actions">
        <button v-if="!full && items.length > 5" class="nearby-action nearby-primary" type="button" @click="emit('all')">
          Alle {{ items.length }} Orte anzeigen
        </button>
        <button v-if="mapAllowed" class="nearby-action" :class="{ 'nearby-primary': mapActive }" type="button" @click="emit('map')">
          {{ mapActive ? 'Karte zentrieren' : 'Auf Karte anzeigen' }}
        </button>
      </div>
      <button
        v-for="item in displayed"
        :key="item.place.id"
        :data-nearby-place="item.place.id"
        type="button"
        class="nearby-place"
        @click="emit('open', item.place)"
      >
        <span class="nearby-place__info"><strong>{{ item.place.name }}</strong><small>{{ item.openingLabel }} · {{ placeStatus(item.place) }}</small></span>
        <span class="nearby-place__distance"><strong>{{ distanceLabel(item.distanceKm) }}</strong><small>{{ item.distanceKm <= 2 ? 'ca. ' + Math.max(1, Math.ceil(item.distanceKm * 1000 / 65)) + ' Min. zu Fuß' : 'ÖPNV / Auto prüfen' }}</small></span>
      </button>
      <p v-if="!items.length" class="nearby-muted">Keine gespeicherten Orte im Umkreis von {{ radiusLabel(radius) }} verfügbar.</p>
    </template>
    <p v-else class="nearby-muted">Aktiviere deinen Standort, um nahe Orte zu entdecken.</p>
  </section>
</template>

<style scoped>
.nearby-panel{border:1px solid #d9e4e0;border-radius:14px;padding:12px;margin:12px 0;background:var(--surface,#fff);display:flex;flex-direction:column;gap:8px;min-width:0}
.nearby-heading{display:grid;gap:3px}.nearby-heading span,.nearby-muted{color:#65717d;font-size:.81rem;margin:0;font-weight:400}
.nearby-radius{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:.85rem;font-weight:600}
.nearby-radius select,.nearby-action{font:inherit;min-height:40px;padding:7px 10px;border:1px solid #ccd9d6;border-radius:9px;color:#245b53;background:#fff;cursor:pointer}
.nearby-radius select{min-width:112px;color:#26323d}.nearby-action{font-size:.84rem;font-weight:600}.nearby-action:disabled{opacity:.6;cursor:wait}.nearby-primary{background:#2f625d;color:#fff;border-color:#2f625d}.nearby-back{align-self:flex-start}
.nearby-actions{display:flex;flex-wrap:wrap;gap:6px}.nearby-actions>button{flex:1 1 124px}
.nearby-place{display:flex;justify-content:space-between;align-items:center;text-align:left;gap:10px;border:1px solid #dce5e1;border-radius:10px;background:transparent;padding:9px;cursor:pointer;width:100%;color:inherit;font:inherit}
.nearby-place>span{display:flex;flex-direction:column;gap:4px;min-width:0}.nearby-place__info{flex:1;overflow-wrap:anywhere}.nearby-place__distance{text-align:right;max-width:42%;flex:0 0 auto}.nearby-place strong{font-size:.9rem}.nearby-place small{font-size:.73rem;font-weight:400;color:#65717d;line-height:1.35}.nearby-count{margin-top:2px}
</style>
