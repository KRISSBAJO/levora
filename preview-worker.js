// The preview server prepends the bundle version and asset paths.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(files)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim()
    for (const name of await caches.keys()) {
      if (name.startsWith('levora-preview-') && name !== version) await caches.delete(name)
    }
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const saved = path => caches.open(version).then(cache => cache.match(path))
  if (request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => saved('/levora-offline/index.html')))
  } else if (files.includes(url.pathname)) {
    event.respondWith(saved(url.pathname).then(hit => hit || fetch(request)))
  }
})
