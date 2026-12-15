export const connectionModes = { flight: 'Flug', train: 'Zug', bus: 'Bus', ferry: 'Fähre', car: 'Auto', other: 'Sonstiges' } as const
export const connectionDirections = { arrival: 'Anreise', departure: 'Abreise', transfer: 'Transfer' } as const
export type ConnectionInput = {
  direction: keyof typeof connectionDirections; mode: keyof typeof connectionModes
  origin: string; destination: string; departure_date: string; departure_time: string; departure_offset: number
  arrival_date: string; arrival_time: string; arrival_offset: number
  connection_number: string; booking_reference: string; departure_details: string; arrival_details: string; notes: string
}
export type TripConnection = ConnectionInput & { id: string; trip_id: string }
export const connectionLabels: Record<ConnectionInput['mode'], { departure: string; origin: string; destination: string; departureDetails: string; arrivalDetails: string; number: string }> = {
  flight: { departure: 'Abflug', origin: 'Abflughafen', destination: 'Zielflughafen', departureDetails: 'Terminal / Gate (Abflug)', arrivalDetails: 'Terminal / Gate (Ankunft)', number: 'Flugnummer' },
  train: { departure: 'Abfahrt', origin: 'Abfahrtsbahnhof', destination: 'Zielbahnhof', departureDetails: 'Gleis (Abfahrt)', arrivalDetails: 'Gleis (Ankunft)', number: 'Zugnummer' },
  bus: { departure: 'Abfahrt', origin: 'Abfahrtshaltestelle', destination: 'Zielhaltestelle', departureDetails: 'Bussteig / Halteposition (Abfahrt)', arrivalDetails: 'Bussteig / Halteposition (Ankunft)', number: 'Buslinie / Verbindungsnummer' },
  ferry: { departure: 'Abfahrt', origin: 'Abfahrtshafen', destination: 'Zielhafen', departureDetails: 'Terminal / Anleger (Abfahrt)', arrivalDetails: 'Terminal / Anleger (Ankunft)', number: 'Fährverbindung / Nummer' },
  car: { departure: 'Abfahrt', origin: 'Startort', destination: 'Zielort', departureDetails: 'Treffpunkt / Abholort', arrivalDetails: 'Parkplatz / Zieladresse', number: 'Referenz (optional)' },
  other: { departure: 'Abfahrt', origin: 'Startort', destination: 'Zielort', departureDetails: 'Details zur Abfahrt', arrivalDetails: 'Details zur Ankunft', number: 'Verbindungsnummer' },
}
export const timezoneHelp = 'Die GMT-Abweichung gilt für die Ortszeit am jeweiligen Reisedatum. MEZ/CET = GMT+01:00, MESZ/CEST = GMT+02:00, GMT = GMT+00:00, BST = GMT+01:00. Sommerzeit und lokale Regeln beachten. Die Kürzel sind Beispiele für denselben Offset, keine automatisch umstellenden Zeitzonen. Für die Zeitberechnung entspricht der GMT-Offset dem UTC-Offset.'
const offsetExamples: Record<number,string> = {
  [-720]: 'Baker-/Howlandinseln', [-660]: 'Amerikanisch-Samoa (SST)', [-600]: 'Hawaii (HST)', [-540]: 'Alaska (AKST)', [-480]: 'Pacific (PST)', [-420]: 'Mountain (MST) / Pacific (PDT)', [-360]: 'Central (CST) / Mountain (MDT)', [-300]: 'Eastern (EST) / Central (CDT)', [-240]: 'Atlantic (AST) / Eastern (EDT)', [-210]: 'Neufundland (NST)', [-180]: 'Brasília (BRT) / Argentinien (ART)', [-150]: 'Neufundland (NDT)', [-120]: 'Südgeorgien', [-60]: 'Azoren (AZOT)',
  0: 'WEZ (WET)', 60: 'MEZ (CET) / BST / WEST', 120: 'MESZ (CEST) / OEZ (EET)', 180: 'Moskau (MSK) / EEST', 210: 'Iran (IRST)', 240: 'Golf (GST)', 270: 'Afghanistan (AFT)', 300: 'Pakistan (PKT)', 330: 'Indien (IST)', 345: 'Nepal (NPT)', 360: 'Bangladesch (BST)', 390: 'Myanmar (MMT)', 420: 'Indochina (ICT)', 480: 'China (CST) / Singapur (SGT)', 525: 'Eucla (ACWST)', 540: 'Japan (JST) / Korea (KST)', 570: 'Australien (ACST)', 600: 'Australien (AEST)', 630: 'Australien (ACDT)', 660: 'Australien (AEDT)', 720: 'Neuseeland (NZST)', 765: 'Chatham (CHAST)', 780: 'Neuseeland (NZDT)', 825: 'Chatham (CHADT)', 840: 'Line Islands (LINT)',
}
export function timezoneLabel(offset: number): string {
  return offsetLabel(offset) + (offsetExamples[offset] ? ' · ' + offsetExamples[offset] : '')
}
export function connectionInstant(date: string, time: string, offset: number): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time) || !Number.isInteger(offset) || offset < -720 || offset > 840) return NaN
  const stamp = Date.parse(date + 'T' + time.slice(0,5) + ':00Z')
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10) !== date) return NaN
  return stamp - offset * 60000
}
export function connectionError(c: ConnectionInput): string {
  if (!Object.prototype.hasOwnProperty.call(connectionModes,c.mode) || !Object.prototype.hasOwnProperty.call(connectionDirections,c.direction)) return 'Ungültige Verbindungsart.'
  if (typeof c.origin !== 'string' || typeof c.destination !== 'string' || !c.origin.trim() || !c.destination.trim() || c.origin.length > 200 || c.destination.length > 200) return 'Start und Ziel sind erforderlich (max. 200 Zeichen).'
  const start = connectionInstant(c.departure_date,c.departure_time,c.departure_offset)
  const end = connectionInstant(c.arrival_date,c.arrival_time,c.arrival_offset)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'Bitte gültige Datumsangaben, Uhrzeiten und GMT-Abweichungen eingeben.'
  if (end < start) return 'Die Ankunft darf nicht vor ' + (c.mode === 'flight' ? 'dem Abflug' : 'der Abfahrt') + ' liegen (Zeitzonen beachten).'
  for (const [value,max] of [[c.connection_number,100],[c.booking_reference,200],[c.departure_details,300],[c.arrival_details,300],[c.notes,2000]] as const) {
    if (typeof value !== 'string' || value.length > max) return 'Ein Textfeld ist ungültig oder zu lang.'
  }
  return ''
}
export function sortConnections(rows: TripConnection[]): TripConnection[] {
  return [...rows].sort((a,b) => connectionInstant(a.departure_date,a.departure_time,a.departure_offset) - connectionInstant(b.departure_date,b.departure_time,b.departure_offset) || a.id.localeCompare(b.id))
}
export function connectionsForDay(rows: TripConnection[], date: string): TripConnection[] {
  return sortConnections(rows.filter(c => c.departure_date === date || c.arrival_date === date))
}
export function offsetLabel(offset: number): string {
  return 'GMT' + (offset < 0 ? '−' : '+') + String(Math.floor(Math.abs(offset)/60)).padStart(2,'0') + ':' + String(Math.abs(offset)%60).padStart(2,'0')
}
export function connectionDate(date: string): string { return date.split('-').reverse().join('.') }
export function validConnection(value: unknown, tripId: string): value is TripConnection {
  if (!value || typeof value !== 'object') return false
  const row = value as TripConnection
  return typeof row.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id) && row.trip_id === tripId && !connectionError(row)
}
