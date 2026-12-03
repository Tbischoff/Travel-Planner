import type {Movement} from './model'
import type {PlannedConnection} from './match'
import {tflLineKey,tflNameKey} from './match'

export interface TflLiveSnapshot {
 rows: Movement[]
 verifiedIds: string[]
 updated: string
}
interface Entry {
 auto: boolean
 activated: boolean
 lastUsed: number
 snapshots: Map<string,TflLiveSnapshot>
}
const sessions=new Map<string,Entry>()
const idleLimit=2*60*60*1000
export function tflLiveScope(context:string,c:PlannedConnection):string{
 return context&&c.from&&c.to?JSON.stringify([context,tflNameKey(c.from),tflNameKey(c.to),c.vehicleType||'',c.position?.lat?.toFixed(4)||'',c.position?.lng?.toFixed(4)||'']):''
}
export function tflLiveQuery(c:PlannedConnection):string{
 return JSON.stringify([tflLineKey(c.line),tflNameKey(c.headsign),c.from,c.to,c.position,c.vehicleType])
}
function session(scope:string,now=Date.now()):Entry|undefined{
 if(!scope)return undefined
 for(const [key,value] of sessions)if(now-value.lastUsed>idleLimit)sessions.delete(key)
 const entry=sessions.get(scope)
 if(entry){entry.lastUsed=now;return entry}
 return undefined
}
export function getTflLiveSession(scope:string,query:string,now=Date.now()){
 const entry=session(scope,now)
 return entry?{activated:entry.activated,auto:entry.auto,snapshot:entry.snapshots.get(query)}:undefined
}
export function setTflLiveActivation(scope:string,auto:boolean,now=Date.now()){
 if(!scope)return
 let entry=session(scope,now)
 if(!entry){
  if(sessions.size>=100){const oldest=sessions.keys().next().value;if(oldest!==undefined)sessions.delete(oldest)}
  entry={activated:true,auto,lastUsed:now,snapshots:new Map()}
  sessions.set(scope,entry)
 }
 entry.activated=true;entry.auto=auto
}
export function saveTflLiveSnapshot(scope:string,query:string,snapshot:TflLiveSnapshot,now=Date.now()){
 const entry=session(scope,now)
 if(!entry)return
 if(entry.snapshots.size>=8&&!entry.snapshots.has(query)){const oldest=entry.snapshots.keys().next().value;if(oldest!==undefined)entry.snapshots.delete(oldest)}
 entry.snapshots.set(query,{...snapshot,rows:[...snapshot.rows],verifiedIds:[...snapshot.verifiedIds]})
}
export function freshTflRows(rows:Movement[],now=Date.now()):Movement[]{
 return rows.filter(m=>Date.parse(m.expected||'')>=now&&Date.parse(m.expiresAt||'')>now)
}
export function shouldRefreshTfl(lastAttempt:number,hasFreshRows:boolean,now=Date.now()):boolean{
 return now-lastAttempt>=(hasFreshRows?30000:10000)
}
