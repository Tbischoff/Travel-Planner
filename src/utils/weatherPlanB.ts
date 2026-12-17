import { openingMinutesAvailable } from './openingStatus'

type Point={lat:number;lng:number}
type Place={id:string;name:string;category:string|null;point:Point|null;day:string|null;visited:boolean;start:string|null;end:string|null;hours:string|null}
type Hourly={time?:string[];precipitation_probability?:number[];weather_code?:number[]}
export type WeatherAlternative={id:string;name:string;category:string;distanceMeters:number}
export type WeatherPlanBItem={id:string;name:string;start:string;end:string|null;rain:number|null;precipitation:boolean;weatherLabel:string;alternatives:WeatherAlternative[];durationMinutes:number;usedEstimatedDuration:boolean}
type Input={day:string;localToday:string;localClock:string;now:number;savedAt:string;hourly?:Hourly;stops:readonly Place[];places:readonly Place[]}

export const weatherPlanBRainThreshold=60
export const weatherPlanBMaxDistanceMeters=1500
const hour=3600000
const outdoorCategories=new Set(['sight','viewpoint','area'])
const shelteredCategories=new Set(['culture','cafe','food','bar','thermal'])
const wetCodes=new Set([51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99])
function clockMinutes(value:string|null|undefined):number|null{
  const match=value?.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/)
  return match?Number(match[1])*60+Number(match[2]):null
}
function clockText(minutes:number):string{
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')
}
function validPoint(point:Point|null):point is Point{
  return !!point&&Number.isFinite(point.lat)&&Number.isFinite(point.lng)&&Math.abs(point.lat)<=90&&Math.abs(point.lng)<=180&&!(point.lat===0&&point.lng===0)
}
function distance(from:Point|null,to:Point|null):number|null{
  if(!validPoint(from)||!validPoint(to))return null
  const rad=Math.PI/180
  const a=Math.sin((to.lat-from.lat)*rad/2)**2+Math.cos(from.lat*rad)*Math.cos(to.lat*rad)*Math.sin((to.lng-from.lng)*rad/2)**2
  return Math.round(12742000*Math.asin(Math.min(1,Math.sqrt(Math.max(0,a)))))
}
export function buildWeatherPlanB(input:Input):WeatherPlanBItem[]{
  const saved=Date.parse(input.savedAt)
  if(!Number.isFinite(input.now)||!Number.isFinite(saved)||input.now-saved>24*hour||saved-input.now>5*60000||input.day<input.localToday||!input.hourly?.time?.length)return []
  const currentMinute=input.day===input.localToday?clockMinutes(input.localClock):null
  const hourly=input.hourly
  const result:WeatherPlanBItem[]=[]
  const plannedIds=new Set(input.stops.map(stop=>stop.id))
  for(const stop of input.stops){
    if(stop.visited||!outdoorCategories.has(stop.category||''))continue
    const start=clockMinutes(stop.start),end=clockMinutes(stop.end)
    if(start===null||end!==null&&end<=start||stop.end&&end===null)continue
    const effectiveStart=Math.max(start,currentMinute??start)
    const finish=end??Math.min(start+60,1440)
    if(effectiveStart>=finish)continue
    let rain:number|null=null,precipitation=false,storm=false,snow=false
    for(let i=0;i<hourly.time!.length;i++){
      const time=hourly.time![i]
      if(typeof time!=='string'||!time.startsWith(input.day+'T'))continue
      const minute=clockMinutes(time.slice(11))
      if(minute===null||minute>=finish||minute+60<=effectiveStart)continue
      const probability=hourly.precipitation_probability?.[i],code=hourly.weather_code?.[i]
      if(typeof probability==='number'&&Number.isFinite(probability)&&probability>=0&&probability<=100)rain=Math.max(rain??0,probability)
      if(typeof code==='number'&&wetCodes.has(code)){precipitation=true;storm||=[95,96,99].includes(code);snow||=[71,73,75,77,85,86].includes(code)}
    }
    if(!precipitation&&(rain===null||rain<weatherPlanBRainThreshold))continue
    const duration=end===null?30:finish-effectiveStart
    const alternatives:WeatherAlternative[]=[]
    for(const place of input.places){
      const category=place.category||''
      if(place.visited||place.day||place.start||place.end||plannedIds.has(place.id)||!shelteredCategories.has(category))continue
      const meters=distance(stop.point,place.point)
      if(meters===null||meters>weatherPlanBMaxDistanceMeters)continue
      const available=openingMinutesAvailable(place.hours,input.day,clockText(effectiveStart))
      if(available===null||available<duration)continue
      alternatives.push({id:place.id,name:place.name,category,distanceMeters:meters})
    }
    alternatives.sort((a,b)=>a.distanceMeters-b.distanceMeters||a.name.localeCompare(b.name,'de'))
    result.push({id:stop.id,name:stop.name,start:clockText(effectiveStart),end:end===null?null:clockText(finish),rain,precipitation,weatherLabel:storm?'Gewitter möglich':snow?'Schnee möglich':precipitation?'Niederschlag möglich':'Erhöhte Regenwahrscheinlichkeit',alternatives:alternatives.slice(0,3),durationMinutes:duration,usedEstimatedDuration:end===null})
  }
  return result
}
