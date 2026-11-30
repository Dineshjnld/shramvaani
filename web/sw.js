const cacheName='shramvaani-shell-v1.1.0';
const files=['./','index.html','manifest.webmanifest','style.css','app.mjs','ui.mjs','assistant.mjs','speech.mjs',
  'core.mjs','storage.mjs','microphone.mjs','mic-worklet.js','assets/worker.webp','assets/app-192.png','assets/app-512.png',
  'assets/dm-sans.ttf','assets/dm-serif.ttf','assets/lucide.css','assets/lucide.woff2'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(c=>c.addAll(files)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('shramvaani-shell-')&&n!==cacheName).map(n=>caches.delete(n)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request, url=new URL(req.url);
  if(req.method!=='GET'||req.headers.has('range')||url.origin!==self.location.origin||url.pathname.includes('/api/'))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const cached=await cache.match(req);
    if(cached && req.mode!=='navigate')return cached;
    try{
      const res=await fetch(req);
      if(res.status===200)await cache.put(req,res.clone()).catch(()=>{});
      return res;
    }catch(e){
      if(cached)return cached;
      if(req.mode==='navigate')return await cache.match('index.html') || Response.error();
      return Response.error();
    }
  })());
});
