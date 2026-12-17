// Ondes v99
const scope = new URL(self.registration.scope);
const page = new URL('index.html', scope).href;
const shellCache = 'ondes-99-' + scope.pathname;
const assetCache = shellCache + '-art';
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
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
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

async function navigate(request) {
  let response;
  let networkError;
  try {
    response = await fetch(request, {cache: 'no-cache'});
  } catch (error) {
    networkError = error;
  }
  if (response && response.status < 500) {
    if (isHTML(response)) {
      try {
        const cache = await caches.open(shellCache);
        await cache.put(page, response.clone());
      } catch {}
    }
    return response;
  }
  const offlinePage = await caches.match(page, {cacheName: shellCache}).catch(() => undefined);
  if (offlinePage || response) return offlinePage || response;
  throw networkError;
}

let writes = 0;
async function asset(request) {
  const cache = await caches.open(assetCache).catch(() => null);
  const cached = await cache?.match(request).catch(() => undefined);
  if (cached) return cached;
  const response = await fetch(request);
  if (cache && (response.ok || response.type === 'opaque')) {
    try {
      await cache.put(request, response.clone());
      if (++writes % 16 === 1) {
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
    if (request.url === scope.href || request.url === page)
      event.respondWith(navigate(request));
    return;
  }
  const url = new URL(request.url);
  const image = request.destination === 'image' &&
    (url.href.startsWith(scope.href) || imageHosts.test(url.hostname));
  if (request.url === zipScript || image) event.respondWith(asset(request));
});
