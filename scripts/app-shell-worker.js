const scope = self.registration.scope
const cachePrefix = `lp-hedge-planner:${scope}:`
const cacheName = `${cachePrefix}${shellVersion}`
const index = new URL('index.html', scope).href
const files = new Set(shellPaths.map((path) => new URL(path, scope).href))

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll([...files].map((url) => new Request(url, { cache: 'reload' })))
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const obsolete = (await caches.keys()).filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
    await Promise.all(obsolete.map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.search = ''
  const isCalculator = request.mode === 'navigate' && (url.href === scope || url.href === index)
  const asset = isCalculator ? index : request.url
  if (!files.has(asset)) return

  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    return (await cache.match(asset)) ?? fetch(request)
  })())
})
