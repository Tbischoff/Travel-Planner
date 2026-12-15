import { describe, expect, it } from 'vitest'
import { departureForecast, forecastMinutes, forecastTime, localStayInstant, precedingConnection, transferSlack, transportSearchQuery } from './departureForecast'
import type { TripConnection } from './tripConnections'
import { stayDayTimes, stayTimeError } from './hotelStays'

const row = { departure_date: '2027-01-05', departure_time: '15:30', departure_offset: 0 }
describe('departure forecast',()=>{
  it('calculates arrival and leave time with an adjustable buffer and route duration',()=>{
    const result=departureForecast(row,120,15,45)!
    expect(forecastTime(result.readyBy,0)).toBe('05.01.2027, 13:30 Uhr')
    expect(forecastTime(result.leaveBy!,0)).toBe('05.01.2027, 12:30 Uhr')
  })
  it('handles previous-day departure and fixed time zones',()=>{
    const result=departureForecast({...row,departure_time:'01:00',departure_offset:60},120,15,45)!
    expect(forecastTime(result.leaveBy!,60)).toBe('04.01.2027, 22:00 Uhr')
    expect(new Date(result.leaveBy!).toISOString()).toBe('2027-01-04T21:00:00.000Z')
  })
  it('does not invent unknown durations or accept invalid inputs',()=>{
    expect(departureForecast(row,120,15,null)?.leaveBy).toBeNull()
    expect(departureForecast(row,-1,15,30)).toBeNull()
    expect(forecastMinutes('',1440)).toBeNull()
    expect(forecastMinutes('0',1440)).toBe(0)
    expect(forecastMinutes('1.5',1440)).toBeNull()
  })
  it('uses an earlier scheduled transit arrival conservatively',()=>{
    const result=departureForecast(row,120,15,45,Date.parse('2027-01-05T13:00:00Z'))!
    expect(forecastTime(result.leaveBy!,0)).toBe('05.01.2027, 12:15 Uhr')
  })
  it('converts hotel clocks in a known zone, including DST and skipped times',()=>{
    expect(new Date(localStayInstant('2027-07-01','10:00','Europe/Berlin')!).toISOString()).toBe('2027-07-01T08:00:00.000Z')
    expect(localStayInstant('2027-03-28','02:30','Europe/Berlin')).toBeNull()
    expect(localStayInstant('2027-01-01','10:00')).toBeNull()
  })
  it('validates optional hotel clocks and labels the actual stay day',()=>{
    const stay={stay_from:'2027-01-01',stay_until:'2027-01-05',stay_checkin_time:'15:00',stay_checkout_time:'12:00'}
    expect(stayDayTimes(stay,'2027-01-01')).toBe('Check-in ab 15:00 Uhr')
    expect(stayDayTimes(stay,'2027-01-05')).toBe('Check-out bis 12:00 Uhr')
    expect(stayDayTimes(stay,'2027-01-03')).toBe('Aufenthalt')
    expect(stayTimeError('2027-01-01','2027-01-01','15:00','12:00')).toBeTruthy()
    expect(stayTimeError('2027-01-01','2027-01-05',null,'12:00')).toBe('')
  })
})

describe('connection transfer planning',()=>{
  const flight={id:'flight',trip_id:'trip',direction:'arrival',mode:'flight',origin:'Frankfurt',destination:'London',departure_date:'2027-01-01',departure_time:'11:35',departure_offset:60,arrival_date:'2027-01-01',arrival_time:'12:30',arrival_offset:0,connection_number:'',booking_reference:'',departure_details:'',arrival_details:'',notes:''} satisfies TripConnection
  const train={...flight,id:'train',mode:'train',origin:'Koblenz',destination:'Frankfurt',departure_time:'07:30',arrival_time:'09:10',arrival_offset:60} satisfies TripConnection
  it('suggests only a close, chronologically previous, same-trip leg and compares timestamps',()=>{
    expect(precedingConnection(flight,[flight,train])).toEqual(train)
    expect(precedingConnection(flight,[flight,{...train,trip_id:'else'}])).toBeUndefined()
    expect(precedingConnection(flight,[flight,{...train,direction:'departure'}])).toBeUndefined()
    expect(precedingConnection(flight,[flight,{...train,arrival_time:'12:00'}])).toBeUndefined()
    expect(precedingConnection(flight,[flight,{...train,departure_date:'2026-12-30',arrival_date:'2026-12-30'}])).toBeUndefined()
    expect(transferSlack(departureForecast(flight,120,15,10)!.leaveBy!,train)).toBe(0)
    expect(transferSlack(departureForecast(flight,120,20,10)!.leaveBy!,train)).toBe(-5)
    expect(transferSlack(Date.parse('2027-01-01T08:15:00Z'),{...train,arrival_time:'08:10',arrival_offset:0})).toBe(5)
  })
  it('uses transport-specific search queries without doubling explicit place names',()=>{
    expect(transportSearchQuery('Frankfurt','flight')).toBe('Frankfurt Flughafen')
    expect(transportSearchQuery('Koblenz','train')).toBe('Koblenz Bahnhof')
    expect(transportSearchQuery('Koblenz Hbf','train')).toBe('Koblenz Hbf')
    expect(transportSearchQuery('London Heathrow Airport','flight')).toBe('London Heathrow Airport')
    expect(transportSearchQuery('Hauptstraße 1','car')).toBe('Hauptstraße 1')
  })
})
