/* eslint-disable no-restricted-globals */
// GENIC Service Worker — Phase 9
// Safe static app shell caching + real Web Push handling.
// STRICT PRIVACY: NEVER caches /api/*, Supabase traffic, auth tokens, or private user data.

const CACHE_VERSION = 'genic-static-v1';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

const STATIC_EXT_REGEX = /\.(?:js|css|svg|png|jpg|jpeg|webp|ico|woff2?|ttf)$/i;

function isPrivateOrDynamicRequest(request, url) {
  // Never cache non-GET requests
  if (request.method !== 'GET') return true;

  // Never cache requests carrying auth headers
  if (request.headers.has('authorization') || request.headers.has('x-supabase-api-version')) {
    return true;
  }

  // Only handle http(s) same-origin requests in cache
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return true;
  if (url.origin !== self.location.origin) return true;

  // Never cache API endpoints, Supabase paths, or service worker itself
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/api' ||
    url.pathname === '/sw.js' ||
    url.pathname.includes('supabase')
  ) {
    return true;
  }

  return false;
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/offline.html' ||
    pathname === '/icon.svg' ||
    pathname === '/pwa-192x192.png' ||
    pathname === '/pwa-512x512.png' ||
    pathname === '/pwa-maskable-512x512.png' ||
    pathname === '/apple-touch-icon.png' ||
    STATIC_EXT_REGEX.test(pathname)
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      await Promise.allSettled(
        APP_SHELL_ASSETS.map(async (asset) => {
          try {
            const response = await fetch(asset, { cache: 'reload' });
            if (response && response.ok && response.type === 'basic') {
              await cache.put(asset, response);
            }
          } catch {
            // Skip unavailable asset without breaking install
          }
        })
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('genic-') && key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly bypass caching for API, Supabase, cross-origin, auth, and non-GET requests
  if (isPrivateOrDynamicRequest(request, url)) {
    return;
  }

  // Network-first for HTML navigations; fall back to offline.html when offline.
  // Never store authenticated page API payloads (HTML shell only).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_VERSION);
        const offlinePage = await cache.match('/offline.html');
        if (offlinePage) return offlinePage;
        return new Response('You are offline.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
    );
    return;
  }

  // Stale-while-revalidate ONLY for same-origin static assets
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (
              response &&
              response.ok &&
              response.type === 'basic' &&
              !response.headers.get('set-cookie')
            ) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => cached || Response.error());

        return cached || networkPromise;
      })
    );
  }
});

function sanitizeNotificationUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return '/app/notifications';
  }
  const trimmed = rawUrl.trim();
  // Allow only same-origin relative paths
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin === self.location.origin) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // Fall through to safe default
  }
  return '/app/notifications';
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 120)
      : 'GENIC';
  const body =
    typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim().slice(0, 280)
      : 'You have a new notification in GENIC.';
  const targetUrl = sanitizeNotificationUrl(payload.url);
  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim().slice(0, 64)
      : 'genic-notification';

  const options = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: Boolean(payload.renotify),
    data: {
      url: targetUrl,
      category: typeof payload.category === 'string' ? payload.category : 'general',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification && event.notification.data ? event.notification.data.url : '';
  const targetPath = sanitizeNotificationUrl(rawUrl);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          return client.focus().then((focused) => {
            if (focused && 'navigate' in focused) {
              return focused.navigate(targetPath).catch(() => focused);
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetPath);
      }
      return undefined;
    })
  );
});
