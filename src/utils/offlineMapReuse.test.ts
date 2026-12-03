import { describe, expect, it } from 'vitest'
import { coversMap, chooseMapJobs, type OfflineMapJob } from './offlineMapReuse'
const request={min_lat:51.4,max_lat:51.6,min_lon:-0.3,max_lon:0.1,max_zoom:15}
const now=Date.parse('2026-12-03T12:00:00Z')
const job=(patch:Partial<OfflineMapJob> = {}):OfflineMapJob=>({ ...request,id:'job',status:'ready',map_url:'trip/job.pmtiles',created_at:'2026-12-03T11:50:00Z',...patch })
describe('offline map reuse',()=>{
  it('accepts equal coverage and larger coverage at sufficient zoom',()=>{
    expect(coversMap(request,request)).toBe(true)
    expect(coversMap({...request,min_lat:51.3,max_zoom:16},request)).toBe(true)
  })
  it('rejects partial coverage, low zoom and unknown metadata',()=>{
    expect(coversMap({...request,min_lon:-0.2},request)).toBe(false)
    expect(coversMap({...request,max_zoom:14},request)).toBe(false)
    expect(coversMap(null,request)).toBe(false)
    expect(coversMap({...request,min_lat:NaN},request)).toBe(false)
  })
  it('accepts insignificant double-precision serialization differences at each boundary',()=>{
    const requested={min_lat:47.448135600000006,max_lat:47.565486500000004,min_lon:18.979669999999998,max_lon:19.151569700000003,max_zoom:15}
    expect(coversMap({min_lat:47.44813560000001,max_lat:47.5654865,min_lon:18.97967,max_lon:19.1515697,max_zoom:15},requested)).toBe(true)
    const london={min_lat:51.4324691,max_lat:51.5622723,min_lon:-0.350908374,max_lon:-0.029194526,max_zoom:15}
    expect(coversMap({...london,min_lat:london.min_lat+1e-14,max_lat:london.max_lat-1e-14,min_lon:london.min_lon+1e-15,max_lon:london.max_lon-1e-15},london)).toBe(true)
  })
  it('still rejects genuinely smaller maps and lower zoom',()=>{
    expect(coversMap({...request,min_lat:request.min_lat+1e-9},request)).toBe(false)
    expect(coversMap({...request,max_lon:request.max_lon-1e-9},request)).toBe(false)
    expect(coversMap({...request,max_zoom:14},request)).toBe(false)
  })
  it('selects ready files newest first and ignores missing URLs',()=>{
    expect(chooseMapJobs([job({id:'older',completed_at:'2026-12-01T10:00:00Z'}),job({id:'missing',map_url:null}),job({id:'newer'})],request,now).ready.map(j=>j.id)).toEqual(['newer','older'])
  })
  it('reuses active jobs but not stale or failed jobs',()=>{
    expect(chooseMapJobs([job({status:'queued',created_at:'2026-12-02T10:00:00Z'}),job({status:'failed'}),job({id:'running',status:'processing',started_at:'2026-12-03T11:55:00Z'})],request,now).active?.id).toBe('running')
  })
  it('does not select a job with inadequate coverage',()=>{
    expect(chooseMapJobs([job({max_lon:0})],request,now)).toEqual({ready:[],active:undefined})
  })
})
