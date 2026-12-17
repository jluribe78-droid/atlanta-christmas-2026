const VERSION='mobile-stacking-v2-20261216';
const SHELL='atlanta-shell-'+VERSION;
const FULL='atlanta-full-'+VERSION;
const SHELL_FILES=['./','./index.html','./app.js','./model.js','./styles.css','./accessibility.css','./data/trip.json','./data/photos.json','./manifest.webmanifest','./assets/icon-192.png','./assets/icon-512.png','./asset-manifest.json'];
const completeKey=new URL('./offline-complete',self.registration.scope).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(SHELL);await cache.addAll(SHELL_FILES);await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{await self.clients.claim();const names=await caches.keys();await Promise.all(names.filter(n=>(n.startsWith('atlanta-shell-')||n.startsWith('atlanta-full-'))&&!n.endsWith(VERSION)).map(n=>caches.delete(n)))})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
  event.respondWith((async()=>{
    const cached=await caches.match(event.request);
    if(cached)return cached;
    try{const response=await fetch(event.request);if(response.ok){const cache=await caches.open(SHELL);cache.put(event.request,response.clone())}return response}
    catch(error){if(event.request.mode==='navigate'){const fallback=await caches.match(new URL('./index.html',self.registration.scope));if(fallback)return fallback;}throw error;}
  })());
});
let saving=false;
self.addEventListener('message',event=>{
  if(event.data?.type==='CACHE_STATUS')event.waitUntil((async()=>{const cache=await caches.open(FULL);const done=await cache.match(completeKey);event.source?.postMessage({type:'CACHE_STATUS',complete:!!done})})());
  if(event.data?.type!=='CACHE_ALL'||saving)return;
  saving=true;
  event.waitUntil((async()=>{
    const failed=[];let done=0;
    try{
      const response=await fetch(new URL('./asset-manifest.json',self.registration.scope),{cache:'reload'});if(!response.ok)throw Error('Asset manifest unavailable');
      const manifest=await response.json();const cache=await caches.open(FULL);const queue=[...manifest.files];const total=queue.length;
      const run=async()=>{while(queue.length){const file=queue.shift();const url=new URL('./'+file,self.registration.scope).href;try{const existing=await cache.match(url);if(!existing){const r=await fetch(url,{cache:'reload'});if(!r.ok)throw Error('HTTP '+r.status);await cache.put(url,r)}}catch{failed.push(file)}done++;event.source?.postMessage({type:'CACHE_PROGRESS',done,total});}};
      await Promise.all(Array.from({length:4},run));
      if(!failed.length)await cache.put(completeKey,new Response(JSON.stringify({version:VERSION,complete:true}),{headers:{'Content-Type':'application/json'}}));
    }catch(error){failed.push(error.message)}finally{saving=false;event.source?.postMessage({type:'CACHE_COMPLETE',failed})}
  })());
});
