import { describe,it,expect } from 'vitest'
import { matchDbConnection,exactStations } from './match'
import { dbMovements } from './normalize'
const planned={line:'RE 1',from:'Koblenz Hbf',headsign:'Trier Hbf',departureEpoch:Date.parse('2026-12-02T18:00:00+01:00')}
const rows=dbMovements({action:'departures',board:{departures:[{journeyId:'1',evaNumber:'8000206',timeSchedule:'2026-12-02T18:00:00+01:00',time:'2026-12-02T18:09:00+01:00',timeType:'PREVIEW',transport:{journeyDescription:'RE1'},journeyInfo:{destination:{evaNumber:'8000134'}}}],stopPlaces:[{evaNumber:'8000134',localizedNames:[{language:'deu',name:'Trier Hbf'}]}]}})
describe('conservative route matching',()=>{
 it('matches line, destination and scheduled time',()=>expect(matchDbConnection(planned,rows)?.delayMinutes).toBe(9))
 it('rejects ambiguous matches',()=>expect(matchDbConnection(planned,[...rows,...rows])).toBeNull())
 it('rejects different destinations',()=>expect(matchDbConnection({...planned,headsign:'Mainz Hbf'},rows)).toBeNull())
 it('rejects missing time',()=>expect(matchDbConnection({...planned,departureEpoch:undefined},rows)).toBeNull())
 it('rejects empty station name',()=>expect(exactStations('',[])).toEqual([]))
})
