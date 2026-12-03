<script setup lang="ts">
import TransitLiveHint from './TransitLiveHint.vue'
import type { PlannedConnection } from '../services/transit/match'

type Metric = { distanceMeters: number; durationMillis: number; mode: 'walking' | 'transit' | 'driving' }
type Connection = PlannedConnection & { icon: string; departure: string; arrival: string; stops: number }
defineProps<{ metric?: Metric; duration: string; distance: string; connections: Connection[]; warning?: string; busy: boolean; offline: boolean; mapsUrl: string; country: string; tripPreview: boolean; contextKey: string; specialLabel?: string }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div
    v-if="metric"
    class="today-leg"
  >
    <small
      v-if="specialLabel"
      class="route-leg-label"
    >{{ specialLabel }}</small>
    <div
      v-if="metric.mode !== 'transit'"
      class="today-leg__summary"
    >
      <span class="today-leg__icon">{{ metric.mode === 'driving' ? '🚗' : '🚶' }}</span>
      <span class="today-leg__body"><strong>{{ duration }}</strong><small>{{ distance }} · {{ metric.mode === 'driving' ? 'Auto' : 'Fußweg' }}</small></span>
    </div>
    <details
      v-else
      class="today-leg__details"
    >
      <summary class="today-leg__summary">
        <span class="today-leg__icon">🚇</span>
        <span class="today-leg__body"><strong>{{ duration }}</strong><small>{{ distance }} · ÖPNV</small></span>
        <span class="today-leg__expand">Details <span aria-hidden="true">⌄</span></span>
      </summary>
      <div class="today-leg__connections">
        <p
          v-if="warning"
          class="today-transit-warning"
          role="status"
        >
          {{ warning }}
        </p>
        <div
          v-for="(connection, i) in connections"
          :key="JSON.stringify([i,connection.line,connection.from,connection.to,connection.headsign])"
          class="today-leg__connection"
        >
          <strong>{{ connection.icon }} {{ connection.line }}<span v-if="connection.headsign"> · {{ connection.headsign }}</span></strong>
          <small v-if="connection.departure || connection.arrival">{{ connection.departure || '–' }}–{{ connection.arrival || '–' }} Uhr<span v-if="connection.stops"> · {{ connection.stops }} Haltestellen</span></small>
          <small>📍 {{ connection.from || 'Einstieg' }} → {{ connection.to || 'Ausstieg' }}</small>
          <TransitLiveHint
            v-if="!offline"
            :connection="connection"
            :country="country"
            :trip-preview="tripPreview"
            :context-key="contextKey"
          />
          <small v-else>Offline · gespeicherte Verbindung</small>
        </div>
        <div v-if="!connections.length">
          <p class="muted">
            {{ busy ? 'Verbindungsdetails werden berechnet …' : 'Keine Linien- oder Haltestellendetails verfügbar.' }}
          </p>
          <button
            v-if="!offline"
            type="button"
            class="route-leg-retry"
            :disabled="busy"
            @click="$emit('retry')"
          >
            Verbindung neu berechnen
          </button>
        </div>
        <a
          v-if="!offline"
          :href="mapsUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="today-transit-maplink"
        >🚇 Aktuelle Verbindung in Google Maps öffnen ↗</a>
      </div>
    </details>
  </div>
</template>

<style scoped>
.today-leg { margin: 5px 0 12px 20px; padding-left: 12px; border-left: 2px solid #d4e0db; min-width: 0; }
.today-leg__details { min-width: 0; }
.today-leg__summary { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 9px 10px; border: 1px solid #dce6e1; border-radius: 10px; background: #f5f8f6; list-style: none; }
.today-leg__details > summary { cursor: pointer; }
.today-leg__details > summary::-webkit-details-marker { display: none; }
.today-leg__icon { flex: 0 0 24px; text-align: center; font-size: 1.15rem; }
.today-leg__body { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; line-height: 1.4; }
.today-leg__body strong { font-size: 0.92rem; }
.today-leg__body small { font-size: 0.8rem; color: #596c65; }
.today-leg__expand { flex: 0 0 auto; font-size: 0.75rem; color: #38675b; white-space: nowrap; }
.today-leg__details[open] .today-leg__expand span { display: inline-block; transform: rotate(180deg); }
.today-leg__connections { padding: 8px 9px 4px; }
.today-leg__connection { display: flex; flex-direction: column; gap: 5px; padding: 10px 3px; border-bottom: 1px solid #e0e9e5; overflow-wrap: anywhere; line-height: 1.4; }
.today-leg__connection:last-child { border-bottom: 0; }
.today-leg__connection strong { font-size: 0.87rem; }
.today-leg__connection small { font-size: 0.79rem; color: #556a63; }
.today-transit-warning { margin:4px 0 8px; padding:8px; border-radius:8px; background:#fff3db; color:#78551b; font-size:.8rem; }
.today-transit-maplink { display:inline-block; margin:9px 0; font-size:.84rem; color:#2563eb; overflow-wrap:anywhere; }
.route-leg-label { display:block; font-size:.78rem; color:#596c65; margin:0 0 5px; overflow-wrap:anywhere; }
.route-leg-retry { font:inherit; font-size:.8rem; color:#2f625d; background:white; border:1px solid #c9d9d4; border-radius:8px; padding:7px 10px; cursor:pointer; }
.route-leg-retry:disabled { opacity:.6; }
.day-plan-inline-transit { margin:0; padding-left:0; border-left:0; }
.today-inline-leg { margin:4px 0 10px 24px; }
</style>
