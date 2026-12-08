/* C-Ops Tracker Service Worker: Network-first for HTML & /api/*, SWR for static assets, plus Web Push */

const CACHE_NAME = 'cops-tracker-static-v1';
const STATIC_ASSETS = ['/manifest.json', '/icon.svg', '/pwa-192x192.png', '/pwa-512x512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache authenticated or API routes; always go network-first
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/overlay/') ||
    url.pathname.startsWith('/embed/') ||
    request.headers.has('authorization')
  ) {
    event.respondWith(fetch(request));
    return;
  }

  // Network-first for HTML navigation requests
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((response) => response)
        .catch(() => caches.match('/') || new Response('Offline — please reconnect.', { status: 503 }))
    );
    return;
  }

  // Stale-while-revalidate for static JS, CSS, fonts, and images
  const isStatic = /\.(?:js|css|svg|png|jpg|jpeg|webp|ico|woff2?|json)$/i.test(url.pathname);
  if (isStatic) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const networkPromise = fetch(request)
            .then((networkRes) => {
              if (networkRes && networkRes.ok && networkRes.status === 200) {
                cache.put(request, networkRes.clone());
              }
              return networkRes;
            })
            .catch(() => cached);
          return cached || networkPromise;
        })
      )
    );
  }
});

// Web Push notification handler
self.addEventListener('push', (event) => {
  let data = {
    title: 'C-Ops Tracker Alert',
    body: 'New activity from a player you follow.',
    url: '/',
    tag: 'cops-tracker-alert',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        data = {
          title: typeof parsed.title === 'string' ? parsed.title : data.title,
          body: typeof parsed.body === 'string' ? parsed.body : data.body,
          url: typeof parsed.url === 'string' ? parsed.url : data.url,
          tag: typeof parsed.tag === 'string' ? parsed.tag : data.tag,
        };
      }
    }
  } catch {
    const text = event.data?.text();
    if (text) data.body = text;
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: data.tag,
      data: { url: data.url },
    })
  );
});

// Open target route (e.g., /live or /p/:id) when user taps the notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification.data?.url || '/';
  const safePath = typeof rawUrl === 'string' && rawUrl.startsWith('/') ? rawUrl : '/';
  const targetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
