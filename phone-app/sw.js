// Keeps the app itself on the phone, so it opens with no internet.
// VERSION is a fingerprint of the files below. A test fails, and prints the new one, when they change.
const VERSION = 'dubki-6e015d93ab';
const FILES = [
  './', 'index.html', 'styles.css', 'app.js', 'store.js', 'search.js', 'art.js', 'dig.js', 'export.js', 'steps.js', 'reels.js', 'manifest.webmanifest',
  'fonts/fonts.css', 'fonts/baloo-arabic.woff2', 'fonts/baloo-latin.woff2', 'fonts/lalezar-arabic.woff2', 'fonts/lalezar-latin.woff2',
  'logo/icon.svg', 'logo/icon-192.png', 'logo/icon-512.png', 'logo/icon-maskable-512.png',
];

addEventListener('install', (e) => {
  // reload: take the files from the site, not from the browser's own older copies.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => skipWaiting()));
});
addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((v) => v !== VERSION).map((v) => caches.delete(v)))).then(() => clients.claim()));
});
addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((kept) => kept ?? fetch(e.request)));
});
