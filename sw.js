const CACHE_PREFIX = 'sts-exam-';
const CACHE_VERSION = '20261230-auto';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;
const QUESTION_URL = './question.json';
const SYNC_INTERVAL_MS = 15000;

const CORE_ASSETS = [
  './',
  './exam.html',
  './admin.html',
  './exam-question-loader.js',
  './manifest.json',
  './image.jpg'
];

let lastKnownJsonSignature = '';

async function broadcastToClients(payload) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) {
    client.postMessage(payload);
  }
}

async function fetchAndSyncQuestionJson(forceBroadcast = false) {
  const bustUrl = `${QUESTION_URL}?v=${Date.now()}&r=${Math.random().toString(36).slice(2, 8)}`;
  const res = await fetch(bustUrl, {
    cache: 'no-store',
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache'
    }
  });
  if (!res || !res.ok) return null;

  const text = await res.text();
  const signature = `${text.length}:${text.slice(0, 160)}:${text.slice(-160)}`;

  const cache = await caches.open(CACHE_NAME);
  await cache.put(
    QUESTION_URL,
    new Response(text, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    })
  );

  const changed = signature !== lastKnownJsonSignature;
  lastKnownJsonSignature = signature;

  if (changed || forceBroadcast) {
    await broadcastToClients({
      type: 'REFRESH_QUESTION_JSON',
      event: 'EXAM_JSON_UPDATED',
      updatedAt: Date.now()
    });
  }
  return text;
}

function startBackgroundQuestionWatcher() {
  setInterval(() => {
    fetchAndSyncQuestionJson(false).catch(() => {});
  }, SYNC_INTERVAL_MS);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
      .then(() => fetchAndSyncQuestionJson(false).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
      .then(() => {
        startBackgroundQuestionWatcher();
        return fetchAndSyncQuestionJson(true).catch(() => {});
      })
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'REFRESH_QUESTION_JSON' || data.type === 'FORCE_SYNC_EXAM') {
    event.waitUntil(fetchAndSyncQuestionJson(true).catch(() => {}));
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;
  if (!isSameOrigin) return;

  const isQuestionJson = url.pathname.endsWith('/question.json') || url.pathname.endsWith('question.json');
  const isHtml = req.mode === 'navigate' || url.pathname.endsWith('.html');

  if (isQuestionJson) {
    event.respondWith(
      fetchAndSyncQuestionJson(false)
        .then((text) => {
          if (text !== null) {
            return new Response(text, {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store'
              }
            });
          }
          return caches.match(QUESTION_URL);
        })
        .catch(() => caches.match(QUESTION_URL))
    );
    return;
  }

  if (isHtml) {
    event.respondWith(
      fetch(new Request(req.url, { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy).catch(() => {}));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./exam.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkPromise = fetch(new Request(req.url, { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy).catch(() => {}));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkPromise;
    })
  );
});