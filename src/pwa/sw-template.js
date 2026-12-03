const CACHE = 'travel-planner-v3-shell-__BUILD__';
const SHELL = __SHELL__;
const CDN = ['https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css','https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js','https://unpkg.com/pmtiles@3.2.1/dist/pmtiles.js','https://cdn.jsdelivr.net/npm/@googlemaps/markerclusterer@2.6.2/dist/index.min.js'];
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL.map(url => new Request(new URL(url, self.location.origin).href, {cache:'reload'})));
  await Promise.allSettled(CDN.map(async url => {const response=await fetch(url);if(response.ok)await cache.put(url,response)}));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => { await self.clients.claim(); const keys = await caches.keys(); await Promise.all(keys.filter(key => key.startsWith('travel-planner-v3-shell-') && key !== CACHE).map(key => caches.delete(key))); })()));
self.addEventListener('message', event => {if(event.data?.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch', event => {
  const request=event.request, url=new URL(request.url);
  if(request.method!=='GET')return;
  if(url.origin===self.location.origin && url.pathname==='/version.json')return;
  if(request.mode==='navigate' && url.origin===self.location.origin){
    event.respondWith((async()=>{const cache=await caches.open(CACHE);try { const response = await fetch(request); if (response.ok) return response; } catch { /* Network unavailable; use cached shell. */ } return (await cache.match(new URL('/index.html', self.location.origin).href)) || Response.error()})());return;
  }
  if((url.origin===self.location.origin && SHELL.includes(url.pathname)) || CDN.includes(url.href)){
    event.respondWith((async()=>{const cache=await caches.open(CACHE);return (await cache.match(request,{ignoreSearch:true})) || fetch(request)})());
  }
});
