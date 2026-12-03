import {describe,it,expect,vi} from 'vitest'
import {RequestCache,plannedRouteKey} from './requestCache'
describe('session request cache',()=>{
  it('shares simultaneous requests and caches successful results until expiry',async()=>{
    let now=100;const cache=new RequestCache<number>(3,()=>now);const load=vi.fn(async()=>42)
    const a=cache.get('x',10,load),b=cache.get('x',10,load)
    expect(a).toBe(b);expect(await a).toBe(42);await cache.get('x',10,load);expect(load).toHaveBeenCalledTimes(1)
    now=111;await cache.get('x',10,load);expect(load).toHaveBeenCalledTimes(2)
  })
  it('does not cache failed or invalid responses',async()=>{
    const cache=new RequestCache<number>();const load=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(0).mockResolvedValueOnce(1)
    await expect(cache.get('x',100,load)).rejects.toThrow('offline')
    await cache.get('x',100,load,{valid:v=>v>0});expect(await cache.get('x',100,load)).toBe(1);expect(load).toHaveBeenCalledTimes(3)
  })
  it('forces refresh and deduplicates concurrent live requests without retaining results',async()=>{
    const cache=new RequestCache<number>();const load=vi.fn(async()=>1)
    await cache.get('x',10000,load);await cache.get('x',10000,load,{force:true})
    await Promise.all([cache.get('live',0,load),cache.get('live',0,load)])
    await cache.get('live',0,load);expect(load).toHaveBeenCalledTimes(4)
  })
  it('bounds retained entries and can clear session data',async()=>{
    const cache=new RequestCache<number>(1);const load=vi.fn(async()=>1)
    await cache.get('a',10000,load);await cache.get('b',10000,load);await cache.get('a',10000,load)
    cache.clear();await cache.get('a',10000,load);expect(load).toHaveBeenCalledTimes(4)
  })
  it('separates route modes, scope, arrival and departure times',()=>{
    const origin={lat:50,lng:7},destination={lat:51,lng:8},r={origin,destination,travelMode:'TRANSIT',departureTime:new Date(1000000)}
    const key=plannedRouteKey(r,'trip',1000000)
    expect(plannedRouteKey({...r,travelMode:'WALKING'},'trip',1000000)).not.toBe(key)
    expect(plannedRouteKey(r,'other',1000000)).not.toBe(key)
    expect(plannedRouteKey({...r,departureTime:undefined,arrivalTime:r.departureTime},'trip',1000000)).not.toBe(key)
    expect(plannedRouteKey({...r,departureTime:new Date(2000000)},'trip',1000000)).not.toBe(key)
  })
})
