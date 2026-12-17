<script setup lang="ts">
import type { OpeningPlanBItem } from '../utils/openingPlanB'
defineProps<{ items:OpeningPlanBItem[]; canApply:boolean; busy:boolean; message:string; error:string }>()
defineEmits<{ open:[id:string]; shorten:[item:OpeningPlanBItem] }>()
function distanceLabel(meters:number){return meters<1000?meters+' m':(meters/1000).toLocaleString('de-DE',{maximumFractionDigits:1})+' km'}
</script>
<template>
  <section v-if="items.length||message||error||busy" class="opening-plan-b" aria-label="Öffnungszeiten-Plan B">
    <strong>🕒 Plan B bei Öffnungszeiten</strong>
    <div v-for="item in items" :key="item.id" class="opening-option">
      <strong>{{ item.name }} · {{ item.start }}<template v-if="item.end">–{{ item.end }}</template> Uhr</strong>
      <span class="opening-risk">{{ item.reason==='closed'?'Zum vorgesehenen Zeitpunkt geschlossen':'Schließt vor dem geplanten Ende um '+item.closing+' Uhr' }}</span>
      <template v-if="item.shortenEnd">
        <span>Besuch verkürzen bis {{ item.shortenEnd }} Uhr.</span>
        <button v-if="canApply||busy" type="button" class="opening-primary" :disabled="busy||!canApply" @click="$emit('shorten',item)">{{ busy?'Wird gespeichert …':'Endzeit auf '+item.shortenEnd+' Uhr setzen' }}</button>
      </template>
      <template v-if="item.newSlot">
        <span>Andere Besuchszeit: <b>{{ item.newSlot.start }}–{{ item.newSlot.end }} Uhr</b><template v-if="item.estimatedDuration"> (30 Min. angenommen)</template></span>
        <button type="button" class="opening-action" @click="$emit('open',item.id)">Besuchszeit prüfen ›</button>
      </template>
      <template v-if="item.alternatives.length">
        <span class="opening-subtitle">Noch unverplante Alternativen</span>
        <button v-for="candidate in item.alternatives" :key="candidate.id" class="opening-action" type="button" @click="$emit('open',candidate.id)"><span><strong>{{ candidate.name }}</strong><small>{{ distanceLabel(candidate.distanceMeters) }} Luftlinie · zum geplanten Zeitraum geöffnet</small></span><span aria-hidden="true">›</span></button>
      </template>
      <small v-if="!item.shortenEnd&&!item.newSlot&&!item.alternatives.length">Keine passende Alternative aus deinem Tagesplan und deiner Ortsliste gefunden.</small>
    </div>
    <small v-if="items.length">Vorschläge aus bekannten Öffnungszeiten. Andere Besuchszeiten überschneiden sich nicht mit bekannten Tagesstopps; Wegezeiten und Reiseverbindungen bitte separat prüfen. Keine automatische Umplanung.</small>
    <span v-if="message" role="status">{{ message }}</span><span v-if="error" role="alert" class="opening-risk">{{ error }}</span>
  </section>
</template>
<style scoped>
.opening-plan-b{display:grid;gap:8px;min-width:0;background:#f8f6ef;border:1px solid #e8dfc7;border-radius:10px;padding:10px;color:#4a4b36;font-size:.84rem}
.opening-option{display:grid;gap:6px;border:1px solid #e8e2d5;background:#fff;border-radius:8px;padding:9px;min-width:0;overflow-wrap:anywhere}
.opening-risk{color:#985514;font-weight:600;font-size:.78rem}
.opening-option>span{font-size:.78rem;line-height:1.35}
.opening-plan-b small{font-size:.73rem;line-height:1.35;color:#686b5a;display:block}
.opening-subtitle{font-weight:600}
.opening-action,.opening-primary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:40px;padding:8px;border:1px solid #e8e2d5;border-radius:7px;background:#faf9f5;text-align:left;color:#4a4b36;font:inherit;cursor:pointer}
.opening-primary{background:#50634b;color:white;border:0;justify-content:center;text-align:center;font-weight:600}
.opening-primary:disabled{opacity:.55;cursor:not-allowed}
</style>
