import { describe, expect, it } from 'vitest'
import { departureForecast, forecastMinutes, forecastTime, localStayInstant } from './departureForecast'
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
