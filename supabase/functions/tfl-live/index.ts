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
 if(action==="search"){
 const q=typeof body.query==="string"?body.query.trim():"";
 if(q.length<3||q.length>80)return json({error:"query: 3–80 Zeichen."},400);
 path="/StopPoint/Search/"+encodeURIComponent(q);
 }else if(action==="arrivals" || action==="stop-details") {
 const id=body.stopId;
 if(typeof id!=="string"||! /^[A-Za-z0-9_-]{1,80}$/.test(id))return json({error:"Ungültige stopId."},400);
 path="/StopPoint/"+encodeURIComponent(id)+(action==="arrivals"?"/Arrivals":"");
 }else if(action==="status"){
 path="/Line/Mode/tube,overground,elizabeth-line,dlr,bus/Status";
 }else return json({error:"action: search, arrivals, stop-details oder status."},400);
 const key=Deno.env.get("TFL_APP_KEY");
 if(!key)return json({error:"TFL_APP_KEY fehlt."},500);
 const url=new URL("https://api.tfl.gov.uk"+path);
 url.searchParams.set("app_key",key);
 const res=await fetch(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});
 if(!res.ok)return json({error:"TfL HTTP "+res.status,upstreamStatus:res.status},res.status===429?429:502);
 const result=await res.json();
 if(action==="stop-details"){
 const stops: {id:string;name:string;modes:string[]}[]=[];
 const seen=new Set<string>();
 function walk(node:any){
 if(!node || typeof node!=="object")return;
 const id=node.id;
 if(typeof id==="string" && !seen.has(id)){
 seen.add(id);
 if(!id.startsWith("HUB"))stops.push({id,name:node.commonName??"",modes:Array.isArray(node.modes)?node.modes:[]});
 }
 if(Array.isArray(node.children))node.children.forEach(walk);
 }
 walk(result);
 return json({provider:"tfl",action,retrievedAt:new Date().toISOString(),stops,result});
 }
 return json({provider:"tfl",action,retrievedAt:new Date().toISOString(),result});
 }catch(e){console.error("TfL request failed",e instanceof Error?e.name:"Unknown");return json({error:"TfL-Abfrage fehlgeschlagen."},502);}
});
