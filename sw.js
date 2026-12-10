// Offline support: serve the app from cache, refresh it in the background. (v2: page network-first)
const CACHE='phk-v32';
const SHELL=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-180.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  const ok=url.origin===location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if(!ok)return;
  // The page itself: network first so new versions show on the next open; cache when offline.
  // On weak signal (a casino floor) don't hang: after 1.5 s show the cached copy; the download still finishes and is used next time.
  if(req.mode==='navigate'){
    const net=fetch(req);
    e.waitUntil(net.then(r=>{if(!r.ok)return;const k=r.clone();return caches.open(CACHE).then(c=>c.put('./index.html',k))}).catch(()=>{}));
    e.respondWith(caches.open(CACHE).then(async c=>{
      const hit=await c.match(req,{ignoreSearch:true})||await c.match('./index.html');
      if(!hit)return net;
      return Promise.race([net.catch(()=>hit),new Promise(ok=>setTimeout(()=>ok(hit),1500))])}));return}
  e.respondWith(caches.open(CACHE).then(async c=>{
    const hit=await c.match(req,{ignoreSearch:url.origin===location.origin});
    const net=fetch(req).then(r=>{if(r&&(r.ok||r.type==='opaque'))c.put(req,r.clone());return r}).catch(()=>hit);
    return hit||net;
  }));
});
