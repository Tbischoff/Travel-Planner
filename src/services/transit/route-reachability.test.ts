import {describe,it,expect} from 'vitest'
import {parseTflRouteSequence,tflReachableCandidates} from './match'
import type {Movement} from './model'
const names={SK:'South Kensington Underground Station',EM:'Embankment Underground Station',TH:'Tower Hill Underground Station',BK:'Barking Underground Station',RI:'Richmond Underground Station',EA:'Ealing Broadway Underground Station'}
const sequence=(direction:'inbound'|'outbound',routes:string[][])=>parseTflRouteSequence({orderedLineRoutes:routes.map(naptanIds=>({naptanIds})),stopPointSequences:[{stopPoint:Object.entries(names).map(([id,name])=>({id,name}))}]},direction)
const inbound=sequence('inbound',[['SK','EM','TH','BK']])
const outbound=sequence('outbound',[['EM','SK','RI'],['EM','SK','EA']])
const now=Date.parse('2026-12-02T22:35:00Z')
const connection={line:'District',from:'South Kensington',to:'Embankment Tube Station',headsign:'Upminster',vehicleType:'SUBWAY'}
function movement(destinationId:string,direction:string,minutes:number):Movement{
 return {provider:'tfl',id:destinationId,stationId:'SK',kind:'arrival',line:'District',direction,destinationId,destination:names[destinationId as keyof typeof names]||'',mode:'tube',origin:'',scheduled:null,expected:new Date(now+minutes*60000).toISOString(),delayMinutes:null,platform:'2',scheduledPlatform:null,cancelled:null,freshness:'prediction',retrievedAt:new Date(now).toISOString(),expiresAt:new Date(now+60000).toISOString()}
}
describe('TfL route reachability',()=>{
 it('accepts Tower Hill and Barking but not Richmond and Ealing Broadway',()=>{
  const board=[movement('TH','inbound',2),movement('BK','inbound',5),movement('RI','outbound',8),movement('EA','outbound',10)]
  expect(tflReachableCandidates(connection,'SK',board,[inbound,outbound],now).map(m=>m.id)).toEqual(['TH','BK'])
 })
 it('rejects uncertain branches and wrong direction',()=>{
  const ambiguous=sequence('inbound',[['SK','EM','BK'],['SK','TH','BK']])
  expect(tflReachableCandidates(connection,'SK',[movement('BK','inbound',5),movement('TH','outbound',2)],[ambiguous,outbound],now)).toEqual([])
 })
 it('rejects expired predictions',()=>{
  expect(tflReachableCandidates(connection,'SK',[movement('TH','inbound',-2)],[inbound],now)).toEqual([])
 })
 it('preserves conservative terminal-only matching when sequences unavailable',()=>{
  expect(tflReachableCandidates(connection,'SK',[movement('TH','inbound',2)],[],now)).toEqual([])
 })
})

describe('alternative tube lines',()=>{
 it('accepts a verified Circle train for the same destination stop',()=>{
  const circle={...movement('TH','inbound',2),line:'Circle',lineId:'circle'}
  expect(tflReachableCandidates({...connection,line:'circle'},'SK',[circle],[inbound],now).map(m=>m.id)).toEqual(['TH'])
 })
 it('does not accept an alternative without a reachable exit',()=>{
  const circle={...movement('TH','inbound',2),line:'Circle',lineId:'circle'}
  const route=sequence('inbound',[['SK','TH','EM']])
  expect(tflReachableCandidates({...connection,line:'circle'},'SK',[circle],[route],now)).toEqual([])
 })
 it('does not mix trains from different lines during verification',()=>{
  const district=movement('TH','inbound',2)
  expect(tflReachableCandidates({...connection,line:'circle'},'SK',[district],[inbound],now)).toEqual([])
 })
})
