import type { BookingKind, BookingTarget } from './bookings'

type Input={title:string;provider:string;date:string|null;kind:BookingKind|null}
export type BookingSuggestion={target:BookingTarget;score:number;strong:boolean}
export type BookingMatch={suggestions:BookingSuggestion[];automatic:BookingTarget|null}
const filler=new Set(['ticket','tickets','buchung','booking','reservierung','reservation','eintritt','eintrittskarte','karte','karten','the','of','and','der','die','das','den','des','am','an','im','in','zu','von','nach','fur','fuer','und','mit','für','at','to','from','flight','flug','zug','train','bahn','ice','ic','ec','bus','transfer','hotel','unterkunft','aktivitat','activity','veranstaltung','event','hbf','hauptbahnhof','bahnhof','station','airport','flughafen','terminal','gate'])
const genericNames=new Set(['museum','park','theater','theatre','hotel','restaurant','cafe','bar','city','zentrum','center','centre','station','airport','bahnhof','flughafen','unterkunft','ticket','tour'])
export function normalizeBookingSearch(text:string):string{
  return text.toLowerCase().replace(/ß/g,'ss').normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
function words(text:string):string[]{return text.split(' ').filter(Boolean)}
function meaningful(text:string):string[]{return [...new Set(words(text).filter(word=>word.length>=2&&!filler.has(word)))]}
function phrase(haystack:string,needle:string):boolean{return !!needle&&(' '+haystack+' ').includes(' '+needle+' ')}
function hasCode(title:string,rawCode:string|undefined):boolean{
  const code=normalizeBookingSearch(rawCode||'').replace(/ /g,'')
  if(code.length<3||!/\p{L}/u.test(code)||!/\p{N}/u.test(code))return false
  const tokens=words(title)
  for(let i=0;i<tokens.length;i++){
    let combined=''
    for(let j=i;j<tokens.length&&combined.length<code.length&&j<i+4;j++){
      combined+=tokens[j]
      if(combined===code)return true
    }
  }
  return false
}
function compatible(input:BookingKind|null,target?:BookingKind):boolean{
  if(!input||input==='other'||!target||target==='other'||input===target)return true
  return (input==='event'||input==='activity')&&(target==='event'||target==='activity')
}
function dateMatches(date:string|null,target:BookingTarget):boolean{
  return !date||!target.date||(date>=target.date&&date<=(target.dateEnd||target.date))
}
function dateBonus(date:string|null,target:BookingTarget):number{return date&&target.date&&dateMatches(date,target)?5:0}
function targetName(target:BookingTarget):string{
  return normalizeBookingSearch(target.name||target.label.replace(/^(?:Unterkunft|Ort|Aktivität|Verbindung):\s*/i,''))
}
function scoreName(title:string,provider:string,target:BookingTarget):{score:number;strong:boolean}|null{
  const name=targetName(target), wanted=meaningful(name), query=meaningful(title)
  if(!wanted.length||!query.length||wanted.length===1&&genericNames.has(wanted[0]))return null
  const querySet=new Set(query), matches=wanted.filter(word=>querySet.has(word))
  const substantial=wanted.length>=2||wanted.some(word=>word.length>=4)
  if(substantial&&title===name)return {score:100,strong:true}
  if(substantial&&phrase(title,name))return {score:96,strong:true}
  if(wanted.length>=2&&matches.length===wanted.length)return {score:92,strong:true}
  const combined=new Set([...query,...meaningful(provider)])
  if(wanted.length>=2&&matches.length>=1&&wanted.every(word=>combined.has(word)))return {score:89,strong:true}
  // A partial overlap with at least two meaningful words is useful, but a common
  // brand or city alone must never silently assign a booking to the wrong branch.
  if(matches.length>=2&&matches.length/wanted.length>=.5){
    const coversTitle=query.every(word=>wanted.includes(word))
    if(matches.length>=3&&matches.length/wanted.length>=.75&&coversTitle)return {score:88,strong:true}
    return {score:70+Math.round(10*matches.length/wanted.length),strong:false}
  }
  const assisted=wanted.filter(word=>combined.has(word))
  if(matches.length>=1&&assisted.length>=2&&assisted.length/wanted.length>=.5)return {score:68+Math.round(10*assisted.length/wanted.length),strong:false}
  return null
}
// Service names can identify a route even when the booking title contains only
// the operator. Keep these aliases explicit and local; they are not a live timetable.
function isHeathrowExpress(text:string):boolean{return phrase(text,'heathrow express')}
function hasHeathrow(text:string):boolean{return words(text).some(word=>word==='heathrow'||word==='lhr')}
function hasPaddington(text:string):boolean{return words(text).includes('paddington')}
function inferredTransport(title:string,provider:string):BookingKind|null{
  const combined=title+' '+provider
  if(isHeathrowExpress(combined))return 'train'
  const tokens=words(combined)
  if(tokens.some(word=>['flug','flight','airways','airline','airlines'].includes(word)))return 'flight'
  if(tokens.some(word=>['bahn','rail','railway','train','zug','ice','ic','ec'].includes(word)))return 'train'
  if(tokens.some(word=>['bus','ferry','fahre','transfer'].includes(word)))return 'transfer'
  return null
}
function scoreConnection(title:string,provider:string,target:BookingTarget,input:Input):{score:number;strong:boolean}|null{
  if(hasCode(title,target.connectionNumber))return {score:110,strong:true}
  const identifier=normalizeBookingSearch(target.connectionNumber||'')
  // A manually stored named service (e.g. "Heathrow Express") is as useful
  // as a train/flight number. Require a distinctive full name, not "Train".
  if(meaningful(identifier).length>=2&&!/\p{N}/u.test(identifier)&&(phrase(title,identifier)||phrase(provider,identifier)))return {score:108,strong:true}
  const origin=normalizeBookingSearch(target.origin||''),destination=normalizeBookingSearch(target.destination||'')
  const search=title+' '+provider
  if(target.bookingKind==='train'&&isHeathrowExpress(search)&&
    (hasHeathrow(origin)&&hasPaddington(destination)||hasPaddington(origin)&&hasHeathrow(destination)))return {score:104,strong:true}
  if(!origin||!destination)return scoreName(title,provider,target)
  const tokens=words(title)
  const originWords=meaningful(origin),destinationWords=meaningful(destination)
  const from=originWords.filter(word=>word.length>=3&&!destinationWords.includes(word)&&tokens.includes(word))
  const to=destinationWords.filter(word=>word.length>=3&&!originWords.includes(word)&&tokens.includes(word))
  // Common station/city terms shared by both endpoints cannot identify a journey by themselves.
  const sides=from.flatMap(a=>to.filter(b=>a!==b).map(b=>({a:tokens.indexOf(a),b:tokens.indexOf(b)})))
  if(sides.length){
    const ordered=sides.some(({a,b})=>a<b)
    const full=phrase(title,origin)&&phrase(title,destination)
    const travel=words(title).some(word=>['flug','flight','airways','airline','ice','ic','ec','zug','train','bahn','express','bus','transfer','fahre','ferry'].includes(word))
    return {score:ordered&&(full||travel)?91:76,strong:ordered&&(full||travel)}
  }
  // With the exact travel day and matching transport type, show sensible
  // alternatives even when the actual provider is not stored. A single
  // endpoint, or date/type alone, is never conclusive enough to auto-select.
  const transport=input.kind&&input.kind!=='other'?input.kind:inferredTransport(title,provider)
  if(!transport||transport!==target.bookingKind||!input.date||input.date!==target.date)return null
  const searchWords=meaningful(search)
  const endpointOverlap=[...originWords,...destinationWords].some(word=>word.length>=3&&!genericNames.has(word)&&searchWords.includes(word))
  return {score:endpointOverlap?74:55,strong:false}
}
export function matchBookingTargets(input:Input,targets:readonly BookingTarget[]):BookingMatch{
  const title=normalizeBookingSearch(input.title),provider=normalizeBookingSearch(input.provider)
  if(title.length<3)return {suggestions:[],automatic:null}
  const suggestions:BookingSuggestion[]=[]
  for(const target of targets){
    if(!compatible(input.kind,target.bookingKind)||!dateMatches(input.date,target))continue
    const result=target.kind==='connection'?scoreConnection(title,provider,target,input):scoreName(title,provider,target)
    if(result)suggestions.push({target,score:result.score+dateBonus(input.date,target),strong:result.strong})
  }
  suggestions.sort((a,b)=>b.score-a.score||a.target.label.localeCompare(b.target.label,'de')||a.target.id.localeCompare(b.target.id))
  const first=suggestions[0],second=suggestions[1]
  const automatic=first?.strong&&(!second||!second.strong&&first.score-second.score>=14)?first.target:null
  return {suggestions:suggestions.slice(0,5),automatic}
}
