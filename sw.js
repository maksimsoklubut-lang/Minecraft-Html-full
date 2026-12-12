// One complete, versioned snapshot per deployment. Updating the worker
// never swaps modules out from under a running world.
const prefix = 'mossvale-' + self.registration.scope + '-'
const version = prefix + '0.2.0'
const files = [
  './',
  './index.html',
  './style.css',
  './touch.css',
  './main.js',
  './vendor/three.js',
  './vendor/ui.woff2',
  './assets/atlas.png',
  './assets/mark.svg',
  './assets/title.svg',
  './assets/valley.webp',
  ...'audio blocks files icons input items jobs lite-view lite-world menu mesh meters player saves spawn survival vitals workshop terrain view wildlife worker world'
    .split(' ')
    .map((m) => './src/' + m + '.js'),
  ...'click hurt splash glass swim dig-cloth dig-grass dig-gravel dig-sand dig-snow dig-stone dig-wood step-grass step-gravel step-sand step-stone step-wood'
    .split(' ')
    .map((m) => './assets/audio/' + m + '.ogg')
]
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(files)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== version) await caches.delete(key)
      await self.clients.claim()
    })()
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(version)
      return (await cache.match(request)) || fetch(request)
    })()
  )
})
