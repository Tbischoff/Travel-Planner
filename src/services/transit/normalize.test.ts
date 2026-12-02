import { describe, expect, it } from 'vitest'
import { dbStations, dbMovements, tflMovements, tflNotices } from './normalize'
describe('transit normalization',()=>{
 it('preserves multiple EVAs and missing coordinates',()=>{expect(dbStations({stations:[{id:'a',evaNumbers:['8000105','8098105'],latitude:''} ]})[0]).toMatchObject({evaNumbers:['8000105','8098105'],latitude:null})})
 it('does not infer TfL punctuality',()=>{expect(tflMovements({result:[{expectedArrival:'2026-12-02T17:42:55Z'}]})[0]).toMatchObject({scheduled:null,delayMinutes:null,cancelled:null,kind:'arrival'})})
 it('computes DB delay across offsets',()=>{expect(dbMovements({action:'departures',board:{departures:[{timeType:'PREVIEW',timeSchedule:'2026-12-02T18:00:00+01:00',time:'2026-12-02T17:09:00Z'}]}})[0].delayMinutes).toBe(9)})
 it('does not infer DB punctuality from schedule',()=>{expect(dbMovements({action:'departures',board:{departures:[{timeType:'SCHEDULE',timeSchedule:'2026-12-02T18:00:00+01:00'}]}})[0].delayMinutes).toBeNull()})
 it('keeps status periods even when inactive',()=>{expect(tflNotices({result:[{lineStatuses:[{validityPeriods:[{isNow:false}]}]}]})[0].periods[0].active).toBe(false)})
})
