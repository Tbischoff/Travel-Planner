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
export const timezoneHelp = 'Die Städte sind Beispiele für die GMT-Abweichung am gewählten Datum zur lokalen Mittagszeit. Sommerzeit wird bei den Stadtbeispielen berücksichtigt. An Tagen mit Zeitumstellung kann die tatsächliche Abweichung zur Abflug- oder Abfahrtszeit anders sein. Bitte die passende GMT-Abweichung auswählen. Gespeichert wird der gewählte feste Offset, nicht die Stadt.'
// All currently common civil offsets, including the actual half- and quarter-hour zones.
// Keep unusual legacy offsets selectable when editing an existing record.
export const standardOffsets = [-720,-660,-600,-570,-540,-480,-420,-360,-300,-240,-210,-180,-150,-120,-60,0,60,120,180,210,240,270,300,330,345,360,390,420,480,525,540,570,600,630,660,720,765,780,825,840]
const exampleCities: readonly (readonly [string,string])[] = [
  ['Berlin','Europe/Berlin'], ['Paris','Europe/Paris'], ['Rom','Europe/Rome'], ['London','Europe/London'], ['Lissabon','Europe/Lisbon'], ['Dublin','Europe/Dublin'],
  ['Athen','Europe/Athens'], ['Helsinki','Europe/Helsinki'], ['Istanbul','Europe/Istanbul'], ['Moskau','Europe/Moscow'], ['Kairo','Africa/Cairo'], ['Kapstadt','Africa/Johannesburg'], ['Reykjavík','Atlantic/Reykjavik'], ['Accra','Africa/Accra'], ['Casablanca','Africa/Casablanca'], ['Lagos','Africa/Lagos'], ['Nairobi','Africa/Nairobi'],
  ['New York','America/New_York'], ['Toronto','America/Toronto'], ['Washington','America/New_York'], ['Chicago','America/Chicago'], ['Dallas','America/Chicago'], ['Denver','America/Denver'], ['Los Angeles','America/Los_Angeles'], ['San Francisco','America/Los_Angeles'], ['Vancouver','America/Vancouver'], ['Anchorage','America/Anchorage'], ['Honolulu','Pacific/Honolulu'],
  ['Mexiko-Stadt','America/Mexico_City'], ['Phoenix','America/Phoenix'], ['Bogotá','America/Bogota'], ['Lima','America/Lima'], ['Halifax','America/Halifax'], ['Caracas','America/Caracas'], ['Santiago','America/Santiago'], ['Buenos Aires','America/Argentina/Buenos_Aires'], ['Rio de Janeiro','America/Sao_Paulo'], ['St. John’s','America/St_Johns'], ['King Edward Point','Atlantic/South_Georgia'], ['Ponta Delgada','Atlantic/Azores'], ['Praia','Atlantic/Cape_Verde'],
  ['Dubai','Asia/Dubai'], ['Abu Dhabi','Asia/Dubai'], ['Teheran','Asia/Tehran'], ['Kabul','Asia/Kabul'], ['Karatschi','Asia/Karachi'], ['Taschkent','Asia/Tashkent'], ['Neu-Delhi','Asia/Kolkata'], ['Mumbai','Asia/Kolkata'], ['Kathmandu','Asia/Kathmandu'], ['Dhaka','Asia/Dhaka'], ['Yangon','Asia/Yangon'], ['Bangkok','Asia/Bangkok'], ['Hanoi','Asia/Bangkok'], ['Jakarta','Asia/Jakarta'], ['Peking','Asia/Shanghai'], ['Singapur','Asia/Singapore'], ['Hongkong','Asia/Hong_Kong'], ['Perth','Australia/Perth'], ['Eucla','Australia/Eucla'], ['Tokio','Asia/Tokyo'], ['Seoul','Asia/Seoul'], ['Darwin','Australia/Darwin'], ['Adelaide','Australia/Adelaide'], ['Brisbane','Australia/Brisbane'], ['Sydney','Australia/Sydney'], ['Melbourne','Australia/Melbourne'], ['Honiara','Pacific/Guadalcanal'], ['Suva','Pacific/Fiji'], ['Auckland','Pacific/Auckland'], ['Wellington','Pacific/Auckland'], ['Waitangi (Chathaminseln)','Pacific/Chatham'], ['Nukuʻalofa','Pacific/Tongatapu'], ['Kiritimati','Pacific/Kiritimati'], ['Pago Pago','Pacific/Pago_Pago'], ['Taiohae','Pacific/Marquesas'], ['Gambierinseln','Pacific/Gambier'],
]
export function availableOffsets(...saved: number[]): number[] {
  return [...new Set([...standardOffsets,...saved.filter(n=>Number.isInteger(n)&&n>=-720&&n<=840)])].sort((a,b)=>a-b)
}
function cityOffset(zone: string, date: string): number {
  const noon = Date.parse(date + 'T12:00:00Z')
  const formatter = new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const offsetAt = (instant:number) => {
    const p = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part=>[part.type,part.value]))
    return (Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute))-instant)/60000
  }
  return offsetAt(noon-offsetAt(noon)*60000)
}
export function timezoneExamples(date: string): Record<number,string> {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date+'T12:00:00Z')) ? date : new Date().toISOString().slice(0,10)
  const groups: Record<number,string[]> = {}
  for (const [city,zone] of exampleCities) {
    try {
      const offset=cityOffset(zone,day)
      const group=groups[offset] ||= []
      if (group.length<3) group.push(city)
    } catch { /* Older devices may not know every IANA zone. */ }
  }
  const result: Record<number,string> = {}
  for (const [offset,cities] of Object.entries(groups)) result[Number(offset)]=cities.join(', ')
  result[-720]='Baker-/Howlandinseln (unbewohnt)'
  return result
}
export function timezoneLabel(offset: number, examples: Record<number,string> = {}): string {
  return offsetLabel(offset) + (examples[offset] ? ' – ' + examples[offset] : '')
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
