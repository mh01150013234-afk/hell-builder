self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { self.clients.claim(); });
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.indexOf('/api/') === 0) return;
  e.respondWith(
    caches.open('hell-v1').then(function (cache) {
      return fetch(e.request).then(function (res) {
        if (res && res.status === 200 && url.origin === location.origin) cache.put(e.request, res.clone());
        return res;
      }).catch(function () { return cache.match(e.request); });
    })
  );
});
