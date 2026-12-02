import {describe,it,expect} from 'vitest'
import {tflRouteLineId,rankNearbyStops} from './match'
import type {Station} from './model'
describe('TfL line stop lookup',()=>{
 it('normalizes bus and tube line IDs',()=>{expect(tflRouteLineId('65')).toBe('65');expect(tflRouteLineId('District Line')).toBe('district');expect(tflRouteLineId('Hammersmith & City')).toBe('hammersmith-city')})
 it('rejects invalid IDs',()=>expect(tflRouteLineId('../65')).toBe(''))
 it('does not select a distant stop on the same line',()=>{const s:Station={provider:'tfl',id:'example',name:'South Kensington Underground Station',evaNumbers:[],modes:['tube'],lines:['district'],latitude:51.51,longitude:-0.17};expect(rankNearbyStops({line:'District',from:'South Kensington',headsign:'Upminster',position:{lat:51.494140,lng:-0.172989},vehicleType:'SUBWAY'},[s])[0].eligible).toBe(false)})
})
