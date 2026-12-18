// Keep BUILD synchronized with the sketchpad-build meta tag in index.html.
const BUILD=101,CACHE='sketchpad-v2-refresh'+BUILD;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 const index=await fetch(new Request('./index.html',{cache:'reload'}));
 if(!index.ok||!(await index.clone().text()).includes('<meta name="sketchpad-build" content="'+BUILD+'">'))throw Error('Release HTML and service worker do not match');
 await cache.put('./index.html',index.clone());await cache.put('./',index);
 await cache.addAll([new Request('./manifest.webmanifest',{cache:'reload'}),new Request('./icon.svg',{cache:'reload'}),new Request('./icon-192.png',{cache:'reload'}),new Request('./apple-touch-icon.png',{cache:'reload'})]);
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 await Promise.all((await caches.keys()).filter(k=>k.startsWith('sketchpad-')&&k!==CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const request=e.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 const explicit=url.searchParams.has('sk-update'),navigation=request.mode==='navigate';
 e.respondWith((async()=>{
  try{return await fetch(request,explicit||navigation?{cache:'no-store'}:undefined)}
  catch(err){
   // A version probe must never pretend a cached build is a fresh server response.
   if(explicit&&!navigation)throw err;
   const cache=await caches.open(CACHE);
   return await cache.match(request)||(navigation?await cache.match('./index.html'):null)||Response.error();
  }
 })());
});
