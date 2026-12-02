import type { Movement, Station } from './model'
export interface PlannedConnection { line: string; from: string; headsign: string; to?: string; departureEpoch?: number; position?: {lat:number;lng:number}; vehicleType?: string }
const key=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'')
export function exactStations(name:string, stations:Station[]):Station[]{
 const k=key(name)
 return k?stations.filter(s=>key(s.name)===k):[]
}
export function matchDbConnection(connection:PlannedConnection, rows:Movement[]):Movement|null{
 const epoch=connection.departureEpoch
 if(epoch===undefined||!Number.isFinite(epoch)||!key(connection.line)||!key(connection.headsign))return null
 const candidates=rows.filter(m=>m.provider==='db'&&m.kind==='departure'&&key(m.line)===key(connection.line)&&key(m.destination)===key(connection.headsign)&&m.scheduled!==null&&Math.abs(Date.parse(m.scheduled)-epoch)<=60000)
 return candidates.length===1?candidates[0]:null
}

export function tflCandidates(connection:PlannedConnection, stationId:string, rows:Movement[], now=Date.now()):Movement[]{
 const line=key(connection.line).replace(/line$/,'')
 const destination=tflNameKey(connection.headsign)
 if(!stationId||!line||!destination||!Number.isFinite(now))return []
 return rows.filter(m=>{
  if(m.provider!=='tfl'||m.stationId!==stationId||m.kind!=='arrival'||m.cancelled===true)return false
  if(![m.line,m.lineId??''].some(v=>key(v).replace(/line$/,'')===line))return false
  if(tflNameKey(m.destination)!==destination)return false
  const expected=Date.parse(m.expected??''), expiry=Date.parse(m.expiresAt??'')
  return Number.isFinite(expected)&&expected>=now&&Number.isFinite(expiry)&&expiry>now
 }).sort((a,b)=>Date.parse(a.expected!)-Date.parse(b.expected!))
}

export function tflNameKey(name:string):string {
 return key(name.replace(/\s*\(stop\s+[a-z0-9]+\)\s*$/i,'').replace(/\s+(?:underground|tube|railway|rail|bus)\s+station$/i,''))
}
export function tflStopLetter(name:string):string {
 return name.match(/\(stop\s+([a-z0-9]+)\)\s*$/i)?.[1]?.toUpperCase() ?? ''
}
export function tflSearchTerms(name:string):string[]{
 const base=name.replace(/\s*\(stop\s+[a-z0-9]+\)\s*$/i,'').trim()
 return [...new Set(base.split('/').map(s=>s.trim()).filter(s=>s.length>=3&&s.length<=80))]
}
export function tflStationMatches(name:string,stations:Station[]):Station[]{
 const k=tflNameKey(name)
 return k?stations.filter(s=>tflNameKey(s.name)===k):[]
}

export function tflLineKey(s:string):string{return key(s).replace(/line$/,'')}
export function stopDistance(position:{lat:number;lng:number},s:Station):number{
 if(s.latitude===null||s.longitude===null)return Infinity
 const rad=Math.PI/180
 const a=Math.sin((s.latitude-position.lat)*rad/2)**2+Math.cos(position.lat*rad)*Math.cos(s.latitude*rad)*Math.sin((s.longitude-position.lng)*rad/2)**2
 return 6371000*2*Math.asin(Math.sqrt(Math.min(1,a)))
}
export function rankNearbyStops(c:PlannedConnection,stations:Station[]){
 const letter=tflStopLetter(c.from),mode=letter||/BUS/i.test(c.vehicleType??'')?'bus':/SUBWAY|METRO/i.test(c.vehicleType??'')?'tube':''
 return stations.map(station=>{
 const distance=c.position?stopDistance(c.position,station):Infinity
 const sameName=tflNameKey(c.from)===tflNameKey(station.name)
 const sameLetter=!letter||station.stopLetter?.toUpperCase()===letter
 const sameLine=!!station.lines?.some(l=>tflLineKey(l)===tflLineKey(c.line))
 const sameMode=!mode||station.modes.includes(mode)
 const eligible=distance<=150&&sameName&&sameLetter&&sameLine&&sameMode
 return {station,distance,sameName,sameLetter,sameLine,sameMode,eligible}
 }).sort((a,b)=>a.distance-b.distance)
}

export function tflRouteLineId(line:string):string {
 const value=line.trim().toLowerCase().replace(/\s+line$/,'').replace(/\s*&\s*/g,'-').replace(/\s+and\s+/g,'-').replace(/\s+/g,'-')
 return /^[a-z0-9][a-z0-9-]{0,59}$/.test(value)?value:''
}

export type TflRouteSequence = {direction: 'inbound'|'outbound'; routes: string[][]; names: Record<string,string>}
export function parseTflRouteSequence(raw: unknown, direction: 'inbound'|'outbound'): TflRouteSequence {
 const obj = (raw && typeof raw==='object' ? raw : {}) as Record<string,unknown>
 const records = (v:unknown): Record<string,unknown>[] => Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[]
 const names:Record<string,string>={}
 for(const seq of records(obj.stopPointSequences)){
  for(const stop of records(seq.stopPoint)){
   const id=typeof stop.id==='string'?stop.id:stop.naptanId
   if(typeof id==='string'&&typeof stop.name==='string')names[id]=stop.name
   else if(typeof id==='string'&&typeof stop.commonName==='string')names[id]=stop.commonName
  }
 }
 const routes=records(obj.orderedLineRoutes).map(route=>Array.isArray(route.naptanIds)?route.naptanIds.filter((v):v is string=>typeof v==='string'):[]).filter(r=>r.length>1)
 return {direction,routes,names}
}
/** A different terminal is accepted only when every compatible ordered path reaches the requested stop before that terminal. */
export function tflReachableCandidates(c:PlannedConnection,stationId:string,rows:Movement[],sequences:TflRouteSequence[],now=Date.now()):Movement[]{
 const target=tflNameKey(c.to||'')
 if(!target||!sequences.some(s=>s.routes.length))return tflCandidates(c,stationId,rows,now)
 return rows.filter(m=>{
  if(m.provider!=='tfl'||m.stationId!==stationId||m.kind!=='arrival'||m.cancelled===true||![m.line,m.lineId||''].some(v=>tflLineKey(v)===tflLineKey(c.line)))return false
  const expected=Date.parse(m.expected||''),expiry=Date.parse(m.expiresAt||'')
  if(!Number.isFinite(expected)||expected<now||!Number.isFinite(expiry)||expiry<=now)return false
  const direction=m.direction?.toLowerCase()
  if(direction!=='inbound'&&direction!=='outbound')return false
  const terminal=tflNameKey(m.destination)
  const paths:boolean[]=[]
  for(const seq of sequences.filter(s=>s.direction===direction)){
   for(const route of seq.routes){
    const from=route.indexOf(stationId)
    if(from<0)continue
    for(let end=from+1;end<route.length;end++){
     const stop=route[end]!
     if(m.destinationId ? stop!==m.destinationId : !terminal||tflNameKey(seq.names[stop]||'')!==terminal)continue
     paths.push(route.slice(from+1,end+1).some(id=>tflNameKey(seq.names[id]||'')===target))
    }
   }
  }
  return paths.length>0&&paths.every(Boolean)
 }).sort((a,b)=>Date.parse(a.expected!)-Date.parse(b.expected!))
}
