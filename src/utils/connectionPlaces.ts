import { connectionInstant, type ConnectionInput } from './tripConnections'

// Use the existing Places (New) API and filter its autocomplete by the actual
// transportation mode; no second search or live timetable is necessary.
const primaryTypes: Partial<Record<ConnectionInput['mode'], readonly string[]>> = {
  flight:['airport','international_airport'],
  train:['train_station','subway_station','light_rail_station','transit_station'],
  bus:['bus_station','bus_stop'],
  ferry:['ferry_terminal'],
}
export function connectionAutocompleteTypes(mode: ConnectionInput['mode']): string[] | undefined {
  return primaryTypes[mode] ? [...primaryTypes[mode]!] : undefined
}

type ZoneRegion = { countries: readonly string[]; zone: string; bounds: readonly [number,number,number,number] }
// A deliberately conservative local hint for known single-zone regions.
// Country and coordinates must agree; overseas territories and multi-zone
// countries stay manual. Never infer the time zone from an airport's name.
const regions: readonly ZoneRegion[] = [
  {countries:['uk','united kingdom','vereinigtes konigreich','grossbritannien','england','scotland','wales','northern ireland'],zone:'Europe/London',bounds:[49,61,-9,3]},
  {countries:['deutschland','germany'],zone:'Europe/Berlin',bounds:[47,56,5,16]},
  {countries:['frankreich','france'],zone:'Europe/Paris',bounds:[41,52,-6,10]},
  {countries:['italien','italy','italia'],zone:'Europe/Rome',bounds:[35,48,6,19]},
  {countries:['osterreich','austria'],zone:'Europe/Vienna',bounds:[46,50,9,18]},
  {countries:['schweiz','switzerland'],zone:'Europe/Zurich',bounds:[45,48,5,11]},
  {countries:['ungarn','hungary'],zone:'Europe/Budapest',bounds:[45,49,15,24]},
  {countries:['tschechien','czechia','czech republic'],zone:'Europe/Prague',bounds:[48,52,11,20]},
  {countries:['niederlande','netherlands'],zone:'Europe/Amsterdam',bounds:[50,54,3,8]},
  {countries:['belgien','belgium'],zone:'Europe/Brussels',bounds:[49,52,2,7]},
  {countries:['irland','ireland'],zone:'Europe/Dublin',bounds:[51,56,-11,-5]},
  {countries:['spanien','spain','espana'],zone:'Europe/Madrid',bounds:[35,44,-10,5]},
  {countries:['portugal'],zone:'Europe/Lisbon',bounds:[36,43,-10,-6]},
  {countries:['polen','poland'],zone:'Europe/Warsaw',bounds:[49,55,14,25]},
  {countries:['danemark','denmark'],zone:'Europe/Copenhagen',bounds:[54,58,7,16]},
  {countries:['schweden','sweden'],zone:'Europe/Stockholm',bounds:[55,70,10,25]},
  {countries:['norwegen','norway'],zone:'Europe/Oslo',bounds:[57,72,4,32]},
  {countries:['finnland','finland'],zone:'Europe/Helsinki',bounds:[59,71,19,32]},
  {countries:['griechenland','greece'],zone:'Europe/Athens',bounds:[34,42,19,30]},
  {countries:['japan'],zone:'Asia/Tokyo',bounds:[24,46,122,146]},
  {countries:['singapur','singapore'],zone:'Asia/Singapore',bounds:[1,2,103,105]},
]
function normalizeCountry(value: string): string {
  return value.trim().toLowerCase().replace(/ß/g,'ss').normalize('NFD').replace(/\p{M}/gu,'')
}
export function connectionZoneHint(address: string | undefined, point: {lat:number;lng:number} | undefined): string | null {
  if(!address||!point||!Number.isFinite(point.lat)||!Number.isFinite(point.lng))return null
  const country=normalizeCountry(address.split(',').pop()||'')
  const region=regions.find(({countries,bounds:[south,north,west,east]})=>countries.includes(country)&&point.lat>=south&&point.lat<=north&&point.lng>=west&&point.lng<=east)
  return region?.zone||null
}

/** Resolve a local wall clock unambiguously, including date-specific DST.
 * When no clock is entered, decline a hint near a time change. */
export function connectionOffsetHint(zone:string|null,date:string,clock:string):number|null{
  if(!zone)return null
  const wall=connectionInstant(date,clock||'12:00',0)
  if(!Number.isFinite(wall))return null
  try{
    const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    const observed=(epoch:number)=>{
      const p=Object.fromEntries(fmt.formatToParts(new Date(epoch)).map(part=>[part.type,part.value]))
      return Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute))
    }
    const candidates=[...new Set([-86400000,0,86400000].map(delta=>{const epoch=wall+delta;return (observed(epoch)-epoch)/60000}))].filter(offset=>Number.isInteger(offset)&&offset>=-720&&offset<=840)
    if(!clock&&candidates.length!==1)return null
    const matches=candidates.filter(offset=>observed(wall-offset*60000)===wall)
    return matches.length===1?matches[0]:null
  }catch{return null}
}
