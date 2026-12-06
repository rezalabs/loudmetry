const CACHE_VERSION = 'dev';
// The site is served from a project path, so cache keys and offline fallbacks
// are built from this script's own directory instead of a fixed prefix.
const BASE = new URL('.', self.location.href).pathname.replace(/\/$/, '');
// The build step in scripts/build-service-worker.mjs replaces this list with the
// hashed bundle files of the export, so a first visit caches everything the app
// needs offline even though those files load before this worker takes control.
const PRECACHE_ASSETS = [];
// The precache holds the offline entry points and is never pruned. The runtime
// cache holds responses captured while online and is bounded.
const PRECACHE = `loudmetry-precache-${CACHE_VERSION}`;
const RUNTIME = `loudmetry-runtime-${CACHE_VERSION}`;
const NOT_FOUND_ASSET = BASE + '/404.html';
const CORE_ASSETS = [
  BASE + '/',
  BASE + '/faq',
  BASE + '/privacy',
  BASE + '/manifest.json',
  BASE + '/images/icon.svg',
];
const RUNTIME_CACHE_LIMIT = 50;

// Limit the number of items in the runtime cache
const limitCacheSize = (name, size) => {
  caches.open(name).then((cache) => {
    cache.keys().then((keys) => {
      if (keys.length > size) {
        // Use arrow function so limitCacheSize is called AFTER delete resolves,
        // not synchronously during .then() argument evaluation
        cache.delete(keys[0]).then(() => limitCacheSize(name, size));
      }
    });
  });
};

/**
 * Install event
 * Pre-caches the core assets and the error document. The error document is
 * fetched separately because the origin serves it with a 404 status, and
 * Cache.addAll rejects any response outside the 200 range. It is stored with a
 * normalized 404 status so offline navigations match the origin.
 */
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(PRECACHE).then(async (cache) => {
      await cache.addAll([...CORE_ASSETS, ...PRECACHE_ASSETS.map((asset) => BASE + asset)]);

      try {
        const response = await fetch(NOT_FOUND_ASSET);
        await cache.put(
          NOT_FOUND_ASSET,
          new Response(await response.text(), {
            status: 404,
            statusText: 'Not Found',
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }),
        );
      } catch {
        // The host may not expose the error document directly, or the install
        // may run offline. The shell fallback still covers navigations.
      }
    }),
  );
});

/**
 * Activate event
 * Removes caches that do not belong to the current version.
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== PRECACHE && cacheName !== RUNTIME) {
              return caches.delete(cacheName);
            }
          }),
        );
      })
      .then(() => self.clients.claim()),
  );
});

/**
 * Fetch event
 * Implements Network First strategy:
 * 1. Attempts network fetch.
 * 2. On success, caches the response in the bounded runtime cache.
 * 3. On failure, returns the exact cached response, then the error document for
 *    navigations, then the cached shell.
 */
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        // Check if we received a valid response
        if (!networkResponse || networkResponse.status !== 200) {
          return networkResponse;
        }

        // Security: Only cache basic or CORS responses from same origin
        const isBasic = networkResponse.type === 'basic';
        const isCors = networkResponse.type === 'cors';
        const isSameOrigin = networkResponse.url.startsWith(self.location.origin);

        if (isBasic || (isCors && isSameOrigin)) {
          const responseToCache = networkResponse.clone();
          caches.open(RUNTIME).then((cache) => {
            cache.put(event.request, responseToCache);
            limitCacheSize(RUNTIME, RUNTIME_CACHE_LIMIT);
          });
        }

        return networkResponse;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;

        if (event.request.mode === 'navigate') {
          const notFound = await caches.match(NOT_FOUND_ASSET);
          if (notFound) return notFound;

          const shell =
            (await caches.match(BASE + '/')) || (await caches.match(BASE + '/index.html'));
          if (shell) return shell;
        }

        return Response.error();
      }),
  );
});
