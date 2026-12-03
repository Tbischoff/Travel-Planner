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
