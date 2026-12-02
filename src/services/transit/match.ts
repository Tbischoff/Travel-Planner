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
