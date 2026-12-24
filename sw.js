// Ondes v118
const scope = new URL(self.registration.scope);
const page = new URL('index.html', scope).href;
const shellCache = 'ondes-118-' + scope.pathname;
// v102 : les pochettes gardent le même cache d'une version à l'autre
const assetCache = 'ondes-art-' + scope.pathname;
const zipScript = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
const imageHosts = /(^|\.)(dzcdn\.net|scdn\.co|mzstatic\.com)$/;
const isHTML = response => response.ok && !response.redirected &&
  response.headers.get('content-type')?.includes('text/html');

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(page, {cache: 'reload'});
    if (!isHTML(response)) throw new Error('Page Ondes indisponible');
    const cache = await caches.open(shellCache);
    await cache.put(page, response);
    // v99 : JSZip rangé avec l'app pour que l'import ZIP marche hors connexion
    try { const zip = await fetch(zipScript, {mode: 'cors'}); if (zip.ok) await cache.put(zipScript, zip); } catch {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // v102 : on récupère les pochettes de l'ancien cache avant de le supprimer
    try {
      const old = names.filter(n => /^ondes-\d+-(.*)-art$/.exec(n)?.[1] === scope.pathname);
      if (old.length) {
        const dst = await caches.open(assetCache);
        if (!(await dst.keys()).length) {
          const src = await caches.open(old.sort((a, b) => parseInt(a.slice(6), 10) - parseInt(b.slice(6), 10)).pop());
          for (const req of (await src.keys()).slice(-100)) {
            const res = await src.match(req);
            if (res) await dst.put(req, res);
          }
        }
      }
    } catch {}
    await Promise.all(names.map(name => {
      if (name === shellCache || name === assetCache) return;
      const path = /^ondes-\d+-(.*)$/.exec(name)?.[1];
      const sameScope = path === scope.pathname || path === scope.pathname + '-art';
      const legacy = scope.pathname === '/Onde/' &&
        (/^ondes-app-v\d+$/.test(name) || name === 'ondes-img-v1');
      if (sameScope || legacy) return caches.delete(name);
    }));
    await self.clients.claim();
  })());
});

async function navigate(request, event) {
  let response;
  let networkError;
  // v99 : si le réseau traîne plus de 3,5 s, on ouvre la version gardée et on met à jour en fond
  const net = fetch(request, {cache: 'no-cache'}).then(async res => {
    if (res && res.status < 500 && isHTML(res)) {
      try { const cache = await caches.open(shellCache); await cache.put(page, res.clone()); } catch {}
    }
    return res;
  });
  const bg = net.catch(() => {});
  try { event && event.waitUntil(bg); } catch {}
  const saved = await caches.match(page, {cacheName: shellCache}).catch(() => undefined);
  try {
    response = saved
      ? await Promise.race([net, new Promise(r => setTimeout(() => r('slow'), 3500))])
      : await net;
  } catch (error) {
    networkError = error;
  }
  if (response === 'slow') return saved;
  if (response && response.status < 500) return response;
  const offlinePage = await caches.match(page, {cacheName: shellCache}).catch(() => undefined);
  if (offlinePage || response) return offlinePage || response;
  throw networkError;
}

let writes = 0;
async function asset(request) {
  const cache = await caches.open(request.url === zipScript ? shellCache : assetCache).catch(() => null);
  const cached = await cache?.match(request).catch(() => undefined);
  if (cached) return cached;
  const response = await fetch(request);
  if (cache && (response.ok || response.type === 'opaque')) {
    try {
      await cache.put(request, response.clone());
      if (request.url !== zipScript && ++writes % 16 === 1) {
        const entries = await cache.keys();
        if (entries.length > 100)
          await Promise.all(entries.slice(0, -90).map(entry => cache.delete(entry)));
      }
    } catch {}
  }
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('authorization') ||
      request.headers.has('range')) return;

  // Les redirections OAuth contiennent une query et passent directement au réseau.
  if (request.mode === 'navigate') {
    const nav = new URL(request.url);
    const oauth = ['code', 'state', 'error'].some(k => nav.searchParams.has(k));
    const here = nav.origin === scope.origin &&
      (nav.pathname === scope.pathname || nav.pathname === new URL(page).pathname);
    if (here && !oauth) event.respondWith(navigate(request, event));
    return;
  }
  const url = new URL(request.url);
  const image = request.destination === 'image' &&
    (url.href.startsWith(scope.href) || imageHosts.test(url.hostname));
  if (request.url === zipScript || image) event.respondWith(asset(request));
});
