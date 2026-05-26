const CACHE_NAME = 'fixmystreet-cache-v18';
const staticAssets = [
  '/',
  '/index.html',
  '/properties.html',
  // NOTE: login.html and signup.html are intentionally excluded from the cache.
  // Auth pages must always be fetched fresh to avoid stale JavaScript bugs.
  '/profile.html',
  '/report.html',
  '/icon.svg',
  '/manifest.json',
  '/header.js',
  '/assets/slides/1-hero.png',
  '/assets/slides/2-report.png',
  '/assets/slides/3-dashboard.png',
  '/assets/slides/4-properties.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(staticAssets))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // NEVER cache API or health checks
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/health')) {
    event.respondWith(fetch(request));
    return;
  }

  // Cache-first for static assets and CDN resources
  if (staticAssets.includes(url.pathname) || url.hostname.includes('cdnjs') || url.hostname.includes('fonts.googleapis')) {
    event.respondWith(cacheFirst(request));
  } else {
    // Network-first for dynamic HTML pages
    event.respondWith(networkFirst(request));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const cachedResponse = await cache.match(req);
  return cachedResponse || fetch(req);
}

async function networkFirst(req) {
  try {
    const res = await fetch(req);
    // Only cache successful GET responses
    if (res.ok && req.method === 'GET') {
      const cache = await caches.open(CACHE_NAME);
      cache.put(req, res.clone());
    }
    return res;
  } catch (error) {
    const cached = await caches.match(req);
    return cached || new Response('Offline - please check your connection.', { status: 503 });
  }
}
