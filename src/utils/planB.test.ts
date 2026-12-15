import { describe, expect, it } from 'vitest'
import { buildPlanB } from './planB'
const t=(hour:number,minute:number)=>Date.UTC(2027,0,1,hour,minute)
const now=t(8,0)
const from={id:'place:a',name:'Museum',start:t(9,0),end:t(10,0),flexible:true,visited:false}
const to={id:'activity:b',name:'Termin',start:t(10,15),end:t(11,0),flexible:false,visited:false}
const walk={durationMillis:20*60000,mode:'walking' as const,alternatives:{walk:20*60000,transit:12*60000}}
describe('Plan B',()=>{
  it('shortens only a flexible visit enough to restore the requested buffer',()=>{
    const result=buildPlanB([from,to],()=>walk,10,now)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({kind:'shorten',oldEnd:t(10,0),newEnd:t(9,45),savedMinutes:15,beforeBuffer:-5,afterBuffer:10})
    expect(buildPlanB([{...from,flexible:false},to],()=>walk,10,now)).toEqual([])
  })
  it('prefers a calculated faster mode when it actually restores the required buffer',()=>{
    const result=buildPlanB([from,{...to,start:t(10,25)}],()=>({...walk,durationMillis:40*60000,alternatives:{walk:40*60000,transit:10*60000}}),10,now)
    expect(result[0]).toMatchObject({kind:'mode',mode:'transit',savedMinutes:30,beforeBuffer:-15,afterBuffer:15})
  })
  it('does not suggest insufficient minimum visit length, including a delayed start',()=>{
    expect(buildPlanB([{...from,start:t(9,40)},to],()=>walk,10,now)).toEqual([])
    expect(buildPlanB([{...from,earliestVisitStart:t(9,35)},to],()=>walk,10,now)).toEqual([])
  })
  it('does not use missing or invalid durations, completed visits or elapsed transitions',()=>{
    expect(buildPlanB([from,to],()=>undefined,10,now)).toEqual([])
    expect(buildPlanB([from,to],()=>({...walk,durationMillis:NaN}),10,now)).toEqual([])
    expect(buildPlanB([{...from,visited:true},to],()=>walk,10,now)).toEqual([])
    expect(buildPlanB([from,{...to,visited:true}],()=>walk,10,now)).toEqual([])
    expect(buildPlanB([from,to],()=>walk,10,t(10,1))).toEqual([])
    expect(buildPlanB([from,{...to,start:t(10,45)}],()=>walk,10,now)).toEqual([])
  })
})
