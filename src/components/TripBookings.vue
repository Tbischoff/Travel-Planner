<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { bookingKinds, blankBooking, normalizeBooking, bookingError, safeTicketUrl, sortBookings, BOOKING_MIMES, type Booking, type BookingInput, type BookingFile, type BookingTarget, type TargetKind } from '../utils/bookings'
import { matchBookingTargets } from '../utils/bookingMatch'
import { listBookings, writeBooking, uploadBookingFile, readBookingFile, removeBookingFile, removeBooking } from '../services/supabase/bookings'
import { listCachedBookingFiles, saveCachedBookingFile, removeCachedBookingFile, clearCachedBookingFiles, type CachedBookingFile } from '../utils/bookingOffline'
const props=defineProps<{tripId:string;userId:string;canEdit:boolean;online:boolean;targets:BookingTarget[]}>()
const emit=defineEmits<{busy:[value:boolean]}>()
const bookings=ref<Booking[]>([]),files=ref<BookingFile[]>([]),cached=ref<CachedBookingFile[]>([])
const loading=ref(false),ready=ref(false),busy=ref(false),error=ref(''),status=ref(''),cacheWarning=ref('')
const formOpen=ref(false),editingId=ref<string|null>(null),draft=ref<BookingInput>(blankBooking())
const manualTarget=ref(false),manualKind=ref(false)
const imageUrl=ref(''),imageTitle=ref('')
let generation=0,disposed=false
const canWrite=computed(()=>props.online&&props.canEdit&&ready.value&&!busy.value&&!loading.value)
const actionsAllowed=computed(()=>!busy.value&&!loading.value)
const sorted=computed(()=>sortBookings(bookings.value))
const selection=computed({
  get:()=>draft.value.target_kind&&draft.value.target_id?draft.value.target_kind+':'+draft.value.target_id:'',
  set:(value:string)=>{manualTarget.value=true;const [kind,id]=value.split(':');draft.value.target_kind=(kind||'') as TargetKind;draft.value.target_id=id||null},
})
const unknownSelection=computed(()=>!!selection.value&&!props.targets.some(target=>target.kind+':'+target.id===selection.value))
const matches=computed(()=>matchBookingTargets({title:draft.value.title,provider:draft.value.provider,date:draft.value.booking_date||null,kind:manualKind.value?draft.value.kind:null},props.targets))
function setTarget(target:BookingTarget|null){
  draft.value.target_kind=target?.kind||''
  draft.value.target_id=target?.id||null
}
function chooseSuggestion(target:BookingTarget){manualTarget.value=true;setTarget(target)}
// Only the auto-owned fields may be updated. Opening an existing booking preserves saved choices.
watch([matches,manualTarget,manualKind,selection,formOpen],()=>{
  if(!formOpen.value)return
  if(!manualTarget.value)setTarget(matches.value.automatic)
  if(!manualKind.value){
    const target=props.targets.find(item=>item.kind+':'+item.id===selection.value)
    draft.value.kind=target?.bookingKind||'other'
  }
})
const automaticLabel=computed(()=>!manualTarget.value&&matches.value.automatic&&selection.value===matches.value.automatic.kind+':'+matches.value.automatic.id?matches.value.automatic.label:null)
function message(cause:unknown){return cause instanceof Error?cause.message:cause&&typeof cause==='object'&&'message' in cause?String(cause.message):'Vorgang fehlgeschlagen.'}
function closeImage(){if(imageUrl.value)URL.revokeObjectURL(imageUrl.value);imageUrl.value='';imageTitle.value=''}
function titleFor(row:Booking){return bookingKinds.find(kind=>kind.value===row.kind)?.label||'Buchung'}
function targetFor(row:Booking){return props.targets.find(target=>target.kind===row.target_kind&&target.id===row.target_id)?.label||(row.target_id?'Zuordnung nicht mehr verfügbar':'')}
function filesFor(id:string){return files.value.filter(file=>file.booking_id===id)}
function cachedFile(id:string){return cached.value.find(entry=>entry.file.id===id)}
function isImage(file:BookingFile){return ['image/png','image/jpeg','image/webp'].includes(file.mime_type)}
function size(file:BookingFile){return file.size_bytes<1024*1024?Math.max(1,Math.round(file.size_bytes/1024))+' KB':(file.size_bytes/1024/1024).toLocaleString('de-DE',{maximumFractionDigits:1})+' MB'}
function labelDate(value:string|null){return value?new Date(value+'T12:00:00').toLocaleDateString('de-DE'):''}
function active(g:number,tripId:string,userId:string){return !disposed&&g===generation&&props.tripId===tripId&&props.userId===userId}
async function loadCache(g:number,tripId:string,userId:string){
  try{const local=await listCachedBookingFiles(userId,tripId);if(active(g,tripId,userId)){cached.value=local;cacheWarning.value=''}}
  catch(cause){if(active(g,tripId,userId))cacheWarning.value='Offline-Dokumentenspeicher nicht verfügbar: '+message(cause)}
}
async function refresh(){
  const g=++generation,tripId=props.tripId,userId=props.userId
  ready.value=false;loading.value=true;error.value=''
  await loadCache(g,tripId,userId)
  if(!active(g,tripId,userId))return
  if(!props.online){bookings.value=[];files.value=[];loading.value=false;return}
  try{
    const rows=await listBookings(tripId)
    if(!active(g,tripId,userId))return
    bookings.value=rows.bookings;files.value=rows.files;ready.value=true
    // A successful scoped reload reconciles deleted/revoked files with this device's copies.
    try{
      const valid=new Set(rows.files.map(file=>file.id))
      for(const entry of cached.value)if(!valid.has(entry.file.id))await removeCachedBookingFile(userId,tripId,entry.file.id)
      await loadCache(g,tripId,userId)
    }catch(cause){if(active(g,tripId,userId))cacheWarning.value='Offline-Kopien konnten nicht vollständig bereinigt werden: '+message(cause)}
  }catch(cause){if(active(g,tripId,userId)){bookings.value=[];files.value=[];error.value='Buchungen konnten nicht geladen werden: '+message(cause)+' Bitte Internetverbindung und Datenbankmigration prüfen.'}}
  finally{if(active(g,tripId,userId))loading.value=false}
}
watch(()=>[props.tripId,props.userId,props.online],()=>{closeImage();formOpen.value=false;editingId.value=null;bookings.value=[];files.value=[];cached.value=[];void refresh()},{immediate:true})
onBeforeUnmount(()=>{disposed=true;generation++;closeImage();emit('busy',false)})
function edit(row?:Booking){
  if(!canWrite.value)return
  formOpen.value=false
  editingId.value=row?.id||null
  manualTarget.value=!!row;manualKind.value=!!row
  draft.value=row?{title:row.title,kind:row.kind,booking_date:row.booking_date,provider:row.provider,reference:row.reference,ticket_url:row.ticket_url,notes:row.notes,target_kind:row.target_kind,target_id:row.target_id}:blankBooking()
  formOpen.value=true;error.value='';status.value=''
}
async function run(work:()=>Promise<void>){
  if(busy.value||loading.value)return
  const tripId=props.tripId,userId=props.userId
  busy.value=true;emit('busy',true);error.value='';status.value=''
  try{await work()}catch(cause){if(!disposed&&props.tripId===tripId&&props.userId===userId)error.value=message(cause)}
  finally{busy.value=false;if(!disposed)emit('busy',false)}
}
async function save(){
  if(!canWrite.value)return
  const value=normalizeBooking(draft.value),invalid=bookingError(value)
  if(invalid){error.value=invalid;return}
  const tripId=props.tripId,id=editingId.value
  await run(async()=>{await writeBooking(tripId,value,id);if(!disposed&&props.tripId===tripId){formOpen.value=false;await refresh();status.value='Buchung gespeichert.'}})
}
async function erase(row:Booking){
  if(!canWrite.value||filesFor(row.id).length||!confirm('Buchung „'+row.title+'“ wirklich löschen?'))return
  await run(async()=>{await removeBooking(row.trip_id,row.id);if(!disposed){await refresh();status.value='Buchung gelöscht.'}})
}
async function upload(row:Booking,event:Event){
  const element=event.target as HTMLInputElement, file=element.files?.[0]
  element.value=''
  if(!file||!canWrite.value)return
  await run(async()=>{await uploadBookingFile(row.trip_id,row.id,file);if(!disposed){await refresh();status.value='Dokument hochgeladen.'}})
}
async function eraseFile(file:BookingFile){
  if(!canWrite.value||!confirm('Dokument „'+file.filename+'“ aus der Reise löschen?'))return
  const userId=props.userId
  await run(async()=>{
    await removeBookingFile(file)
    try{await removeCachedBookingFile(userId,file.trip_id,file.id)}catch(cause){cacheWarning.value=message(cause)}
    if(!disposed){closeImage();await refresh();status.value='Dokument gelöscht.'}
  })
}
async function obtain(file:BookingFile):Promise<Blob>{
  if(file.trip_id!==props.tripId||!BOOKING_MIMES.includes(file.mime_type))throw new Error('Das Dokument gehört nicht zu dieser Reise.')
  if(props.online){
    if(!ready.value||!files.value.some(row=>row.id===file.id))throw new Error('Dokumentzugriff nicht bestätigt.')
    return readBookingFile(file)
  }
  const local=cachedFile(file.id)
  if(!local||local.userId!==props.userId||local.tripId!==props.tripId)throw new Error('Dokument ist nicht offline gespeichert.')
  return local.blob
}
async function showOrDownload(file:BookingFile){
  const g=generation,userId=props.userId,tripId=props.tripId
  await run(async()=>{
    const blob=await obtain(file)
    if(!active(g,tripId,userId))return
    if(isImage(file)){closeImage();imageUrl.value=URL.createObjectURL(blob);imageTitle.value=file.filename}
    else{
      const url=URL.createObjectURL(blob),a=document.createElement('a')
      a.href=url;a.download=file.filename;a.click()
      setTimeout(()=>URL.revokeObjectURL(url),30_000)
      status.value='PDF zum Öffnen heruntergeladen.'
    }
  })
}
async function offlineSave(file:BookingFile,title:string){
  if(!props.online||!ready.value||!confirm('Dieses Dokument auf diesem Gerät offline speichern? Die lokale Kopie ist nicht zusätzlich verschlüsselt und kann ohne Internet nicht auf geänderte Reiserechte geprüft werden.'))return
  const g=generation,tripId=props.tripId,userId=props.userId
  await run(async()=>{
    const blob=await obtain(file)
    if(!active(g,tripId,userId))return
    await saveCachedBookingFile(userId,tripId,file,title,blob)
    if(!active(g,tripId,userId)){await removeCachedBookingFile(userId,tripId,file.id);return}
    await loadCache(g,tripId,userId);status.value='Offline gespeichert.'
  })
}
async function offlineRemove(file:BookingFile){
  const g=generation,tripId=props.tripId,userId=props.userId
  await run(async()=>{await removeCachedBookingFile(userId,tripId,file.id);if(active(g,tripId,userId)){closeImage();await loadCache(g,tripId,userId);status.value='Lokale Kopie entfernt.'}})
}
async function offlineClear(){
  if(!confirm('Alle lokalen Dokumentkopien dieser Reise entfernen? Online-Dokumente bleiben erhalten.'))return
  const g=generation,tripId=props.tripId,userId=props.userId
  await run(async()=>{await clearCachedBookingFiles(userId,tripId);if(active(g,tripId,userId)){closeImage();await loadCache(g,tripId,userId);status.value='Lokale Kopien entfernt.'}})
}
</script>
<template>
  <section class="bookings-panel" aria-label="Buchungen und Dokumente">
    <div class="booking-toolbar">
      <button v-if="canEdit" type="button" class="booking-primary" :disabled="!canWrite" @click="edit()">+ Buchung hinzufügen</button>
      <button v-if="online" type="button" :disabled="!actionsAllowed" @click="refresh">Aktualisieren</button>
    </div>
    <p v-if="loading" role="status">Buchungen werden geladen …</p>
    <p v-if="!online" class="booking-notice">Offline: Nur ausdrücklich auf diesem Gerät gespeicherte Dokumente sind verfügbar. Die Reiserechte können erst online erneut geprüft werden.</p>
    <p v-if="error" class="booking-error" role="alert">{{ error }}</p>
    <p v-if="cacheWarning" class="booking-error">{{ cacheWarning }}</p>
    <p v-if="status" role="status">{{ status }}</p>
    <form v-if="formOpen&&online&&canEdit" class="booking-editor" aria-label="Buchung bearbeiten" @submit.prevent="save">
      <h3>{{ editingId?'Buchung bearbeiten':'Neue Buchung' }}</h3>
      <label>Titel<input v-model="draft.title" required maxlength="200" :disabled="busy" placeholder="z. B. Heathrow Express"></label>
      <div class="booking-fields">
        <label>Buchungsart<select aria-label="Buchungsart" v-model="draft.kind" :disabled="busy" @change="manualKind=true"><option v-for="kind in bookingKinds" :key="kind.value" :value="kind.value">{{ kind.label }}</option></select></label>
        <label>Datum (optional)<input v-model="draft.booking_date" type="date" :disabled="busy"></label>
      </div>
      <label>Anbieter<input v-model="draft.provider" maxlength="200" :disabled="busy"></label>
      <label>Buchungsnummer<input v-model="draft.reference" maxlength="200" :disabled="busy"></label>
      <label>Zuordnung<select aria-label="Zuordnung" v-model="selection" :disabled="busy"><option value="">Allgemein zur Reise</option><option v-if="unknownSelection" :value="selection">Bisherige Zuordnung nicht verfügbar</option><option v-for="target in targets" :key="target.kind+':'+target.id" :value="target.kind+':'+target.id">{{ target.label }}</option></select></label>
      <div v-if="automaticLabel" class="booking-match" role="status">Automatisch zugeordnet: <strong>{{ automaticLabel }}</strong></div>
      <div v-else-if="!manualTarget&&matches.suggestions.length" class="booking-match" role="group" aria-label="Vorgeschlagene Zuordnungen">
        <small>Passende Zuordnungen gefunden. Bitte auswählen:</small>
        <button v-for="suggestion in matches.suggestions" :key="suggestion.target.kind+':'+suggestion.target.id" type="button" :disabled="busy" @click="chooseSuggestion(suggestion.target)">{{ suggestion.target.label }}</button>
      </div>
      <small v-else-if="!manualTarget&&draft.title.trim().length>=3">Keine passende Zuordnung gefunden. Du kannst sie manuell auswählen.</small>
      <div v-if="manualTarget" class="booking-match-manual">
        <small>Manuelle Zuordnung bleibt erhalten.</small><button type="button" :disabled="busy" @click="manualTarget=false">Automatik aktivieren</button>
      </div>
      <label>Ticket-Link (HTTPS)<input v-model="draft.ticket_url" type="url" maxlength="2048" placeholder="https://…" :disabled="busy"></label>
      <label>Notizen<textarea v-model="draft.notes" rows="3" maxlength="2000" :disabled="busy"/></label>
      <div class="booking-toolbar"><button type="button" :disabled="busy" @click="formOpen=false">Abbrechen</button><button type="submit" class="booking-primary" :disabled="!canWrite">Buchung speichern</button></div>
    </form>
    <p v-if="online&&ready&&!sorted.length&&!formOpen">Noch keine Buchungen vorhanden.</p>
    <template v-if="online&&ready">
      <article v-for="row in sorted" :key="row.id" class="booking-card" :aria-label="row.title">
        <div class="booking-header"><div><small>{{ titleFor(row) }}<template v-if="row.booking_date"> · {{ labelDate(row.booking_date) }}</template></small><h3>{{ row.title }}</h3></div><button v-if="canEdit" type="button" :disabled="!canWrite" @click="edit(row)">Bearbeiten</button></div>
        <div v-if="row.provider||row.reference||row.target_id" class="booking-meta"><span v-if="row.provider">{{ row.provider }}</span><span v-if="row.reference">Buchungsnummer: <b>{{ row.reference }}</b></span><span v-if="row.target_id">{{ targetFor(row) }}</span></div>
        <p v-if="row.notes" class="booking-notes">{{ row.notes }}</p>
        <a v-if="row.ticket_url&&safeTicketUrl(row.ticket_url)" :href="row.ticket_url" target="_blank" rel="noopener noreferrer">Ticket-Link öffnen ↗</a>
        <div v-for="file in filesFor(row.id)" :key="file.id" class="booking-file" :aria-label="file.filename">
          <div><strong>{{ file.filename }}</strong><small>{{ size(file) }}<template v-if="cachedFile(file.id)"> · Offline gespeichert</template></small></div>
          <div class="booking-toolbar"><button type="button" :disabled="!actionsAllowed" @click="showOrDownload(file)">{{ isImage(file)?'Bild / QR-Code anzeigen':'PDF herunterladen' }}</button><button v-if="!cachedFile(file.id)" type="button" :disabled="!actionsAllowed" @click="offlineSave(file,row.title)">Offline speichern</button><button v-else type="button" :disabled="!actionsAllowed" @click="offlineRemove(file)">Offline entfernen</button><button v-if="canEdit" type="button" class="booking-danger" :disabled="!canWrite" @click="eraseFile(file)">Dokument löschen</button></div>
        </div>
        <label v-if="canEdit" class="booking-upload">Dokument anhängen<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" :disabled="!canWrite" @change="upload(row,$event)"><small>PDF oder Bild (z. B. QR-Code), bis 10 MB je Datei.</small></label>
        <button v-if="canEdit" class="booking-danger" type="button" :disabled="!canWrite||filesFor(row.id).length>0" @click="erase(row)">Buchung löschen</button>
        <small v-if="canEdit&&filesFor(row.id).length">Zum Löschen der Buchung zuerst ihre Dateien entfernen.</small>
      </article>
    </template>
    <div v-if="!online" class="booking-offline">
      <h3>Offline-Dokumente</h3>
      <p v-if="!cached.length&&!loading">Keine Dokumente für diese Reise offline gespeichert.</p>
      <article v-for="entry in cached" :key="entry.key" class="booking-card">
        <small>{{ entry.bookingTitle }}</small><strong>{{ entry.file.filename }}</strong><small>{{ size(entry.file) }} · Offline gespeichert</small>
        <div class="booking-toolbar"><button type="button" :disabled="!actionsAllowed" @click="showOrDownload(entry.file)">{{ isImage(entry.file)?'Bild / QR-Code anzeigen':'PDF herunterladen' }}</button><button type="button" :disabled="!actionsAllowed" @click="offlineRemove(entry.file)">Offline entfernen</button></div>
      </article>
    </div>
    <button v-if="cached.length" type="button" :disabled="!actionsAllowed" @click="offlineClear">Alle lokalen Dokumentkopien entfernen</button>
    <div v-if="imageUrl" class="booking-image" role="dialog" aria-modal="false" aria-label="Dokument anzeigen">
      <div class="booking-header"><strong>{{ imageTitle }}</strong><button type="button" @click="closeImage">Schließen</button></div>
      <img :src="imageUrl" :alt="imageTitle">
    </div>
  </section>
</template>
<style scoped>
.bookings-panel,.booking-editor,.booking-card,.booking-file,.booking-offline,.booking-meta{display:grid;gap:10px;min-width:0}.booking-toolbar,.booking-header{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.booking-header{justify-content:space-between}.booking-header>div{min-width:0}.booking-header h3,.booking-editor h3,.booking-offline h3{margin:0;font-size:1rem;overflow-wrap:anywhere}.booking-card,.booking-editor{padding:12px;border:1px solid #dce5e1;border-radius:12px;background:var(--surface,#fff)}.booking-file{padding:9px;border:1px solid #e1e9e5;border-radius:8px;overflow-wrap:anywhere}.booking-file small,.booking-header small,.booking-upload small,.booking-card>small{display:block;color:#52645f;font-size:.78rem}.booking-meta{gap:4px;font-size:.86rem;overflow-wrap:anywhere}.booking-notes{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.88rem}.bookings-panel p{margin:0;overflow-wrap:anywhere}.booking-editor label,.booking-upload{display:grid;gap:5px;font-size:.84rem;font-weight:600;min-width:0}.booking-editor input,.booking-editor select,.booking-editor textarea,.booking-upload input{width:100%;min-width:0;box-sizing:border-box;font:inherit;border:1px solid #cbd5d1;border-radius:8px;padding:8px;color:#21332f;background:#fff}.booking-upload input{font-size:.76rem}.booking-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.booking-match{display:grid;gap:6px;border:1px solid #dce5e1;border-radius:8px;background:#f3f8f5;padding:8px;font-size:.81rem;overflow-wrap:anywhere}.booking-match button{text-align:left}.booking-match-manual{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:.78rem;color:#52645f}.booking-match-manual button{min-height:32px;padding:4px 8px}.bookings-panel button{font:inherit;font-size:.82rem;color:#315b52;background:#fff;border:1px solid #cbd5d1;border-radius:8px;padding:8px 10px;min-height:40px;cursor:pointer}.bookings-panel .booking-primary{background:#315b52;color:white;border-color:#315b52;font-weight:600}.bookings-panel .booking-danger{color:#a03939}.bookings-panel button:disabled{opacity:.5;cursor:not-allowed}.booking-error{color:#a03939;font-size:.85rem}.booking-notice{background:#f8f6ec;padding:9px;border-radius:8px;font-size:.83rem}.bookings-panel a{color:#315b52;font-weight:600;overflow-wrap:anywhere}.booking-image{display:grid;gap:10px;padding:12px;border:1px solid #dce5e1;border-radius:10px;background:white}.booking-image img{width:100%;height:auto;max-height:70vh;object-fit:contain;image-rendering:auto;min-width:0}.booking-image strong{overflow-wrap:anywhere}@media(max-width:350px){.booking-fields{grid-template-columns:1fr}}
</style>
