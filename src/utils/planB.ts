export type PlanBMode = 'walk' | 'transit'
type Stop = { id: string; name: string; start: number | null; earliestVisitStart?:number|null; end: number | null; flexible: boolean; visited: boolean }
type Leg = { durationMillis: number; mode: 'walking' | 'transit' | 'driving'; alternatives?: { walk: number | null; transit: number | null } }
type Common = { id: string; fromId: string; toId: string; fromName: string; toName: string; beforeBuffer: number; afterBuffer: number }
export type PlanBProposal = Common & (
  { kind: 'shorten'; newEnd: number; oldEnd: number; savedMinutes: number } |
  { kind: 'mode'; mode: PlanBMode; savedMinutes: number }
)
const minute=60000
export const minimumPlanBStay=20
function minutes(value:number|null|undefined):number|null{
  return typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.ceil(value/minute):null
}
export function buildPlanB(stops:readonly Stop[], legFor:(toId:string)=>Leg|undefined, safetyMinutes:number, now:number):PlanBProposal[]{
  if(!Number.isFinite(now)||!Number.isInteger(safetyMinutes)||safetyMinutes<0||safetyMinutes>120)return []
  const proposals:PlanBProposal[]=[]
  for(let i=1;i<stops.length;i++){
    const from=stops[i-1]!,to=stops[i]!
    if(from.visited||to.visited||from.end===null||to.start===null||!Number.isFinite(from.end)||!Number.isFinite(to.start)||from.end<now||to.start<=now)continue
    const leg=legFor(to.id),travel=minutes(leg?.durationMillis)
    if(!leg||travel===null)continue
    const available=Math.floor((to.start-from.end)/minute)
    const beforeBuffer=available-travel
    if(beforeBuffer>=safetyMinutes)continue
    const base={fromId:from.id,toId:to.id,fromName:from.name,toName:to.name,beforeBuffer}
    // Prefer changing the way of travelling rather than changing a planned visit.
    const options=(['walk','transit'] as const).flatMap(mode=>{
      const duration=minutes(leg.alternatives?.[mode])
      return duration!==null&&duration<travel&&available-duration>=safetyMinutes&&mode!==(leg.mode==='walking'?'walk':leg.mode)?[{mode,duration}]:[]
    }).sort((a,b)=>a.duration-b.duration)
    const fastest=options[0]
    if(fastest)proposals.push({...base,id:from.id+'>'+to.id+':'+fastest.mode,kind:'mode',mode:fastest.mode,afterBuffer:available-fastest.duration,savedMinutes:travel-fastest.duration})
    if(!from.flexible||from.start===null||!Number.isFinite(from.start)||from.end<from.start)continue
    const newEnd=Math.floor((to.start-(travel+safetyMinutes)*minute)/minute)*minute
    // Keep at least 20 minutes for the visit and never suggest an end in the past.
    const visitStart=Math.max(from.start,from.earliestVisitStart??from.start)
    if(newEnd<visitStart+minimumPlanBStay*minute||newEnd<=now||newEnd>=from.end)continue
    const savedMinutes=Math.ceil((from.end-newEnd)/minute)
    proposals.push({...base,id:from.id+'>'+to.id+':shorten',kind:'shorten',oldEnd:from.end,newEnd,savedMinutes,afterBuffer:Math.floor((to.start-newEnd)/minute)-travel})
  }
  return proposals
}
