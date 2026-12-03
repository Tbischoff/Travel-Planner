import { parseTflRouteSequence, type TflRouteSequence } from './match'
import { supabase } from '../supabase/client'
import { RequestCache } from '../../utils/requestCache'
import type { Provider, Station, Movement, LineNotice } from './model'
import { dbStations, tflStations, dbMovements, tflMovements, tflNotices } from './normalize'

type Raw = Record<string,unknown>
const record = (v:unknown):Raw => v !== null && typeof v==='object' && !Array.isArray(v) ? v as Raw : {}
const strings = (v:unknown):string[] => Array.isArray(v) ? v.filter((x):x is string=>typeof x==='string') : []
async function request(name: string, body: Record<string, unknown>, provider: string, action?: string) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    const response = (error as { context?: unknown }).context
    if (response instanceof Response) {
      const details = await response.clone().json().catch(() => null)
      const upstream = typeof details?.upstreamStatus === 'number' ? ' · Anbieter HTTP '+details.upstreamStatus : ''
      const reason = typeof details?.error === 'string' ? details.error : 'Anfrage fehlgeschlagen'
      throw new Error(name+': '+reason+' (HTTP '+response.status+upstream+')')
    }
    throw new Error(name+': '+error.message)
  }
  if (!data || data.provider !== provider || (action && data.action !== action)) throw new Error('Unerwartete Verkehrsdaten-Antwort.')
  return data
}

const searchCache = new RequestCache<{stations:Station[];hasMore:boolean}>(100)
const stopCache = new RequestCache<Station[]>(150)
const letterCache = new RequestCache<string>(150)
export async function searchStations(provider: Provider, query: string): Promise<{ stations: Station[]; hasMore: boolean }> {
  return searchCache.get(JSON.stringify([provider,query.trim()]),300000,()=>fetchStations(provider,query),{valid:value=>value.stations.length>0})
}
async function fetchStations(provider: Provider, query: string): Promise<{ stations: Station[]; hasMore: boolean }> {
  if (provider === 'db') {
    const data = await request('db-openstation', { query }, 'db-openstation')
    if (!Array.isArray(data.stations)) throw new Error('Ungültige Bahnhofsliste.')
    return { stations: dbStations(data), hasMore: data.hasMore === true }
  }
  const data = await request('tfl-live', { action: 'search', query }, 'tfl', 'search')
  if (!Array.isArray(data.result?.matches)) throw new Error('Ungültige Haltestellenliste.')
  return { stations: tflStations(data), hasMore: Number(data.result.total) > data.result.matches.length }
}

export async function stationBoard(station: Station, kind: 'arrival' | 'departure', minutes = 60): Promise<Movement[]> {
  if (station.provider === 'tfl') {
    if (kind !== 'arrival') throw new Error('TfL liefert hier nur Ankunftsprognosen.')
    const data = await request('tfl-live', { action: 'arrivals', stopId: station.id }, 'tfl', 'arrivals')
    if (!Array.isArray(data.result)) throw new Error('Ungültige Ankunftsliste.')
    return tflMovements(data)
  }
  const evas = [...new Set(station.evaNumbers)]
  if (!evas.length) throw new Error('Keine EVA-Nummer vorhanden.')
  const action = kind === 'arrival' ? 'arrivals' : 'departures'
  const boards = await Promise.all([evas].map(async evaNumbers => {
    const data = await request('db-openboards', { action, evaNumbers, minutes }, 'db-openboards', action)
    if (!Array.isArray(data.board?.[action])) throw new Error('Ungültige Fahrplantafel.')
    return dbMovements(data)
  }))
  return [...new Map(boards.flat().map(m => [m.id, m])).values()].sort((a,b) => Date.parse(a.expected ?? a.scheduled ?? '') - Date.parse(b.expected ?? b.scheduled ?? ''))
}

export async function londonLineStatus(): Promise<LineNotice[]> {
  const data = await request('tfl-live', { action: 'status' }, 'tfl', 'status')
  if (!Array.isArray(data.result)) throw new Error('Ungültiger Linienstatus.')
  return tflNotices(data)
}

export async function resolveStops(station: Station): Promise<Station[]> {
  if (station.provider !== 'tfl' || !(station.id.startsWith('HUB') || station.id.startsWith('490G'))) return [station]
  return stopCache.get('details:'+station.id,900000,()=>fetchResolvedStops(station),{valid:rows=>rows.length>0}).then(rows=>rows.map(row=>({...row,modes:[...row.modes],evaNumbers:[...row.evaNumbers]})))
}
async function fetchResolvedStops(station:Station):Promise<Station[]> {
  const data = await request('tfl-live', { action: 'stop-details', stopId: station.id }, 'tfl', 'stop-details')
  if (!Array.isArray(data.stops)) throw new Error('Ungültige Stationsdetails.')
  return (data.stops as unknown[]).map(record).flatMap((s):Station[] => typeof s.id === 'string' ? [{provider:'tfl',id:s.id,name:typeof s.name==='string'&&s.name?s.name:s.id,modes:strings(s.modes),evaNumbers:[],latitude:null,longitude:null}] : [])
}

export async function tflStopLetterFor(station:Station):Promise<string>{
 if(station.stopLetter)return station.stopLetter.toUpperCase()
 return letterCache.get(station.id,900000,async()=>{
  const data=await request('tfl-live',{action:'stop-details',stopId:station.id},'tfl','stop-details')
  return typeof data.result?.stopLetter==='string'?data.result.stopLetter.toUpperCase():''
 },{valid:value=>!!value})
}

export async function nearbyTflStops(position:{lat:number;lng:number}):Promise<Station[]>{
 const data=await request('tfl-live',{action:'nearby',lat:position.lat,lon:position.lng},'tfl','nearby')
 if(!Array.isArray(data.result?.stopPoints))throw new Error('Ungültige TfL-Umkreissuche.')
 return (data.result.stopPoints as unknown[]).map(record).flatMap((s):Station[]=>typeof s.id==='string'&&typeof s.commonName==='string'?[{
 provider:'tfl',id:s.id,name:s.commonName,evaNumbers:[],stopLetter:typeof s.stopLetter==='string'?s.stopLetter:'',
 modes:strings(s.modes),
 lines:Array.isArray(s.lines)?s.lines.map(record).flatMap(l=>strings([l.id,l.name])):[],
 latitude:typeof s.lat==='number'&&Number.isFinite(s.lat)?s.lat:null,longitude:typeof s.lon==='number'&&Number.isFinite(s.lon)?s.lon:null
 }]:[])
}

/** StopPoints returned by the line endpoint already belong to the requested line. */
export async function tflLineStops(lineId:string):Promise<Station[]>{
 return stopCache.get('line:'+lineId,3600000,()=>fetchLineStops(lineId),{valid:rows=>rows.length>0}).then(rows=>rows.map(row=>({...row,modes:[...row.modes],evaNumbers:[...row.evaNumbers],lines:row.lines?[...row.lines]:undefined})))
}
async function fetchLineStops(lineId:string):Promise<Station[]>{
 const data=await request('tfl-live',{action:'line-stops',lineId},'tfl','line-stops')
 if(!Array.isArray(data.result))throw new Error('Ungültige TfL-Linienhaltestellen.')
 const stations:Station[]=[]
 for(const s of data.result){
  const id=typeof s.naptanId==='string'&&s.naptanId?s.naptanId:s.id
  if(typeof id!=='string'||!id||typeof s.commonName!=='string')continue
  const modes:string[]=Array.isArray(s.modes)?s.modes.filter((v:unknown)=>typeof v==='string'):[]
  if(!modes.length){
   if(s.stopType==='NaptanPublicBusCoachTram')modes.push('bus')
   if(s.stopType==='NaptanMetroStation')modes.push('tube')
  }
  stations.push({provider:'tfl',id,name:s.commonName,evaNumbers:[],stopLetter:typeof s.stopLetter==='string'?s.stopLetter:'',modes,lines:[lineId],latitude:typeof s.lat==='number'&&Number.isFinite(s.lat)?s.lat:null,longitude:typeof s.lon==='number'&&Number.isFinite(s.lon)?s.lon:null})
 }
 return [...new Map(stations.map(s=>[s.id,s])).values()]
}

const routeSequences = new Map<string,{until:number;promise:Promise<TflRouteSequence>}>()
export async function tflRouteSequence(lineId:string,direction:'inbound'|'outbound'):Promise<TflRouteSequence>{
 const key=lineId+':'+direction
 const cached=routeSequences.get(key)
 if(cached&&cached.until>Date.now())return cached.promise
 const promise=request('tfl-live',{action:'line-route',lineId,direction},'tfl','line-route').then(data=>{
  const result=parseTflRouteSequence(data.result,direction)
  if(!result.routes.length)throw new Error('Keine geordneten TfL-Strecken verfügbar.')
  return result
 })
 routeSequences.set(key,{until:Date.now()+3600000,promise})
 try{return await promise}catch(e){if(routeSequences.get(key)?.promise===promise)routeSequences.delete(key);throw e}
}
