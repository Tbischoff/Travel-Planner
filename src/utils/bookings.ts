export const bookingKinds = [
  {value:'flight',label:'Flug'}, {value:'train',label:'Bahn'}, {value:'hotel',label:'Unterkunft'},
  {value:'event',label:'Veranstaltung'}, {value:'activity',label:'Aktivität'}, {value:'transfer',label:'Transfer'}, {value:'other',label:'Sonstiges'},
] as const
export type BookingKind=typeof bookingKinds[number]['value']
export type TargetKind=''|'place'|'activity'|'connection'
export type BookingTarget={kind:Exclude<TargetKind,''>;id:string;label:string;name?:string;bookingKind?:BookingKind;date?:string|null;dateEnd?:string|null;connectionNumber?:string;origin?:string;destination?:string}
export type BookingInput={title:string;kind:BookingKind;booking_date:string|null;provider:string;reference:string;ticket_url:string;notes:string;target_kind:TargetKind;target_id:string|null}
export type Booking=BookingInput&{id:string;trip_id:string;created_at:string}
export type BookingFile={id:string;trip_id:string;booking_id:string;filename:string;mime_type:string;size_bytes:number;created_at:string}
export const BOOKING_BUCKET='travel-booking-documents'
export const MAX_BOOKING_FILE=10*1024*1024
export const BOOKING_MIMES=['application/pdf','image/png','image/jpeg','image/webp']
export function blankBooking():BookingInput{return {title:'',kind:'other',booking_date:null,provider:'',reference:'',ticket_url:'',notes:'',target_kind:'',target_id:null}}
export function safeTicketUrl(value:string):boolean{
  if(!value)return true
  try{const u=new URL(value);return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password&&!/\s/.test(value)}catch{return false}
}
export function normalizeBooking(input:BookingInput):BookingInput {
  return {...input,title:input.title.trim(),provider:input.provider.trim(),reference:input.reference.trim(),ticket_url:input.ticket_url.trim(),notes:input.notes.trim(),booking_date:input.booking_date||null,target_id:input.target_kind?input.target_id:null}
}
export function bookingError(input:BookingInput):string|null {
  if(!input.title.trim()||input.title.trim().length>200)return 'Bitte einen Titel mit maximal 200 Zeichen eingeben.'
  if(!bookingKinds.some(x=>x.value===input.kind))return 'Bitte eine Buchungsart wählen.'
  if(input.provider.length>200||input.reference.length>200||input.notes.length>2000||input.ticket_url.length>2048)return 'Ein Feld ist zu lang.'
  if(input.booking_date){
    const d=new Date(input.booking_date+'T12:00:00Z')
    if(!/^\d{4}-\d{2}-\d{2}$/.test(input.booking_date)||Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==input.booking_date)return 'Bitte ein gültiges Datum angeben.'
  }
  if(!safeTicketUrl(input.ticket_url))return 'Der Ticket-Link muss eine gültige HTTPS-Adresse ohne Zugangsdaten sein.'
  if(!['','place','activity','connection'].includes(input.target_kind)||Boolean(input.target_kind)!==Boolean(input.target_id))return 'Bitte eine gültige Zuordnung wählen.'
  return null
}
export function bookingFilePath(file:Pick<BookingFile,'trip_id'|'booking_id'|'id'>):string{return [file.trip_id,file.booking_id,file.id].join('/')}
export function safeFileName(name:string):string{return name.replace(/[\p{Cc}/\\]/gu,'_').trim().slice(0,240)||'Dokument'}
export async function inspectBookingFile(file:File):Promise<string|null>{
  if(!file.size||file.size>MAX_BOOKING_FILE)return 'Dokumente dürfen maximal 10 MB groß und nicht leer sein.'
  if(!BOOKING_MIMES.includes(file.type))return 'Erlaubt sind PDF, PNG, JPEG und WebP.'
  const b=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const starts=(s:number[])=>s.every((x,i)=>b[i]===x)
  const valid=file.type==='application/pdf'?starts([37,80,68,70,45]):
    file.type==='image/png'?starts([137,80,78,71,13,10,26,10]):
    file.type==='image/jpeg'?starts([255,216,255]):
    starts([82,73,70,70])&&[87,69,66,80].every((x,i)=>b[i+8]===x)
  return valid?null:'Die Datei entspricht nicht dem angegebenen Dateityp.'
}
export function sortBookings(rows:Booking[]):Booking[]{return [...rows].sort((a,b)=>(a.booking_date||'9999-12-31').localeCompare(b.booking_date||'9999-12-31')||a.title.localeCompare(b.title,'de'))}
