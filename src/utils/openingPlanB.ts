import { openingWindows } from './openingStatus'

type Point={lat:number;lng:number}
type Place={id:string;name:string;category:string|null;point:Point|null;day:string|null;visited:boolean;start:string|null;end:string|null;hours:string|null}
type TimedStop={id:string;start:string|null;end:string|null}
type Alternative={id:string;name:string;distanceMeters:number}
export type OpeningPlanBItem={id:string;name:string;start:string;end:string|null;reason:'closed'|'closes';closing:string|null;shortenEnd:string|null;newSlot:{start:string;end:string}|null;alternatives:Alternative[];duration:number;estimatedDuration:boolean}
type Input={day:string;localToday:string;localClock:string;safetyMinutes:number;stops:readonly Place[];agenda:readonly TimedStop[];places:readonly Place[]}
type Window=[number,number]
const excluded=new Set(['hotel','parking','transport','area'])
function minute(value:string|null|undefined):number|null{
  const m=value?.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/)
  return m?Number(m[1])*60+Number(m[2]):null
}
function clock(value:number):string{return String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0')}
function distance(a:Point|null,b:Point|null):number|null{
  const valid=(p:Point|null):p is Point=>!!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180&&!(p.lat===0&&p.lng===0)
  if(!valid(a)||!valid(b))return null
  const rad=Math.PI/180
  const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lng-a.lng)*rad/2)**2
  return Math.round(12742000*Math.asin(Math.min(1,Math.sqrt(Math.max(0,h)))))
}
function remaining(windows:Window[],start:number):number{
  return Math.max(0,...windows.filter(([a,b])=>start>=a&&start<b).map(([,b])=>b-start))
}
function newWindow(windows:Window[],agenda:readonly TimedStop[],id:string,start:number,duration:number,earliest:number,safety:number):{start:string;end:string}|null{
  let free:Window[]=[[earliest,1439]]
  for(const stop of agenda){
    if(stop.id===id)continue
    const a=minute(stop.start),b=minute(stop.end)
    // An incomplete timed appointment cannot establish a definite free slot.
    if(a===null||b===null||b<a)return null
    const low=Math.max(0,a-safety),high=Math.min(1439,b+safety)
    free=free.flatMap(([l,r]):Window[]=>high<=l||low>=r?[[l,r]]:[...(low>l?[[l,low] as Window]:[]),...(high<r?[[high,r] as Window]:[])])
  }
  const slots=windows.flatMap(([a,b])=>free.flatMap(([l,r])=>{
    const begin=Math.max(a,l),end=Math.min(b,r)
    if(end-begin<duration)return []
    const candidate=Math.max(begin,Math.min(start,end-duration))
    return [{start:candidate,end:candidate+duration}]
  })).sort((a,b)=>Math.abs(a.start-start)-Math.abs(b.start-start)||a.start-b.start)
  return slots[0]?{start:clock(slots[0].start),end:clock(slots[0].end)}:null
}
export function buildOpeningPlanB(input:Input):OpeningPlanBItem[]{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(input.day)||input.day<input.localToday)return []
  const earliest=input.day===input.localToday?minute(input.localClock):0
  if(earliest===null)return []
  const safety=Number.isFinite(input.safetyMinutes)?Math.max(0,Math.min(60,Math.ceil(input.safetyMinutes))):10
  const result:OpeningPlanBItem[]=[]
  const planned=new Set(input.stops.map(stop=>stop.id))
  for(const stop of input.stops){
    if(stop.visited||excluded.has(stop.category||''))continue
    const start=minute(stop.start),end=minute(stop.end)
    if(start===null||end!==null&&end<=start||stop.end&&end===null)continue
    const effectiveStart=Math.max(start,earliest)
    const finish=end??Math.min(start+30,1439)
    if(effectiveStart>=finish)continue
    const windows=openingWindows(stop.hours,input.day)
    if(windows===null)continue
    const duration=finish-effectiveStart,available=remaining(windows,effectiveStart)
    if(available>=duration)continue
    const closing=available>0?effectiveStart+available:null
    const shortenEnd=end!==null&&closing!==null&&closing<end&&available>=20?clock(closing):null
    const alternatives:Alternative[]=[]
    for(const place of input.places){
      if(place.visited||place.day||place.start||place.end||planned.has(place.id)||!stop.category||place.category!==stop.category)continue
      const meters=distance(stop.point,place.point)
      if(meters===null||meters>1500)continue
      const hours=openingWindows(place.hours,input.day)
      if(hours===null||remaining(hours,effectiveStart)<duration)continue
      alternatives.push({id:place.id,name:place.name,distanceMeters:meters})
    }
    alternatives.sort((a,b)=>a.distanceMeters-b.distanceMeters||a.name.localeCompare(b.name,'de'))
    result.push({id:stop.id,name:stop.name,start:clock(effectiveStart),end:end!==null?clock(end):null,reason:available===0?'closed':'closes',closing:closing===null?null:clock(closing),shortenEnd,newSlot:newWindow(windows,input.agenda,stop.id,start,end===null?30:end-start,earliest,safety),alternatives:alternatives.slice(0,3),duration,estimatedDuration:end===null})
  }
  return result
}
