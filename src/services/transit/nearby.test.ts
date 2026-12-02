import {describe,it,expect} from 'vitest'
import {rankNearbyStops} from './match'
import type {Station} from './model'
const c={line:'65',from:'Kew Road / Victoria Gate (Stop D)',headsign:'Kingston',position:{lat:51.48,lng:-0.29},vehicleType:'BUS'}
const s:Station={provider:'tfl',id:'test-D',name:'Kew Road / Victoria Gate',evaNumbers:[],modes:['bus'],lines:['65'],stopLetter:'D',latitude:51.48,longitude:-0.29}
describe('geographic station matching',()=>{
 it('requires the correct letter and line',()=>expect(rankNearbyStops(c,[s,{...s,id:'test-R',stopLetter:'R'},{...s,id:'other-line',lines:['33']}]).filter(x=>x.eligible).map(x=>x.station.id)).toEqual(['test-D']))
 it('rejects far away stops',()=>expect(rankNearbyStops(c,[{...s,latitude:51.49}])[0].eligible).toBe(false))
 it('does not silently select between equally eligible stops',()=>expect(rankNearbyStops(c,[s,{...s,id:'other'}]).filter(x=>x.eligible)).toHaveLength(2))
})
