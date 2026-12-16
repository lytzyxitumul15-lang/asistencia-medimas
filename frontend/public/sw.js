// Guarda la aplicación en el teléfono para poder abrirla sin conexión.
// Las llamadas a la API nunca se guardan: los marcajes sin conexión los maneja la propia aplicación.
const CACHE = 'medimas-v1'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api')) return

  // La página: primero la red (para recibir versiones nuevas); sin red, la última guardada
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copia = r.clone()
          caches.open(CACHE).then((c) => c.put('/index.html', copia))
          return r
        })
        .catch(() => caches.match('/index.html')),
    )
    return
  }

  // Archivos de la aplicación: los guardados primero
  e.respondWith(
    caches.match(req).then((guardado) =>
      guardado ||
      fetch(req).then((r) => {
        if (r.ok) {
          const copia = r.clone()
          caches.open(CACHE).then((c) => c.put(req, copia))
        }
        return r
      }),
    ),
  )
})
