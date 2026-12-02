import {describe,it,expect} from 'vitest'
import {tflCandidates} from './match'
import {tflMovements} from './normalize'
const now=Date.parse('2026-12-02T17:00:00Z')
const planned={line:'Victoria line',from:'Euston',headsign:'Brixton'}
const prediction={naptanId:'940GZZLUEUS',lineName:'Victoria',lineId:'victoria',destinationName:'Brixton',expectedArrival:'2026-12-02T17:03:00Z',timeToLive:'2026-12-02T17:03:30Z'}
const candidates=(result:unknown[])=>tflCandidates(planned,'940GZZLUEUS',tflMovements({result}),now)
describe('TfL candidate predictions',()=>{
 it('matches station, line and destination without claiming delay',()=>expect(candidates([prediction])[0]).toMatchObject({delayMinutes:null,scheduled:null}))
 it('rejects opposite direction',()=>expect(candidates([{...prediction,destinationName:'Walthamstow Central'}])).toEqual([]))
 it('rejects expired predictions',()=>expect(candidates([{...prediction,timeToLive:'2026-12-02T16:59:00Z'}])).toEqual([]))
 it('rejects other stations',()=>expect(candidates([{...prediction,naptanId:'other'}])).toEqual([]))
 it('keeps multiple possible trains',()=>expect(candidates([prediction,{...prediction,expectedArrival:'2026-12-02T17:02:00Z'}])).toHaveLength(2))
})
