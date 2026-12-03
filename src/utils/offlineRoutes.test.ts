import { describe, expect, it } from 'vitest'
import { offlineLegMode, savedLegIndex, validCoordinates, validOfflineRoute } from './offlineRoutes'
const row = {schema:2,planSignature:'plan',segments:[{mode:'walking',coordinates:[[7,50],[7.1,50.1]],instructions:[]}],metrics:[{mode:'walking',distanceMeters:100,durationMillis:60000}]}
describe('offline route integrity',()=>{
  it('distinguishes global modes while respecting explicit stop overrides',()=>{
    expect(offlineLegMode('walking','auto',true)).toBe('walking')
    expect(offlineLegMode('transit','auto',true)).toBe('transit')
    expect(offlineLegMode('auto','auto',true)).toBe('auto')
    expect(offlineLegMode('walking','car',true)).toBe('driving')
    expect(offlineLegMode('transit','walk',true)).toBe('walking')
    expect(offlineLegMode('walking','car',false)).toBe('walking')
  })
  it('never assigns a saved leg across a skipped stop',()=>{
    const keys=['start-hotel','A','B','C','end-hotel']
    expect(savedLegIndex(keys,'B','C')).toBe(2)
    expect(savedLegIndex(keys,'A','C')).toBe(-1)
    expect(savedLegIndex(keys,'start-hotel','A')).toBe(0)
    expect(savedLegIndex(keys,'C','end-hotel')).toBe(3)
    expect(savedLegIndex(keys,'start-location','A')).toBe(-1)
  })
  it('rejects missing and invalid coordinates but permits zero',()=>{
    expect(validCoordinates(null,null)).toBe(false)
    expect(validCoordinates('',7)).toBe(false)
    expect(validCoordinates(91,7)).toBe(false)
    expect(validCoordinates(0,0)).toBe(true)
  })
  it('rejects old, stale, incomplete and inconsistent packages',()=>{
    expect(validOfflineRoute(row,'plan',1,true)).toBe(true)
    expect(validOfflineRoute({...row,schema:1},'plan',1)).toBe(false)
    expect(validOfflineRoute(row,'changed',1)).toBe(false)
    expect(validOfflineRoute(row,'plan',2)).toBe(false)
    expect(validOfflineRoute({...row,segments:[{...row.segments[0],coordinates:[[7,50]]}]},'plan',1)).toBe(false)
    expect(validOfflineRoute({...row,metrics:[{...row.metrics[0],mode:'transit'}]},'plan',1)).toBe(false)
    expect(validOfflineRoute({...row,metrics:[{...row.metrics[0],durationMillis:-1}]},'plan',1)).toBe(false)
    expect(validOfflineRoute({...row,segments:[{...row.segments[0],instructions:undefined}]},'plan',1,true)).toBe(false)
  })
})
