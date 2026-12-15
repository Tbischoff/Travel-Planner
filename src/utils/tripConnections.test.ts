import { describe, expect, it } from 'vitest'
import { connectionError, connectionInstant, connectionsForDay, offsetLabel, timezoneLabel, connectionLabels, sortConnections, validConnection, type TripConnection } from './tripConnections'
const base: TripConnection = { id:'00000000-0000-4000-8000-000000000001', trip_id:'trip-a', direction:'arrival', mode:'flight', origin:'FRA', destination:'LHR', departure_date:'2027-01-01', departure_time:'10:00', departure_offset:60, arrival_date:'2027-01-01', arrival_time:'09:45', arrival_offset:0, connection_number:'LH', booking_reference:'', departure_details:'', arrival_details:'', notes:'' }
describe('trip connections', () => {
  it('uses the respective local UTC offsets rather than comparing wall clocks', () => {
    expect(connectionError(base)).toBe('')
    expect(connectionError({...base,arrival_time:'08:59'})).toContain('Ankunft')
    expect(connectionInstant('2027-01-01','10:00',60)).toBe(Date.parse('2027-01-01T09:00:00Z'))
  })
  it('accepts overnight connections and shows both affected days', () => {
    const row={...base,departure_time:'23:00',arrival_date:'2027-01-02',arrival_time:'01:00'}
    expect(connectionError(row)).toBe('')
    expect(connectionsForDay([row],'2027-01-01')).toEqual([row])
    expect(connectionsForDay([row],'2027-01-02')).toEqual([row])
    expect(connectionsForDay([row],'2027-01-03')).toEqual([])
  })
  it('validates input and trip ownership of cached records', () => {
    expect(validConnection(base,'trip-a')).toBe(true)
    expect(validConnection(base,'trip-b')).toBe(false)
    expect(validConnection({...base,origin:''},'trip-a')).toBe(false)
    expect(connectionError({...base,departure_date:'2027-02-30'})).not.toBe('')
    expect(connectionError({...base,departure_offset:900})).not.toBe('')
  })
  it('uses transport-specific terminology and keeps numeric offsets unambiguous', () => {
    expect(connectionLabels.flight.departure).toBe('Abflug')
    expect(connectionLabels.train.departureDetails).toContain('Gleis')
    expect(connectionLabels.ferry.departureDetails).toContain('Terminal')
    expect(connectionError({...base,arrival_time:'08:59'})).toContain('Abflug')
    expect(timezoneLabel(0)).toBe('GMT+00:00 · WEZ (WET)')
    expect(timezoneLabel(60)).toContain('GMT+01:00 · MEZ (CET)')
    expect(timezoneLabel(120)).toContain('MESZ (CEST)')
    expect(timezoneLabel(345)).toContain('GMT+05:45')
    expect(timezoneLabel(75)).toBe('GMT+01:15')
  })
  it('sorts by departure instant and displays fractional offsets', () => {
    const later={...base,id:'later',departure_time:'12:00',arrival_time:'13:00'}
    expect(sortConnections([later,base])).toEqual([base,later])
    expect(offsetLabel(330)).toBe('GMT+05:30')
    expect(offsetLabel(-210)).toBe('GMT−03:30')
  })
})
