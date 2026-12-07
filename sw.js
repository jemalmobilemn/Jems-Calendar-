// Jems Calendar - 100% Offline Service Worker (Redirect-Safe Cache-First)
const CACHE = 'jems-cal-offline-v8';
const CORE_ASSETS = [
  './',
  './index.html',
  './Jems_Calendar_5.html',
  './manifest.webmanifest'
];

// Strip response.redirected flag so iOS Safari & Chrome never reject cached responses from Vercel/Netlify cleanUrls
async function cleanResponse(res) {
  if (!res || !res.redirected) return res;
  const body = await res.blob();
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: new Headers(res.headers)
  });
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      for (const url of CORE_ASSETS) {
        try {
          const res = await fetch(url, { cache: 'reload' });
          if (res && res.ok) {
            await cache.put(url, await cleanResponse(res));
          }
        } catch (_) {}
      }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'CACHE_URL' && e.data.url) {
    caches.open(CACHE).then(async (cache) => {
      try {
        const res = await fetch(e.data.url, { cache: 'no-cache' });
        if (res && res.ok) {
          await cache.put(e.data.url, await cleanResponse(res));
        }
      } catch (_) {}
    });
  }
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  const reqUrl = new URL(e.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached =
        (await cache.match(e.request, { ignoreSearch: true })) ||
        (await cache.match('./', { ignoreSearch: true })) ||
        (await cache.match('./index.html', { ignoreSearch: true })) ||
        (await cache.match('./Jems_Calendar_5.html', { ignoreSearch: true }));

      // Update cache in background when online, return cached immediately if available
      const netPromise = fetch(e.request)
        .then(async (res) => {
          if (res && res.ok) {
            const clean = await cleanResponse(res);
            await cache.put(e.request, clean.clone());
            await cache.put('./', clean.clone());
            await cache.put('./index.html', clean.clone());
            return clean;
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        e.waitUntil(netPromise);
        return cached;
      }
      const netRes = await netPromise;
      return netRes || new Response('Offline', { status: 503, statusText: 'Offline' });
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(e.request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(e.request);
      if (res && res.ok) {
        const clean = await cleanResponse(res);
        await cache.put(e.request, clean.clone());
        return clean;
      }
      return res;
    } catch (_) {
      return new Response('', { status: 504 });
    }
  })());
});
