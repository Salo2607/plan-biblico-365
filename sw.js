const CACHE_NAME = 'plan-biblico-365-v20.0';
const APP_SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

function fetchWithTimeout(request, timeoutMs) {
  if (typeof AbortController === 'undefined') {
    return fetch(request, { cache: 'no-cache' });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { cache: 'no-cache', signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

async function precacheResilient(cache, urls) {
  await Promise.allSettled(
    urls.map(async u => {
      try {
        const res = await fetch(u, { cache: 'no-cache' });
        if (res && res.ok) await cache.put(u, res);
      } catch (e) {}
    })
  );
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await precacheResilient(cache, APP_SHELL);
      // Optional non-blocking precache of local biblia.json for instant offline reading
      await precacheResilient(cache, ['./biblia.json', './estudios.json', './conexiones.json']);
    })
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('plan-biblico-365-') && k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (!url.protocol.startsWith('http')) return;

  const isLocal = url.origin === self.location.origin;
  const isAppShell = isLocal && (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'));
  const isBibleJson = isLocal && url.pathname.endsWith('/biblia.json');
  const isEstudiosJson = isLocal && url.pathname.endsWith('/estudios.json');
  const isConexionesJson = isLocal && url.pathname.endsWith('/conexiones.json');

  if (isAppShell || isBibleJson || isEstudiosJson || isConexionesJson) {
    const timeoutMs = (isBibleJson || isEstudiosJson || isConexionesJson) ? 8000 : 4000;
    e.respondWith(
      fetchWithTimeout(e.request, timeoutMs)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request).then(cached => {
          if (cached) return cached;
          if (isAppShell) return caches.match('./index.html').then(idx => idx || Response.error());
          return Response.error();
        }))
    );
    return;
  }

  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
