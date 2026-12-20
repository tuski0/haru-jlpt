const OFFLINE_CACHE = 'haru-jlpt-offline-v2';
const OFFLINE = '/offline.html';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(OFFLINE_CACHE);
    await cache.add(new Request(OFFLINE, { cache: 'reload' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key =>
      key.startsWith('haru-jlpt-offline-') && key !== OFFLINE_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET' ||
      new URL(event.request.url).origin !== self.location.origin) return;
  // Never cache the app shell, study data or API responses: updates remain fresh.
  event.respondWith(fetch(event.request).catch(async () => {
    return await (await caches.open(OFFLINE_CACHE)).match(OFFLINE) ?? Response.error();
  }));
});
