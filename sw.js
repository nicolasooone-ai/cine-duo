// ============================================================================
// CinéDuo PWA Service Worker (v11 — Network-First + Offline Cinema Fallback)
// Guarantees instant GitHub Pages updates online while working offline too.
// ============================================================================

const CACHE_NAME = 'cineduo-pwa-v12';

const APP_SHELL_URLS = [
  './',
  './index.html',
  './manifest.webmanifest?v=12',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './css/tokens.css?v=12',
  './css/layout.css?v=12',
  './css/components3d.css?v=12',
  './js/app.js?v=12',
  './js/data/movies.js?v=12',
  './js/services/state.js?v=12',
  './js/services/posterService.js?v=12',
  './js/services/infiniteCatalog.js?v=12',
  './js/services/recommendationEngine.js?v=12',
  './js/services/liveDuoSync.js?v=12',
  './js/services/achievementsService.js?v=12',
  './js/services/ticketShareService.js?v=12',
  './js/engine/stage3d.js?v=12',
  './js/engine/tilt3d.js?v=12',
  './js/engine/awwwardsMotion.js?v=12',
  './js/modes/hubView.js?v=12',
  './js/modes/trailerZapping.js?v=12',
  './js/modes/mysteryMode.js?v=12',
  './js/modes/moodPicker.js?v=12',
  './js/modes/duelArena.js?v=12',
  './js/modes/swipeDuo.js?v=12',
  './js/modes/jarWheel3d.js?v=12',
  './js/modes/explorerView.js?v=12',
  './js/modes/settingsModal.js?v=12'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL_URLS.map((u) => cache.add(u)))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never intercept cross-origin media, trailers, MQTT WSS, APIs, or fonts
  if (url.origin !== self.location.origin) return;

  // Network-First strategy: fresh GitHub Pages builds always win when online
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => cached || caches.match('./index.html'))
      )
  );
});
