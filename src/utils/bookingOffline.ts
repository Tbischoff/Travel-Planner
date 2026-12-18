import type { BookingFile } from './bookings'
export type CachedBookingFile={key:string;userId:string;tripId:string;file:BookingFile;bookingTitle:string;blob:Blob;savedAt:string}
const DB='travel-planner-booking-files-v1', STORE='documents'
export function documentKey(userId:string,tripId:string,id:string){return JSON.stringify([userId,tripId,id])}
function open():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1)
    request.onupgradeneeded=()=>{const store=request.result.createObjectStore(STORE,{keyPath:'key'});store.createIndex('byUser','userId');store.createIndex('byTrip',['userId','tripId'])}
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error||new Error('Lokaler Dokumentenspeicher nicht verfügbar.'))
    request.onblocked=()=>reject(new Error('Lokaler Dokumentenspeicher wird von einem anderen Fenster verwendet.'))
  })
}
async function request<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await open()
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,mode), req=run(tx.objectStore(STORE))
    tx.oncomplete=()=>resolve(req.result)
    tx.onerror=()=>reject(tx.error||req.error||new Error('Dokumentenspeicher fehlgeschlagen.'))
    tx.onabort=()=>reject(tx.error||new Error('Dokumentenspeicher abgebrochen.'))
    req.onerror=()=>reject(req.error)
  })}finally{db.close()}
}
export async function listCachedBookingFiles(userId:string,tripId:string):Promise<CachedBookingFile[]>{
  if(!userId||!tripId)return []
  return request('readonly',store=>store.index('byTrip').getAll(IDBKeyRange.only([userId,tripId])))
}
export function snapshotCachedBookingFile(userId:string,tripId:string,file:BookingFile,bookingTitle:string,blob:Blob):CachedBookingFile{
  if(!userId||!tripId||file.trip_id!==tripId||blob.size!==file.size_bytes)throw new Error('Das Dokument konnte nicht eindeutig gespeichert werden.')
  // Vue wraps list rows in a reactive Proxy. IndexedDB structured clone cannot store a Proxy.
  return {key:documentKey(userId,tripId,file.id),userId,tripId,file:{...file},bookingTitle,blob,savedAt:new Date().toISOString()}
}
export async function saveCachedBookingFile(userId:string,tripId:string,file:BookingFile,bookingTitle:string,blob:Blob):Promise<void>{
  const snapshot=snapshotCachedBookingFile(userId,tripId,file,bookingTitle,blob)
  await request('readwrite',store=>store.put(snapshot))
}
export async function removeCachedBookingFile(userId:string,tripId:string,id:string):Promise<void>{
  await request('readwrite',store=>store.delete(documentKey(userId,tripId,id)))
}
export async function clearCachedBookingFiles(userId:string,tripId?:string):Promise<void>{
  return cleanCache(userId,tripId)
}
export async function pruneCachedBookingFiles(userId:string,allowedTripIds:string[]):Promise<void>{
  return cleanCache(userId,undefined,new Set(allowedTripIds))
}
async function cleanCache(userId:string,tripId?:string,keep?:Set<string>):Promise<void>{
  if(!userId||typeof indexedDB==='undefined')return
  const db=await open()
  try{await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'), store=tx.objectStore(STORE)
    const cursor=tripId?store.index('byTrip').openCursor(IDBKeyRange.only([userId,tripId])):store.index('byUser').openCursor(IDBKeyRange.only(userId))
    cursor.onsuccess=()=>{if(cursor.result){const entry=cursor.result.value as CachedBookingFile;if(!keep||!keep.has(entry.tripId))cursor.result.delete();cursor.result.continue()}}
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error||new Error('Offline-Dokumente konnten nicht entfernt werden.'))
    tx.onerror=()=>reject(tx.error||cursor.error)
  })}finally{db.close()}
}
