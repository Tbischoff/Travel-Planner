<script setup lang="ts">
import type { PlanBProposal } from '../utils/planB'
defineProps<{ proposals:PlanBProposal[]; canApply:boolean; busy:boolean; message:string; error:string; formatTime:(epoch:number)=>string }>()
defineEmits<{ apply:[proposal:PlanBProposal] }>()
</script>
<template>
  <section v-if="proposals.length || message || error || busy" class="plan-b" aria-label="Plan B">
    <strong>Plan B · Zeitplanung verbessern</strong>
    <div v-for="proposal in proposals" :key="proposal.id" class="plan-b-option">
      <strong>{{ proposal.fromName }} → {{ proposal.toName }}</strong>
      <span v-if="proposal.kind==='shorten'">{{ proposal.fromName }} {{ proposal.savedMinutes }} Min. kürzer besuchen: Ende {{ formatTime(proposal.oldEnd) }} → {{ formatTime(proposal.newEnd) }} Uhr.</span>
      <span v-else>{{ proposal.mode==='walk'?'Zu Fuß':'ÖPNV' }} spart ca. {{ proposal.savedMinutes }} Min. Die Besuchszeiten bleiben unverändert.</span>
      <div class="plan-b-buffer"><span>Jetzt <b>{{ proposal.beforeBuffer }} Min.</b></span><span aria-hidden="true">→</span><span>Danach <b>{{ proposal.afterBuffer }} Min.</b></span></div>
      <button v-if="canApply || busy" type="button" :disabled="busy || !canApply" @click="$emit('apply',proposal)">{{ busy?'Wird gespeichert …':proposal.kind==='shorten'?'Endzeit auf '+formatTime(proposal.newEnd)+' Uhr setzen':(proposal.mode==='walk'?'Fußweg':'ÖPNV')+' übernehmen' }}</button>
    </div>
    <small v-if="proposals.length">Schätzung anhand bekannter Wegezeiten. Gebuchte Aktivitäten bleiben unverändert.</small>
    <small v-if="proposals.length && !canApply && !busy">Übernahme nur online mit Bearbeitungsrechten und ohne laufende Navigation oder Speichervorgänge.</small>
    <span v-if="message" role="status">{{ message }}</span>
    <span v-if="error" role="alert" class="plan-b-error">{{ error }}</span>
  </section>
</template>
<style scoped>
.plan-b{display:grid;gap:8px;min-width:0;background:#f1f7f3;border:1px solid #c9ded2;border-radius:10px;padding:10px;color:#294c40;font-size:.84rem}
.plan-b-option{display:grid;gap:6px;border:1px solid #d5e5db;border-radius:8px;background:white;padding:9px;overflow-wrap:anywhere}
.plan-b-option>strong{font-size:.84rem}
.plan-b-option>span{font-size:.78rem;line-height:1.35}
.plan-b-buffer{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:.76rem}
.plan-b-buffer>span:first-child{color:#995124}.plan-b-buffer>span:last-child{color:#306749}
.plan-b button{font:inherit;font-weight:600;min-height:40px;padding:7px;border:0;border-radius:7px;background:#316453;color:#fff;cursor:pointer}
.plan-b button:disabled{opacity:.55;cursor:not-allowed}
.plan-b small{font-size:.73rem;line-height:1.35;color:#516c60}
.plan-b-error{color:#a24530}
</style>
