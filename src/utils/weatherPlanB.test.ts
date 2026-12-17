import { describe,expect,it } from 'vitest'
import { buildWeatherPlanB } from './weatherPlanB'
const day='2027-01-02',now=Date.parse('2027-01-01T10:00:00Z')
const stop={id:'sight',name:'Aussicht',category:'viewpoint',point:{lat:51.5,lng:-0.12},day,visited:false,start:'09:30',end:'11:00',hours:null}
const museum={id:'museum',name:'Museum',category:'culture',point:{lat:51.504,lng:-0.12},day:null,visited:false,start:null,end:null,hours:'Täglich 09:00-18:00'}
const cafe={...museum,id:'cafe',name:'Café',category:'cafe',point:{lat:51.501,lng:-0.12}}
const base={day,localToday:'2027-01-01',localClock:'10:00',now,savedAt:new Date(now).toISOString(),hourly:{time:[day+'T09:00',day+'T10:00',day+'T11:00'],precipitation_probability:[20,80,100],weather_code:[2,61,65]},stops:[stop],places:[museum,cafe]}
describe('weather Plan B',()=>{
  it('uses the hourly visit window and ranks nearby alternatives open throughout it',()=>{
    const result=buildWeatherPlanB(base)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({rain:80,weatherLabel:'Niederschlag möglich',durationMinutes:90,start:'09:30',end:'11:00'})
    expect(result[0].alternatives.map(item=>item.id)).toEqual(['cafe','museum'])
  })
  it('does not use weather after the visit, missing forecasts or stale weather',()=>{
    expect(buildWeatherPlanB({...base,stops:[{...stop,end:'10:00'}]})).toEqual([])
    expect(buildWeatherPlanB({...base,hourly:undefined})).toEqual([])
    expect(buildWeatherPlanB({...base,savedAt:'2026-12-30T10:00:00Z'})).toEqual([])
    expect(buildWeatherPlanB({...base,localToday:'2027-01-03'})).toEqual([])
  })
  it('requires an unvisited unplanned nearby place with verified opening hours',()=>{
    const places=[{...museum,id:'unknown',hours:null},{...museum,id:'closed',hours:'Täglich 12:00-18:00'},{...museum,id:'closing',hours:'Täglich 09:00-10:00'},{...museum,id:'planned',day},{...museum,id:'visited',visited:true},{...museum,id:'far',point:{lat:52,lng:-0.12}},{...museum,id:'outdoors',category:'viewpoint'}]
    expect(buildWeatherPlanB({...base,places})[0].alternatives).toEqual([])
    expect(buildWeatherPlanB({...base,stops:[{...stop,visited:true}]})).toEqual([])
    expect(buildWeatherPlanB({...base,stops:[{...stop,category:'culture'}]})).toEqual([])
  })
  it('handles rain probability alone and only the remaining visit on the current day',()=>{
    const input={...base,localToday:day,localClock:'10:15',hourly:{time:[day+'T10:00'],precipitation_probability:[60]}}
    expect(buildWeatherPlanB(input)[0]).toMatchObject({rain:60,start:'10:15',durationMinutes:45})
    expect(buildWeatherPlanB({...input,localClock:'11:00'})).toEqual([])
    expect(buildWeatherPlanB({...base,stops:[{...stop,end:null}]} )[0]).toMatchObject({durationMinutes:30,usedEstimatedDuration:true})
  })
})
