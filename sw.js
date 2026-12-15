const CACHE_NAME = 'bazi-nagar-shell-v10';

const APP_SHELL_URLS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './lib/three.min.js',
  './src/main.js',
  './src/ui.js',
  './src/cityLayout.js',
  './src/cityWorld.js',
  './src/cityLife.js',
  './src/metroSystem.js',
  './src/placesWorld.js',
  './src/economy.js',
  './src/houseBuilder.js',
  './src/modes.js',
  './src/cameraControls.js',
  './src/carFactory.js',
  './src/storyGenerator.js',
  './src/audioManager.js',
  './src/residentsConfig.js',
  './assets/car_engine.mp3',
  './assets/car_rev.mp3',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('bazi-nagar-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Residents data: always network-first so live city updates arrive immediately, offline fallback if cached
  if (url.pathname.endsWith('/residents.json')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./residents.json', copy));
          }
          return response;
        })
        .catch(() => caches.match('./residents.json'))
    );
    return;
  }

  // App shell & navigation: network-first for automatic updates ("har update apne-aap"), cached shell offline
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && !url.pathname.endsWith('/admin.html')) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        if (request.mode === 'navigate' && !url.pathname.endsWith('/admin.html')) {
          return caches.match('./index.html');
        }
        return Response.error();
      })
  );
});
