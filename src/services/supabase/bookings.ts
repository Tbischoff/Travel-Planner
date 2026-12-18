import { supabase } from './client'
import { BOOKING_BUCKET, bookingFilePath, normalizeBooking, bookingError, inspectBookingFile, safeFileName, type Booking, type BookingFile, type BookingInput } from '../../utils/bookings'
const bucket=()=>supabase.storage.from(BOOKING_BUCKET)
export async function listBookings(tripId:string):Promise<{bookings:Booking[];files:BookingFile[]}>{
  const [bookings,files]=await Promise.all([
    supabase.from('trip_bookings').select('*').eq('trip_id',tripId),
    supabase.from('trip_booking_files').select('*').eq('trip_id',tripId),
  ])
  if(bookings.error)throw bookings.error
  if(files.error)throw files.error
  const rows=(bookings.data||[]) as Booking[], docs=(files.data||[]) as BookingFile[]
  if(rows.some(row=>row.trip_id!==tripId)||docs.some(doc=>doc.trip_id!==tripId||!rows.some(row=>row.id===doc.booking_id)))throw new Error('Die Buchungen konnten nicht eindeutig der Reise zugeordnet werden.')
  return {bookings:rows,files:docs}
}
export async function writeBooking(tripId:string,input:BookingInput,id:string|null):Promise<Booking>{
  const normalized=normalizeBooking(input),error=bookingError(normalized)
  if(error)throw new Error(error)
  const payload={...normalized,trip_id:tripId}
  const q=id?supabase.from('trip_bookings').update(payload).eq('id',id).eq('trip_id',tripId):supabase.from('trip_bookings').insert(payload)
  const {data,error:failure}=await q.select('*').single()
  if(failure)throw failure
  if(!data||data.trip_id!==tripId)throw new Error('Buchung konnte nicht bestätigt werden.')
  return data as Booking
}
export async function uploadBookingFile(tripId:string,bookingId:string,file:File):Promise<BookingFile>{
  const invalid=await inspectBookingFile(file)
  if(invalid)throw new Error(invalid)
  const payload={id:crypto.randomUUID(),trip_id:tripId,booking_id:bookingId,filename:safeFileName(file.name),mime_type:file.type,size_bytes:file.size}
  const {data,error}=await supabase.from('trip_booking_files').insert(payload).select('*').single()
  if(error)throw error
  if(!data||data.id!==payload.id||data.trip_id!==tripId||data.booking_id!==bookingId)throw new Error('Dokumentzuordnung konnte nicht bestätigt werden.')
  const record=data as BookingFile
  const path=bookingFilePath(record)
  try {
    const {error:uploadError}=await bucket().upload(path,file,{contentType:file.type,cacheControl:'0',upsert:false})
    if(uploadError)throw uploadError
    return record
  } catch(cause){
    // If the response was lost, remove the object first. The DB trigger prevents deleting its metadata while an object still exists.
    try{await removeBookingFile(record)}catch{throw new Error('Upload nicht bestätigt. Bitte Dokumentliste aktualisieren und den verbliebenen Eintrag entfernen.')}
    throw cause
  }
}
export async function readBookingFile(file:BookingFile):Promise<Blob>{
  const {data,error}=await bucket().download(bookingFilePath(file),{}, {cache:'no-store'})
  if(error)throw error
  if(!data||data.size!==file.size_bytes)throw new Error('Dokument unvollständig. Bitte erneut laden.')
  return new Blob([data],{type:file.mime_type})
}
export async function removeBookingFile(file:BookingFile):Promise<void>{
  const {error}=await bucket().remove([bookingFilePath(file)])
  if(error)throw error
  const {error:dbError}=await supabase.from('trip_booking_files').delete().eq('trip_id',file.trip_id).eq('booking_id',file.booking_id).eq('id',file.id)
  if(dbError)throw dbError
}
export async function removeBooking(tripId:string,id:string):Promise<void>{
  const {data,error}=await supabase.from('trip_booking_files').select('id').eq('trip_id',tripId).eq('booking_id',id)
  if(error)throw error
  if(data?.length)throw new Error('Bitte zuerst die zugehörigen Dokumente entfernen.')
  const {error:failure}=await supabase.from('trip_bookings').delete().eq('trip_id',tripId).eq('id',id)
  if(failure)throw failure
}
