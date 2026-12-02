// Deploy with JWT verification enabled. Never expose DB credentials.
import { createClient } from "npm:@supabase/supabase-js@2";
const API = "https://apis.deutschebahn.com/db-api-marketplace/apis/open-boards/v1";
const headers = {"content-type":"application/json; charset=utf-8","cache-control":"no-store","access-control-allow-origin":"*","access-control-allow-headers":"authorization, apikey, content-type, x-client-info","access-control-allow-methods":"POST, OPTIONS"};
const json = (body: unknown, status=200) => new Response(JSON.stringify(body), {status,headers});
Deno.serve(async (req) => {
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(req.method!=="POST") return json({error:"Nur POST erlaubt."},405);
  const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if(!token) return json({error:"Anmeldung erforderlich."},401);
  try {
    const client=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,{auth:{persistSession:false}});
    const {data,error}=await client.auth.getUser(token);
    if(error || !data.user) return json({error:"Anmeldung erforderlich."},401);
    let body;
    try {body=await req.json();} catch {return json({error:"Ungültiges JSON."},400);}
    if(!body || typeof body!=="object") return json({error:"Ungültige Anfrage."},400);
    const {action,eva}=body;
    const requested = body.evaNumbers ?? [eva];
    if (!Array.isArray(requested) || requested.length<1 || requested.length>15 || requested.some(x=>typeof x!=="string" || !/^\d{7}$/.test(x))) return json({error:"evaNumbers: 1–15 EVA-Nummern mit je 7 Ziffern."},400);
    const evaNumbers = [...new Set<string>(requested)];
    const minutes=body.minutes ?? 60;
    if(!["departures","arrivals"].includes(action) || !Number.isInteger(minutes) || minutes<1 || minutes>480)
      return json({error:"action: departures/arrivals, minutes: 1–480."},400);
    const id=Deno.env.get("DB_CLIENT_ID"),key=Deno.env.get("DB_API_KEY");
    if(!id || !key) return json({error:"DB-Secrets fehlen."},500);
    const now=Date.now();
    const response=await fetch(API+"/"+action,{method:"POST",headers:{"DB-Client-ID":id,"DB-Api-Key":key,"Content-Type":"application/json","Accept":"*/*"},body:JSON.stringify({stopPlaceOrStation:{evaNumbers,boardConfigurations:["NONE"]},timeWindow:{timeStart:new Date(now).toISOString(),timeEnd:new Date(now+minutes*60000).toISOString()},languages:["deu"],noCancellations:false}),signal:AbortSignal.timeout(12000)});
    if(!response.ok) return json({error:"DB OpenBoards HTTP "+response.status,upstreamStatus:response.status},response.status===429?429:502);
    const board=await response.json();
    if(!Array.isArray(board?.[action])) return json({error:"Unerwartetes DB-Antwortformat."},502);
    return json({provider:"db-openboards",eva:evaNumbers.length===1?evaNumbers[0]:null,evaNumbers,action,retrievedAt:new Date().toISOString(),board});
  } catch(e) {
    console.error("OpenBoards request failed",e instanceof Error?e.name:"Unknown");
    return json({error:"OpenBoards-Abfrage fehlgeschlagen."},502);
  }
});
