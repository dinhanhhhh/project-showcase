const CACHE_VERSION = 'vibe-platform-v1'
const CORE_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/vibe-icon.svg', '/data/pages.json']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(CORE_SHELL)).catch(() => undefined),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_VERSION).map((oldKey) => caches.delete(oldKey)),
      ),
    ),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // Network-first cho navigation HTML để luôn cập nhật bản mới khi có mạng
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone()
          void caches.open(CACHE_VERSION).then((cache) => cache.put(req, clone))
          return res
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || caches.match('/'))),
    )
    return
  }

  // Stale-while-revalidate cho static assets JS/CSS/JSON/hình ảnh nội bộ
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone()
            void caches.open(CACHE_VERSION).then((cache) => cache.put(req, clone))
          }
          return res
        })
        .catch(() => cached)

      return cached || networkFetch
    }),
  )
})
