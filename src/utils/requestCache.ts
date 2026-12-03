/** Session-only cache. Shares in-flight requests; failures and invalid results are never retained. */
export class RequestCache<T> {
  private entries = new Map<string,{promise:Promise<T>; until:number; pending:boolean}>()
  constructor(private readonly maxEntries=200, private readonly now=()=>Date.now()) {}
  get(key:string, ttl:number, load:()=>Promise<T>, options:{force?:boolean; valid?:(value:T)=>boolean}={}):Promise<T> {
    const existing=this.entries.get(key)
    if(existing && (existing.pending || (!options.force && existing.until>this.now()))) {
      this.entries.delete(key); this.entries.set(key,existing)
      return existing.promise
    }
    const entry={promise:Promise.resolve().then(load),until:0,pending:true}
    this.entries.set(key,entry)
    entry.promise=entry.promise.then(value=>{
      entry.pending=false
      entry.until=this.now()+ttl
      if((ttl<=0 || (options.valid && !options.valid(value))) && this.entries.get(key)===entry)this.entries.delete(key)
      this.trim()
      return value
    }).catch(error=>{
      if(this.entries.get(key)===entry)this.entries.delete(key)
      throw error
    })
    this.trim()
    return entry.promise
  }
  clear(){this.entries.clear()}
  private trim(){
    for(const [key,entry] of this.entries)if(!entry.pending && entry.until<=this.now())this.entries.delete(key)
    for(const [key,entry] of this.entries){
      if(this.entries.size<=this.maxEntries)break
      if(!entry.pending)this.entries.delete(key)
    }
  }
}
type Point={lat:number;lng:number}
export function plannedRouteKey(request:Record<string,unknown>,scope:string,now=Date.now()):string {
  const point=(p:unknown)=>{const v=p as Point;return [v.lat,v.lng]}
  const time=(v:unknown)=>v instanceof Date ? v.getTime() : typeof v==='string' ? Date.parse(v) : null
  const departure=time(request.departureTime),arrival=time(request.arrivalTime)
  // Upcoming departures are equivalent within a 60-second bucket; fixed future times stay exact.
  const departureKey=departure!==null && Math.abs(departure-now)<=120000 ? Math.floor(departure/60000)*60000 : departure
  return JSON.stringify([scope,point(request.origin),point(request.destination),request.travelMode,arrival,departureKey,request.transitPreference??null])
}
