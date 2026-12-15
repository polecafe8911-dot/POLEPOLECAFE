const BUILD='20261215-3';
const CACHE='polepole-static-'+BUILD;
const BASE=new URL('./',self.registration.scope);
const SHELL=[
  new URL('./',BASE).href,
  new URL('./app.js?v='+BUILD,BASE).href,
  new URL('./style.css?v='+BUILD,BASE).href,
  new URL('./manifest.json',BASE).href,
  new URL('./data%20.json',BASE).href
];
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await Promise.all(SHELL.map(async url=>{
      try{const response=await fetch(url,{cache:'no-store'});if(response.ok)await cache.put(url,response);}
      catch(error){console.warn('Precache skipped:',url,error);}
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith('polepole-static-')&&key!==CACHE).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!url.href.startsWith(BASE.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const response=await fetch(request,{cache:'no-store'});
      if(response.ok)await cache.put(request,response.clone());
      return response;
    }catch(error){
      const cached=await cache.match(request);
      if(cached)return cached;
      if(request.mode==='navigate'){
        const shell=await cache.match(new URL('./',BASE).href);
        if(shell)return shell;
      }
      throw error;
    }
  })());
});
