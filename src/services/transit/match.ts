import type { Movement, Station } from './model'
export interface PlannedConnection { line: string; from: string; headsign: string; departureEpoch?: number }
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
 const destination=key(connection.headsign)
 if(!stationId||!line||!destination||!Number.isFinite(now))return []
 return rows.filter(m=>{
  if(m.provider!=='tfl'||m.stationId!==stationId||m.kind!=='arrival'||m.cancelled===true)return false
  if(![m.line,m.lineId??''].some(v=>key(v).replace(/line$/,'')===line))return false
  if(key(m.destination)!==destination)return false
  const expected=Date.parse(m.expected??''), expiry=Date.parse(m.expiresAt??'')
  return Number.isFinite(expected)&&expected>=now&&Number.isFinite(expiry)&&expiry>now
 }).sort((a,b)=>Date.parse(a.expected!)-Date.parse(b.expected!))
}
