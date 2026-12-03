import {describe,it,expect} from 'vitest'
import {tflLiveScope,tflLiveQuery,getTflLiveSession,setTflLiveActivation,saveTflLiveSnapshot,freshTflRows,shouldRefreshTfl} from './live-session'
import type {Movement} from './model'
const c={line:'Circle',from:'South Kensington',to:'Embankment',headsign:'Hammersmith',vehicleType:'SUBWAY',departureEpoch:100}
describe('TfL live session',()=>{
 it('ignores changes to planned departure time',()=>{
  expect(tflLiveQuery({...c,departureEpoch:200})).toBe(tflLiveQuery(c))
 })
 it('keeps auto activation but not mismatched route predictions on line change',()=>{
  const scope=tflLiveScope('trip-a',c),query=tflLiveQuery(c)
  setTflLiveActivation(scope,true)
  saveTflLiveSnapshot(scope,query,{rows:[],verifiedIds:[],updated:'2026-12-03T13:17:00Z'})
  expect(getTflLiveSession(scope,query)?.snapshot?.updated).toBe('2026-12-03T13:17:00Z')
  const other={...c,line:'District',headsign:'Upminster'}
  expect(getTflLiveSession(tflLiveScope('trip-a',other),tflLiveQuery(other))?.auto).toBe(true)
  expect(getTflLiveSession(scope,tflLiveQuery(other))?.snapshot).toBeUndefined()
  expect(getTflLiveSession(tflLiveScope('trip-b',c),query)).toBeUndefined()
  setTflLiveActivation(scope,false)
  expect(getTflLiveSession(scope,query)?.auto).toBe(false)
 })
 it('rejects expired or already passed predictions and retries sooner',()=>{
  const now=Date.parse('2026-12-03T13:17:00Z')
  const row={expected:new Date(now+60000).toISOString(),expiresAt:new Date(now+10000).toISOString()} as Movement
  expect(freshTflRows([row],now)).toHaveLength(1)
  expect(freshTflRows([row],now+10000)).toHaveLength(0)
  expect(shouldRefreshTfl(now,true,now+10000)).toBe(false)
  expect(shouldRefreshTfl(now,false,now+10000)).toBe(true)
  expect(shouldRefreshTfl(now,true,now+30000)).toBe(true)
 })
})
