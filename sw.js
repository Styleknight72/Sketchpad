// Keep BUILD synchronized with the sketchpad-build meta tag in index.html.
const BUILD=109,CACHE='sketchpad-v2-refresh'+BUILD;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 const index=await fetch(new Request('./index.html',{cache:'reload'}));
 if(!index.ok||!(await index.clone().text()).includes('<meta name="sketchpad-build" content="'+BUILD+'">'))throw Error('Release HTML and service worker do not match');
 await cache.put('./index.html',index.clone());await cache.put('./',index);
 await cache.addAll([new Request('./manifest.webmanifest',{cache:'reload'}),new Request('./icon.svg',{cache:'reload'}),new Request('./icon-192.png',{cache:'reload'}),new Request('./apple-touch-icon.png',{cache:'reload'}),new Request('./coloring/motorcycle.png',{cache:'reload'}),new Request('./coloring/decals/dv-logo.png',{cache:'reload'}),new Request('./coloring/decals/dual-velocity-checkered.png',{cache:'reload'}),new Request('./coloring/decals/number-67.png',{cache:'reload'}),new Request('./coloring/decals/chevrons.png',{cache:'reload'}),new Request('./coloring/decals/dv-gold-wings.png',{cache:'reload'}),new Request('./coloring/decals/blue-red-swoosh.png',{cache:'reload'}),new Request('./coloring/decals/black-red-stripes.png',{cache:'reload'}),new Request('./coloring/decals/dual-velocity-banner.png',{cache:'reload'}),new Request('./coloring/decals/gold-black-swoosh.png',{cache:'reload'}),new Request('./coloring/decals/dv-blue.png',{cache:'reload'}),new Request('./coloring/decals/checkered-flags.png',{cache:'reload'}),new Request('./coloring/decals/blue-red-speed-stripe.png',{cache:'reload'}),new Request('./coloring/decals/dual-velocity-red-swoosh.png',{cache:'reload'}),new Request('./coloring/decals/dv-shield.png',{cache:'reload'}),new Request('./coloring/decals/checkered-stripe.png',{cache:'reload'}),new Request('./coloring/decals/blue-red-sweep.png',{cache:'reload'}),new Request('./coloring/decals/winged-v.png',{cache:'reload'}),new Request('./coloring/decals/gold-bolt-stripe.png',{cache:'reload'})]);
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
