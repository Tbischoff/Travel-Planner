<script setup lang="ts">
import type { WeatherPlanBItem } from '../utils/weatherPlanB'
defineProps<{ items:WeatherPlanBItem[]; cached:boolean; savedAt:string; categoryLabel:(category:string)=>string }>()
defineEmits<{ open:[id:string] }>()
function distanceLabel(meters:number){return meters<1000?meters+' m':(meters/1000).toLocaleString('de-DE',{maximumFractionDigits:1})+' km'}
</script>
<template>
  <section v-if="items.length" class="weather-plan-b" aria-label="Wetter-Plan B">
    <strong>☔ Plan B bei schlechtem Wetter</strong>
    <small v-if="cached">Gespeicherte Vorhersage · Stand {{ new Date(savedAt).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'}) }}</small>
    <div v-for="item in items" :key="item.id" class="weather-option">
      <strong>{{ item.name }} · {{ item.start }}<template v-if="item.end">–{{ item.end }}</template> Uhr</strong>
      <span class="weather-risk">{{ item.weatherLabel }}<template v-if="item.rain!==null"> · bis zu {{ item.rain }} % Niederschlagswahrscheinlichkeit</template></span>
      <small>Der geplante Ort könnte im Freien liegen.</small>
      <template v-if="item.alternatives.length">
        <span class="weather-alternative-title">Mögliche wettergeschützte Alternativen</span>
        <button v-for="candidate in item.alternatives" :key="candidate.id" class="weather-alternative" type="button" @click="$emit('open',candidate.id)">
          <span><strong>{{ candidate.name }}</strong><small>{{ categoryLabel(candidate.category) }} · {{ distanceLabel(candidate.distanceMeters) }} Luftlinie</small><small><template v-if="item.usedEstimatedDuration">Zum geplanten Zeitpunkt mind. 30 Min. geöffnet</template><template v-else>Öffnungszeiten im geplanten Zeitfenster passend</template></small></span><span aria-hidden="true">›</span>
        </button>
      </template>
      <small v-else>Keine passende noch unverplante Alternative aus deinen gespeicherten Orten gefunden.</small>
    </div>
    <small>Wetterprognose am Reiseziel. Kategorien geben nur einen Hinweis auf Wetterschutz; bitte den Ort und die Anfahrt prüfen. Dein Tagesplan bleibt unverändert.</small>
  </section>
</template>
<style scoped>
.weather-plan-b{display:grid;gap:8px;min-width:0;background:#f2f6fa;border:1px solid #d5e0e8;border-radius:10px;padding:10px;color:#294452;font-size:.84rem}
.weather-option{display:grid;gap:6px;border:1px solid #dce5eb;background:white;border-radius:8px;padding:9px;min-width:0;overflow-wrap:anywhere}
.weather-risk{color:#985514;font-weight:600;font-size:.78rem}
.weather-plan-b small{font-size:.73rem;line-height:1.35;color:#536975;display:block}
.weather-alternative-title{font-size:.76rem;font-weight:600}
.weather-alternative{display:flex;align-items:center;gap:8px;justify-content:space-between;text-align:left;background:#f5f8fa;border:1px solid #dce5eb;border-radius:7px;min-width:0;padding:8px;color:#294452;cursor:pointer;font:inherit}
.weather-alternative strong{display:block;font-size:.82rem}
.weather-alternative>span:first-child{min-width:0;overflow-wrap:anywhere}
</style>
