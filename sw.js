const CACHE_NAME = 'sts-exam-v6';
const CORE_ASSETS = [
  './',
  './exam.html',
  './admin.html',
  './manifest.json',
  './image.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isQuestionJson = url.pathname.endsWith('/question.json') || url.pathname.endsWith('question.json');

  // question.json yeroo hunda network irraa fiduuf yaali (offline yoo ta'e cache)
  if (isQuestionJson) {
    event.respondWith(
      fetch(new Request(req.url, { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./question.json', copy));
          }
          return res;
        })
        .catch(() => caches.match('./question.json'))
    );
    return;
  }

  // HTML/JS/JSON biroof network-first, bilbila offline yoo ta'e cache
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./exam.html')))
  );
});