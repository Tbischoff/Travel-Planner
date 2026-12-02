import {describe,it,expect} from 'vitest'
import {tflNameKey,tflSearchTerms,tflStopLetter,tflStationMatches} from './match'
import {tflStations} from './normalize'
describe('TfL station names',()=>{
 it('removes bus stop suffix and avoids slash in search path',()=>{expect(tflSearchTerms('Kew Road / Victoria Gate (Stop D)')).toEqual(['Kew Road','Victoria Gate']);expect(tflStopLetter('Kew Road / Victoria Gate (Stop D)')).toBe('D')})
 it('matches Underground Station suffix',()=>expect(tflNameKey('South Kensington Underground Station')).toBe(tflNameKey('South Kensington')))
 it('keeps distinct station names',()=>expect(tflNameKey('South Kensington')).not.toBe(tflNameKey('High Street Kensington')))
 it('preserves both bus directions until stop letter is checked',()=>expect(tflStationMatches('Kew Road / Victoria Gate (Stop D)',tflStations({result:{matches:[{id:'D',name:'Kew Road / Victoria Gate'},{id:'R',name:'Kew Road / Victoria Gate'}]}}))).toHaveLength(2))
})
