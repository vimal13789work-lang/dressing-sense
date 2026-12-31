const CACHE_NAME = 'dressing-sense-offline-v36';
const PRECACHE = [
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.json',
  '/js/app.js',
  '/js/auto-studio.js',
  '/js/cad-head-engine.js',
  '/js/catalog.js',
  '/js/face-part-mapper.js',
  '/js/face-topology.js',
  '/js/face3d-engine.js',
  '/js/head3d.js',
  '/js/i18n.js',
  '/js/idb-store.js',
  '/js/mediapipe-engine.js',
  '/js/offline-cv.js',
  '/js/overlays-svg.js',
  '/js/pro-features.js',
  '/js/pro-ui.js',
  '/js/recommendation-engine.js',
  '/js/renderer.js',
  '/js/storage.js',
  '/assets/overlay-meta.json',
  '/vendor/mediapipe/canonical_face_model.obj',
  '/assets/sample-man.jpg',
  '/assets/sample-woman.jpg',
  '/assets/hair-textured-quiff.png',
  '/assets/hair-classic-sidepart.png',
  '/assets/hair-pompadour-fade.png',
  '/assets/hair-french-crop.png',
  '/assets/hair-curtain-flow.png',
  '/assets/hair-slick-back.png',
  '/assets/hair-layered-bob.png',
  '/assets/hair-soft-waves.png',
  '/assets/hair-curtain-bangs.png',
  '/assets/hair-textured-pixie.png',
  '/assets/hair-butterfly-layers.png',
  '/assets/thumb-textured-quiff.jpg',
  '/assets/thumb-classic-sidepart.jpg',
  '/assets/thumb-pompadour-fade.jpg',
  '/assets/thumb-french-crop.jpg',
  '/assets/thumb-curtain-flow.jpg',
  '/assets/thumb-slick-back.jpg',
  '/assets/thumb-layered-bob.jpg',
  '/assets/thumb-soft-waves.jpg',
  '/assets/thumb-curtain-bangs.jpg',
  '/assets/thumb-textured-pixie.jpg',
  '/assets/thumb-butterfly-layers.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE).catch(() => {})).then(() => self.skipWaiting())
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
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return res;
        }
        return caches.match(event.request, { ignoreSearch: true }).then((cached) => cached || res);
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((cached) => cached || new Response('Offline', { status: 503 })))
  );
});
