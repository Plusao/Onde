// Ondes v79. Les réponses OAuth et les données des comptes ne sont jamais mises en cache.
const base = new URL('./',self.registration.scope);
const key = 'ondes-79-'+base.pathname;
const page = new URL('index.html',base).href;
const art = key+'-art';
const zip = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const response=await fetch(page,{cache:'reload'});
  if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))throw Error('Page indisponible');
  await (await caches.open(key)).put(page,response);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  if(base.pathname==='/Onde/'){
    for(const name of await caches.keys())if(/^ondes-app-v\d+$/.test(name)||name==='ondes-img-v1')await caches.delete(name);
  }
  for(const name of await caches.keys())if(/^ondes-\d+-/.test(name)&&name!==key&&name!==art&&name.endsWith(base.pathname)||(/^ondes-\d+-/.test(name)&&name.endsWith(base.pathname+'-art')&&name!==art))await caches.delete(name);
  await self.clients.claim();
})()));
async function navigate(request){
  const cache=await caches.open(key);
  try{
    const response=await fetch(request,{cache:'no-cache'});
    if(response.ok&&!response.redirected&&response.headers.get('content-type')?.includes('text/html'))
      await cache.put(page,response.clone()).catch(()=>{});
    if(response.status<500)return response;
    return (await cache.match(page))||response;
  }catch(e){const fallback=await cache.match(page);if(fallback)return fallback;throw e}
}
let writes=0;
async function asset(request){
  const cache=await caches.open(art);
  const old=await cache.match(request);if(old)return old;
  const response=await fetch(request);
  if(response.ok||response.type==='opaque'){
    try{
      await cache.put(request,response.clone());
      if(++writes%16===1){
        const entries=await cache.keys();
        if(entries.length>100)await Promise.all(entries.slice(0,-90).map(r=>cache.delete(r)));
      }
    }catch{}
  }
  return response;
}
self.addEventListener('fetch',event=>{
  const r=event.request,u=new URL(r.url);
  if(r.method!=='GET'||r.headers.has('authorization')||r.headers.has('range'))return;
  if(r.mode==='navigate'&&(u.href===base.href||u.href===page)){
    event.respondWith(navigate(r));return;
  }
  if(r.url===zip||(r.destination==='image'&&(u.href.startsWith(base.href)||/(^|\.)(dzcdn\.net|scdn\.co|mzstatic\.com)$/.test(u.hostname))))event.respondWith(asset(r));
});
