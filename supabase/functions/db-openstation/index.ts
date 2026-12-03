import { createClient } from "npm:@supabase/supabase-js@2";
import { XMLParser } from "npm:fast-xml-parser@4.5.3";
const headers={"content-type":"application/json","cache-control":"no-store","access-control-allow-origin":"*","access-control-allow-headers":"authorization, apikey, content-type, x-client-info","access-control-allow-methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
type XmlNode=Record<string,unknown>;
const obj=(v:unknown):XmlNode=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as XmlNode:{};
const arr=(v:unknown):unknown[]=>v==null?[]:Array.isArray(v)?v:[v];
const val=(v:unknown)=>String(obj(v)["#text"]??v??"");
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
 const q=typeof body?.query==="string"?body.query.trim():"";
 if(q.length<3||q.length>80)return json({error:"query: 3–80 Zeichen."},400);
 const id=Deno.env.get("DB_CLIENT_ID"),key=Deno.env.get("DB_API_KEY");
 if(!id||!key)return json({error:"DB-Secrets fehlen."},500);
 const url=new URL("https://apis.deutschebahn.com/db-api-marketplace/apis/open-station/v1/netex");
 url.search=new URLSearchParams({stopPlaceName:q,limit:"10",includeSitePathLinks:"false"}).toString();
 const res=await fetch(url,{headers:{"DB-Client-ID":id,"DB-Api-Key":key,Accept:"*/*"},signal:AbortSignal.timeout(20000)});
 if(!res.ok)return json({error:"DB OpenStation HTTP "+res.status,upstreamStatus:res.status},res.status===429?429:502);
 const xml=await res.text();
 const doc=new XMLParser({ignoreAttributes:false,removeNSPrefix:true,parseTagValue:false,processEntities:false}).parse(xml);
 if(!doc.PublicationDelivery)return json({error:"Unerwartetes NeTEx-Format."},502);
 const stations:{id:unknown;name:string;evaNumbers:string[];town:string;latitude:string;longitude:string}[]=[];
 function walk(node:unknown){if(!node||typeof node!=="object")return;for(const [k,v] of Object.entries(node)){if(k==="StopPlace"){for(const p of arr(v).map(obj)){const keys=arr(obj(p.keyList).KeyValue).map(obj);stations.push({id:p["@_id"],name:val(p.Name),evaNumbers:keys.filter(x=>val(x.Key)==="EVA").map(x=>val(x.Value)),town:val(obj(p.PostalAddress).Town),latitude:val(obj(obj(p.Centroid).Location).Latitude),longitude:val(obj(obj(p.Centroid).Location).Longitude)});}}else if(Array.isArray(v)){v.forEach(walk);}else walk(v);}}
 walk(doc);
 return json({provider:"db-openstation",query:q,stations,hasMore: /rel="next"/.test(res.headers.get("link")??"")});
 }catch(e){console.error("OpenStation request failed",e instanceof Error?e.name:"Unknown");return json({error:"OpenStation-Abfrage fehlgeschlagen."},502);}
});
