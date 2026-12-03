import type { Station, Movement, LineNotice } from './model'
type Raw = Record<string, unknown>
const record = (v:unknown):Raw => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Raw : {}
const list = (v: unknown): Raw[] => Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && !Array.isArray(x)).map(record) : []
const str = (v: unknown): string => typeof v === 'string' ? v : ''
const nullable = (v: unknown): string | null => str(v) || null
const num = (v: unknown): number | null => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Number(v) : null
export function dbStations(raw: Raw): Station[] {
 return list(raw.stations).map(s => ({provider:'db',id:str(s.id),name:str(s.name),evaNumbers:Array.isArray(s.evaNumbers)?s.evaNumbers.filter((x: unknown)=>typeof x==='string'):[],modes:[],latitude:num(s.latitude),longitude:num(s.longitude)}))
}
export function tflStations(raw: Raw): Station[] {
 return list(record(raw.result).matches).map(s=>({provider:'tfl',id:str(s.id),name:str(s.name),evaNumbers:[],stopLetter:str(s.stopLetter),modes:Array.isArray(s.modes)?s.modes.filter((x: unknown)=>typeof x==='string'):[],latitude:num(s.lat),longitude:num(s.lon)}))
}
export function dbMovements(raw: Raw): Movement[] {
 const kind = raw.action === 'arrivals' ? 'arrival' : 'departure'
 const board = record(raw.board)
 return list(board[str(raw.action)]).map(s=>{
 const scheduled=nullable(s.timeSchedule), freshness=s.timeType==='REAL'?'actual':s.timeType==='PREVIEW'?'prediction':s.timeType==='SCHEDULE'?'scheduled':'unknown'
 const expected=freshness==='actual'||freshness==='prediction'?nullable(s.time):null
 const delta=scheduled&&expected?(Date.parse(expected)-Date.parse(scheduled))/60000:NaN
 const journey=record(s.journeyInfo)
 const destinationEva=record(journey.differingDestination ?? journey.destination).evaNumber
 const originEva=record(journey.differingOrigin ?? journey.origin).evaNumber
 const originNames=list(list(board.stopPlaces).find(p=>p.evaNumber===originEva)?.localizedNames)
 const destination=list(board.stopPlaces).find(p=>p.evaNumber===destinationEva)
 const names=list(destination?.localizedNames)
 return {provider:'db',id:[s.journeyId,s.evaNumber,kind,scheduled].join('|'),stationId:str(s.evaNumber),kind,line:str(record(s.transport).journeyDescription)||String(record(s.transport).journeyNumber ?? ''),mode:str(record(s.transport).type),origin:str(originNames.find(n=>n.language==='deu')?.name)||str(originNames[0]?.name)||str(originEva),destination:str(names.find(n=>n.language==='deu')?.name)||str(names[0]?.name)||str(destinationEva),scheduled,expected,delayMinutes:Number.isFinite(delta)?delta:null,platform:nullable(record(s.platform).name),scheduledPlatform:nullable(record(s.platformSchedule).name),cancelled:s.cancelled===true||journey.journeyCancelled===true?true:typeof s.cancelled==='boolean'?s.cancelled:null,freshness,retrievedAt:str(raw.retrievedAt),expiresAt:null}
 })
}
export function tflMovements(raw: Raw): Movement[] {
 return list(raw.result).map(s=>({provider:'tfl' as const,id:[s.naptanId,s.lineId,s.tripId,s.vehicleId,s.expectedArrival].join('|'),stationId:str(s.naptanId),kind:'arrival' as const,line:str(s.lineName),lineId:str(s.lineId),direction:str(s.direction),destinationId:str(s.destinationNaptanId),towards:str(s.towards),mode:str(s.modeName),origin:'',destination:str(s.destinationName),scheduled:null,expected:nullable(s.expectedArrival),delayMinutes:null,platform:nullable(s.platformName),scheduledPlatform:null,cancelled:null,freshness:'prediction' as const,retrievedAt:str(raw.retrievedAt),expiresAt:nullable(s.timeToLive)})).sort((a,b)=>(a.expected??'').localeCompare(b.expected??''))
}
export function tflNotices(raw: Raw): LineNotice[] {
 return list(raw.result).flatMap(l=>list(l.lineStatuses).map(s=>({provider:'tfl' as const,retrievedAt:str(raw.retrievedAt),lineId:str(l.id),line:str(l.name),mode:str(l.modeName),severity:num(s.statusSeverity),status:str(s.statusSeverityDescription),reason:str(s.reason)||str(record(s.disruption).description),periods:list(s.validityPeriods).map(p=>({from:str(p.fromDate),to:str(p.toDate),active:typeof p.isNow==='boolean'?p.isNow:null}))})))
}
