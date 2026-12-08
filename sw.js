// Offline support: serve the app from cache, refresh it in the background. (v2: page network-first)
const CACHE='phk-v31';
const SHELL=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-180.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  const ok=url.origin===location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if(!ok)return;
  // The page itself: network first so new versions show on the next open; cache when offline.
  if(req.mode==='navigate'){e.respondWith(caches.open(CACHE).then(c=>fetch(req).then(r=>{if(r&&r.ok)c.put('./index.html',r.clone());return r}).catch(async()=>await c.match(req,{ignoreSearch:true})||await c.match('./index.html'))));return}
  e.respondWith(caches.open(CACHE).then(async c=>{
    const hit=await c.match(req,{ignoreSearch:url.origin===location.origin});
    const net=fetch(req).then(r=>{if(r&&(r.ok||r.type==='opaque'))c.put(req,r.clone());return r}).catch(()=>hit);
    return hit||net;
  }));
});
