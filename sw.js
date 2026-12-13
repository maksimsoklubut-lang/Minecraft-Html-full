// One complete, versioned snapshot per deployment. Updating the worker
// never swaps modules out from under a running world.
const prefix = 'mossvale-' + self.registration.scope + '-'
const version = prefix + '0.7.0'
const files = [
  './',
  './index.html',
  './style.css',
  './touch.css',
  './furnace.css',
  './loot.css',
  './main.js',
  './vendor/three.js',
  './vendor/ui.woff2',
  './assets/atlas.png',
  './assets/mark.svg',
  './assets/title.svg',
  './assets/valley.webp',
  ...'audio blocks crops dusk-lite dusk-shape dusk-view farm files furnace icons input items jobs lamps lite-view lite-world loot loot-view loot-lite menu mesh meters night player production roofs saves sight spawn survival vitals workshop terrain view weather weather-view weather-lite wildlife worker world'
    .split(' ')
    .map((m) => './src/' + m + '.js'),
  ...'click pickup eat till rain hurt splash glass swim dig-cloth dig-grass dig-gravel dig-sand dig-snow dig-stone dig-wood step-grass step-gravel step-sand step-stone step-wood'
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
