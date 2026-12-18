// @vitest-environment node
import {describe,expect,it} from 'vitest'
import {blankBooking,bookingError,normalizeBooking,safeTicketUrl,bookingFilePath,safeFileName,inspectBookingFile,MAX_BOOKING_FILE,sortBookings,type Booking} from './bookings'
import {documentKey, snapshotCachedBookingFile} from './bookingOffline'
describe('booking validation',()=>{
  it('requires a title and normalizes optional values',()=>{
    expect(bookingError(blankBooking())).toBeTruthy()
    const input=normalizeBooking({...blankBooking(),title:' Test ',provider:' Bahn ',booking_date:'',target_id:'discard'})
    expect(input).toMatchObject({title:'Test',provider:'Bahn',booking_date:null,target_id:null})
    expect(bookingError(input)).toBeNull()
  })
  it('rejects invalid dates, unknown target and unsafe ticket links',()=>{
    const input={...blankBooking(),title:'Ticket'}
    expect(bookingError({...input,booking_date:'2027-02-30'})).toBeTruthy()
    expect(bookingError({...input,target_kind:'place',target_id:null})).toBeTruthy()
    expect(safeTicketUrl('javascript:alert(1)')).toBe(false)
    expect(safeTicketUrl('http://example.com')).toBe(false)
    expect(safeTicketUrl('https://user:pw@example.com')).toBe(false)
    expect(safeTicketUrl('https://example.com/ticket')).toBe(true)
  })
  it('uses separate identity keys and path segments, independent of file name',()=>{
    expect(bookingFilePath({trip_id:'trip',booking_id:'booking',id:'file'})).toBe('trip/booking/file')
    expect(safeFileName('../test.pdf')).toBe('.._test.pdf')
    expect(documentKey('a','trip','file')).not.toBe(documentKey('b','trip','file'))
    expect(documentKey('a','trip','file')).not.toBe(documentKey('a','other','file'))
  })
  it('creates a structured-cloneable record from reactive document metadata',()=>{
    const blob=new Blob(['%PDF-1.7'],{type:'application/pdf'})
    const file=new Proxy({id:'doc',trip_id:'trip',booking_id:'book',filename:'ticket.pdf',mime_type:'application/pdf',size_bytes:blob.size,created_at:''},{})
    const cached=snapshotCachedBookingFile('user','trip',file,'Ticket',blob)
    const clone=structuredClone(cached)
    expect(clone.file).toEqual({...file})
    expect(clone.blob.size).toBe(blob.size)
    expect(()=>snapshotCachedBookingFile('user','foreign',file,'Ticket',blob)).toThrow()
  })
  it('sorts dated records before undated ones',()=>{
    const rows=[{...blankBooking(),title:'B',id:'b',trip_id:'t',created_at:''},{...blankBooking(),title:'A',id:'a',trip_id:'t',created_at:'',booking_date:'2027-01-01'}] as Booking[]
    expect(sortBookings(rows).map(row=>row.id)).toEqual(['a','b'])
  })
  it('validates size, MIME and signatures of permitted file types',async()=>{
    expect(await inspectBookingFile(new File(['%PDF-1.7'], 'ticket.pdf',{type:'application/pdf'}))).toBeNull()
    expect(await inspectBookingFile(new File([new Uint8Array([137,80,78,71,13,10,26,10])], 'qr.png',{type:'image/png'}))).toBeNull()
    expect(await inspectBookingFile(new File(['fake'],'x.png',{type:'image/png'}))).toBeTruthy()
    expect(await inspectBookingFile(new File(['<html>'],'x.html',{type:'text/html'}))).toBeTruthy()
    expect(await inspectBookingFile(new File([],'empty.pdf',{type:'application/pdf'}))).toBeTruthy()
    expect(await inspectBookingFile(new File([new Uint8Array(MAX_BOOKING_FILE+1)],'large.pdf',{type:'application/pdf'}))).toBeTruthy()
  })
})
