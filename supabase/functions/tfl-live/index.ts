import { createClient } from "npm:@supabase/supabase-js@2";
const headers={"content-type":"application/json","cache-control":"no-store","access-control-allow-origin":"*","access-control-allow-headers":"authorization, apikey, content-type, x-client-info","access-control-allow-methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return json({error:"Nur POST erlaubt."},405);
 try{
 const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return json({error:"Anmeldung erforderlich."},401);
 const client=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,{auth:{persistSession:false}});
 const {data,error}=await client.auth.getUser(token);
 if(error||!data.user)return json({error:"Anmeldung erforderlich."},401);
 const body=await req.json().catch(()=>null);
 const action=body?.action;
 let path:string;
 let params:Record<string,string>={};
 if(action==="search"){
 const q=typeof body.query==="string"?body.query.trim():"";
 if(q.length<3||q.length>80)return json({error:"query: 3–80 Zeichen."},400);
 path="/StopPoint/Search/"+encodeURIComponent(q);
 }else if(action==="line-stops"){
 const lineId=typeof body.lineId==="string"?body.lineId.trim().toLowerCase():"";
 if(!/^[a-z0-9][a-z0-9-]{0,59}$/.test(lineId))return json({error:"Ungültige Linien-ID."},400);
 path="/Line/"+encodeURIComponent(lineId)+"/StopPoints";
 }else if(action==="line-route"){
 const lineId=typeof body.lineId==="string"?body.lineId.trim().toLowerCase():"";
 const direction=body.direction;
 if(!/^[a-z0-9][a-z0-9-]{0,59}$/.test(lineId)||!["inbound","outbound"].includes(direction))return json({error:"Ungültige Linie oder Richtung."},400);
 path="/Line/"+encodeURIComponent(lineId)+"/Route/Sequence/"+direction;
 params={serviceTypes:"Regular,Night",excludeCrowding:"true"};
 }else if(action==="nearby"){
 const {lat,lon}=body;
 if(typeof lat!=="number"||typeof lon!=="number"||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return json({error:"Ungültige Koordinaten."},400);
 path="/StopPoint";
 params={"location.lat":String(lat),"location.lon":String(lon),radius:"150",stopTypes:"NaptanPublicBusCoachTram,NaptanMetroStation",returnLines:"true",useStopPointHierarchy:"false"};
 }else if(action==="arrivals" || action==="stop-details") {
 const id=body.stopId;
 if(typeof id!=="string"||! /^[A-Za-z0-9_-]{1,80}$/.test(id))return json({error:"Ungültige stopId."},400);
 path="/StopPoint/"+encodeURIComponent(id)+(action==="arrivals"?"/Arrivals":"");
 }else if(action==="status"){
 path="/Line/Mode/tube,overground,elizabeth-line,dlr,bus/Status";
 }else return json({error:"action: search, line-stops, line-route, nearby, arrivals, stop-details oder status."},400);
 const key=Deno.env.get("TFL_APP_KEY");
 if(!key)return json({error:"TFL_APP_KEY fehlt."},500);
 const url=new URL("https://api.tfl.gov.uk"+path);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 url.searchParams.set("app_key",key);
 const res=await fetch(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});
 if(!res.ok)return json({error:"TfL HTTP "+res.status,upstreamStatus:res.status,action},res.status===429?429:502);
 const result=await res.json();
 if(action==="stop-details"){
 const stops: {id:string;name:string;modes:string[]}[]=[];
 const seen=new Set<string>();
 function walk(input:unknown){
 if(!input || typeof input!=="object")return;
 const node=input as Record<string,unknown>;
 const id=node.id;
 if(typeof id==="string" && !seen.has(id)){
 seen.add(id);
 if(!id.startsWith("HUB"))stops.push({id,name:typeof node.commonName==="string"?node.commonName:"",modes:Array.isArray(node.modes)?node.modes.filter((v):v is string=>typeof v==="string"):[]});
 }
 if(Array.isArray(node.children))node.children.forEach(walk);
 }
 walk(result);
 return json({provider:"tfl",action,retrievedAt:new Date().toISOString(),stops,result});
 }
 return json({provider:"tfl",action,retrievedAt:new Date().toISOString(),result});
 }catch(e){console.error("TfL request failed",e instanceof Error?e.name:"Unknown");return json({error:"TfL-Abfrage fehlgeschlagen."},502);}
});
