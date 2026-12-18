<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { getPlacesLibrary, loadGoogleMaps, type GooglePlacePrediction } from '../services/google/maps'
import { connectionAutocompleteTypes, connectionZoneHint } from '../utils/connectionPlaces'
import type { ConnectionInput } from '../utils/tripConnections'

const props=defineProps<{modelValue:string;label:string;mode:ConnectionInput['mode'];disabled?:boolean}>()
const emit=defineEmits<{'update:modelValue':[value:string];zone:[value:string|null]}>()
const id=useId(),listId=id+'-suggestions'
const focused=ref(false),dirty=ref(false),loading=ref(false),failed=ref(false),searched=ref(false),active=ref(-1)
const predictions=shallowRef<GooglePlacePrediction[]>([])
let generation=0,token:object|undefined,timer:ReturnType<typeof setTimeout>|undefined,blurTimer:ReturnType<typeof setTimeout>|undefined
function reset(endSession=false){
  generation++;clearTimeout(timer);predictions.value=[];active.value=-1;loading.value=false;failed.value=false;searched.value=false
  if(endSession)token=undefined
}
function schedule(value:string){
  reset()
  const query=value.trim()
  if(query.length<3||props.disabled||!focused.value||!dirty.value||!navigator.onLine)return
  const g=generation
  timer=setTimeout(()=>void lookup(query,g),450)
}
async function lookup(query:string,g:number){
  if(g!==generation)return
  loading.value=true
  try{
    await loadGoogleMaps()
    const {AutocompleteSuggestion,AutocompleteSessionToken}=await getPlacesLibrary()
    if(g!==generation)return
    if(!AutocompleteSuggestion||!AutocompleteSessionToken)throw new Error('Ortssuche nicht verfügbar')
    token ||= new AutocompleteSessionToken()
    const types=connectionAutocompleteTypes(props.mode)
    const result=await AutocompleteSuggestion.fetchAutocompleteSuggestions({input:query,language:'de',sessionToken:token,...(types?{includedPrimaryTypes:types}:{})})
    if(g!==generation)return
    const seen=new Set<string>()
    predictions.value=result.suggestions.flatMap(row=>{
      const p=row.placePrediction
      if(!p?.placeId||!p.text?.toString().trim()||seen.has(p.placeId))return []
      seen.add(p.placeId);return [p]
    }).slice(0,5)
    searched.value=true
  }catch{if(g===generation)failed.value=true}
  finally{if(g===generation)loading.value=false}
}
function change(event:Event){
  const value=(event.target as HTMLInputElement).value
  dirty.value=true
  emit('zone',null);emit('update:modelValue',value)
  if(!value.trim())token=undefined
  schedule(value)
}
function focus(){
  clearTimeout(blurTimer);focused.value=true
  if(dirty.value)schedule(props.modelValue)
}
function blur(){
  blurTimer=setTimeout(()=>{focused.value=false;if(dirty.value)reset(true)},160)
}
async function choose(prediction:GooglePlacePrediction){
  clearTimeout(blurTimer)
  reset(true);dirty.value=false
  const g=generation
  const value=prediction.text.toString().trim().slice(0,200)
  emit('update:modelValue',value);emit('zone',null)
  try{
    const place=prediction.toPlace()
    await place.fetchFields({fields:['formattedAddress','location']})
    if(g!==generation)return
    const point=place.location?{lat:place.location.lat(),lng:place.location.lng()}:undefined
    emit('zone',connectionZoneHint(place.formattedAddress,point))
  }catch{/* The chosen name remains usable even if place details fail. */}
}
function keys(event:KeyboardEvent){
  const count=predictions.value.length
  if(event.key==='Escape'){reset(true);return}
  if(!count)return
  if(event.key==='ArrowDown'){event.preventDefault();active.value=(active.value+1)%count}
  else if(event.key==='ArrowUp'){event.preventDefault();active.value=active.value<=0?count-1:active.value-1}
  else if(event.key==='Enter'&&active.value>=0){event.preventDefault();void choose(predictions.value[active.value])}
}
watch(()=>[props.mode,props.disabled],()=>{reset(true);emit('zone',null);if(focused.value&&dirty.value)schedule(props.modelValue)})
onBeforeUnmount(()=>{reset(true);clearTimeout(blurTimer)})
</script>
<template>
  <div class="connection-place">
    <label :for="id">{{ label }}</label>
    <input :id="id" :value="modelValue" :disabled="disabled" required maxlength="200" autocomplete="off" role="combobox" aria-autocomplete="list" :aria-expanded="focused&&predictions.length>0" :aria-controls="focused&&predictions.length?listId:undefined" :aria-activedescendant="active>=0?listId+'-'+active:undefined" @input="change" @focus="focus" @blur="blur" @keydown="keys">
    <div v-if="focused&&dirty&&predictions.length" class="connection-place-results">
      <div :id="listId" role="listbox" :aria-label="label+' – Vorschläge'">
        <button v-for="(prediction,index) in predictions" :id="listId+'-'+index" :key="prediction.placeId" type="button" tabindex="-1" role="option" :aria-selected="active===index" @pointerdown.prevent @click="choose(prediction)">
          <strong>{{ prediction.mainText?.toString()||prediction.text.toString() }}</strong>
          <small v-if="prediction.secondaryText">{{ prediction.secondaryText.toString() }}</small>
        </button>
      </div>
      <small class="connection-place-attribution" translate="no">Google Maps</small>
    </div>
    <small v-else-if="focused&&dirty&&loading" role="status">Suche läuft …</small>
    <small v-else-if="focused&&dirty&&failed" role="status">Ortssuche nicht verfügbar. Freie Eingabe möglich.</small>
    <small v-else-if="focused&&dirty&&searched" role="status">Keine passenden Vorschläge. Freie Eingabe möglich.</small>
  </div>
</template>
<style scoped>
.connection-place{display:grid;gap:4px;min-width:0}.connection-place label{font-size:.85rem}.connection-place input{font:inherit;width:100%;min-width:0;box-sizing:border-box;padding:9px;border:1px solid #cbdad6;border-radius:8px;background:#fff;color:#243b37}.connection-place-results{border:1px solid #cbdad6;border-radius:8px;overflow:hidden;background:#fff;min-width:0}.connection-place-results [role=listbox]{display:grid;max-height:250px;overflow:auto}.connection-place-results button{display:grid;gap:3px;text-align:left;overflow-wrap:anywhere;font:inherit;width:100%;padding:10px;border:0;border-bottom:1px solid #e3ebe7;background:white;color:#243b37;cursor:pointer;min-height:44px}.connection-place-results button[aria-selected=true],.connection-place-results button:hover{background:#e8f3ee}.connection-place-results button strong{font-size:.85rem}.connection-place small{font-size:.76rem;color:#596d65}.connection-place-attribution{display:block;text-align:right;padding:5px 9px;color:#444!important}
</style>
