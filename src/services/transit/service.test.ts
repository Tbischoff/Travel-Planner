import { describe, expect, it, vi } from 'vitest'
import { searchStations, stationBoard, tflLineStops, tflStopLetterFor } from './service'
import type { Station } from './model'
const invoke=vi.hoisted(()=>vi.fn())
vi.mock('../supabase/client',()=>({supabase:{functions:{invoke}}}))
const station:Station={provider:'tfl',id:'940GZZLUSKS',name:'South Kensington',evaNumbers:[],modes:['tube'],latitude:51.49,longitude:-0.17}
describe('transit API regression (mock responses)',()=>{
  it('shares successful metadata requests without sharing live arrival boards',async()=>{
    invoke.mockReset()
    invoke.mockResolvedValueOnce({data:{provider:'tfl',action:'search',result:{total:1,matches:[{id:station.id,name:station.name,modes:['tube']}]}}})
    const [a,b]=await Promise.all([searchStations('tfl','QA South Kensington'),searchStations('tfl','QA South Kensington')])
    expect(a.stations[0].id).toBe(station.id)
    expect(b.stations[0].id).toBe(station.id)
    expect(invoke).toHaveBeenCalledTimes(1)
    const board=(expectedArrival:string)=>({data:{provider:'tfl',action:'arrivals',retrievedAt:expectedArrival,result:[{naptanId:station.id,lineId:'circle',lineName:'Circle',expectedArrival,timeToLive:expectedArrival,destinationName:'Hammersmith'}]}})
    invoke.mockResolvedValueOnce(board('2027-01-01T10:00:00Z')).mockResolvedValueOnce(board('2027-01-01T10:01:00Z'))
    expect((await stationBoard(station,'arrival'))[0].expected).toBe('2027-01-01T10:00:00Z')
    expect((await stationBoard(station,'arrival'))[0].expected).toBe('2027-01-01T10:01:00Z')
    expect(invoke).toHaveBeenCalledTimes(3)
  })
  it('keeps cached line stations isolated from caller mutations',async()=>{
    invoke.mockReset()
    invoke.mockResolvedValueOnce({data:{provider:'tfl',action:'line-stops',result:[{id:'qa-stop',commonName:'Test',modes:['bus']}]}})
    const a=await tflLineStops('qa-65')
    a[0].stopLetter='X';a[0].modes.push('tube')
    const b=await tflLineStops('qa-65')
    expect(b[0].stopLetter).toBe('')
    expect(b[0].modes).toEqual(['bus'])
    expect(invoke).toHaveBeenCalledTimes(1)
  })
  it('does not retain an unsuccessful station lookup',async()=>{
    invoke.mockReset()
    invoke.mockResolvedValueOnce({error:{message:'unavailable'}}).mockResolvedValueOnce({data:{provider:'tfl',action:'search',result:{total:1,matches:[{id:'retry',name:'Retry'}]}}})
    await expect(searchStations('tfl','QA retry')).rejects.toThrow('unavailable')
    expect((await searchStations('tfl','QA retry')).stations[0].id).toBe('retry')
    expect(invoke).toHaveBeenCalledTimes(2)
  })
  it('uses the existing stop letter without another API request',async()=>{
    invoke.mockReset()
    expect(await tflStopLetterFor({...station,stopLetter:'d'})).toBe('D')
    expect(invoke).not.toHaveBeenCalled()
  })
  it('rejects TfL departure-board requests rather than mislabeling arrivals',async()=>{
    invoke.mockReset()
    await expect(stationBoard(station,'departure')).rejects.toThrow('Ankunftsprognosen')
    expect(invoke).not.toHaveBeenCalled()
  })
})
