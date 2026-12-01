/* peaceofmind PWA Service Worker — offline shell cache, mai cache sulle chiamate API Google Drive */
const CACHE_NAME = 'pom-mobile-v2.261201-fix1';

const APP_SHELL = [
  './',
  './index.html',
  './mobile.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './styles/tokens.css',
  './styles/mobile.css',
  './js/core/dom.js',
  './js/core/icons.js',
  './js/core/vault.js',
  './js/core/theme.js',
  './js/core/feedback.js',
  './js/core/googleDriveVault.js',
  './js/modules/tasks/constants.js',
  './js/modules/tasks/taskModel.js',
  './js/modules/notes/notesModel.js',
  './js/modules/expenses/expenseModel.js',
  './js/mobile/mobileStore.js',
  './js/mobile/mobileApp.js',
  './js/mobile/mobileTasks.js',
  './js/mobile/mobileNotes.js',
  './js/mobile/mobileExpenses.js',
  './js/mobile/mobileSettings.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    )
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
  // Mai intercettare Google APIs, OAuth, o chiamate /api/ locali
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  // Network-first con fallback a cache: garantisce aggiornamenti rapidi quando online e apertura istantanea offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./')))
  );
});
