/* The Chalet — service worker for install + app-shell offline. */
const CACHE = 'chalet-shell-v8';

const SHELL = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './img/hero.webp',
  './img/hero-m.webp',
  './img/valley.webp',
  './img/shutters.webp',
  './img/roof.webp',
  './img/timber.webp',
  './js/main.js',
  './js/config.js',
  './js/family.js',
  './js/devMode.js',
  './js/dates.js',
  './js/bringing.js',
  './js/snow.js',
  './js/install.js',
  './js/wifi.js',
  './js/home.js',
  './js/calendar.js',
  './js/issues.js',
  './js/stock.js',
  './js/weather.js',
  './js/notify.js',
  './js/emailTemplate.js',
  './js/houseChecklist.js'
];

// Libraries the page needs to start. Keep in step with index.html and the js/ imports;
// anything missed here is still cached the next time it is used online.
const FIREBASE = 'https://www.gstatic.com/firebasejs/10.7.1/';
const LIBS = [
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/js/bootstrap.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11',
  'https://cdn.jsdelivr.net/npm/browser-image-compression@2.0.2/dist/browser-image-compression.js',
  FIREBASE + 'firebase-app.js',
  FIREBASE + 'firebase-auth.js',
  FIREBASE + 'firebase-firestore.js',
  FIREBASE + 'firebase-storage.js'
];
// Stylesheets are listed apart because the fonts they point to are cached as well.
const LIB_STYLES = [
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.1/font/bootstrap-icons.css',
  'https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600&family=Marcellus&display=swap'
];

function isLibrary(url) {
  return url.hostname === 'cdn.jsdelivr.net'
    || url.hostname === 'fonts.googleapis.com'
    || url.hostname === 'fonts.gstatic.com'
    || (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'));
}

// Exact versions never change; "@11" and the Google Fonts stylesheet can.
function isPinned(url) {
  if (url.hostname === 'cdn.jsdelivr.net') return /@\d+\.\d+\.\d+/.test(url.pathname);
  return url.hostname !== 'fonts.googleapis.com';
}

// CORS mode makes the status readable, so an error page is never cached as a library.
function fetchLibrary(href) {
  return fetch(href, { mode: 'cors', credentials: 'omit' });
}

// Tells the browser to ask again every time, instead of reusing its own copy for 10 minutes.
function alwaysRecheck(response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-cache');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function store(key, response) {
  if (!response || !response.ok) return;
  const copy = response.clone();
  const cache = await caches.open(CACHE);
  await cache.put(key, copy);
}

function findCached(key) {
  return caches.match(key, { ignoreVary: true });
}

async function precacheLibrary(href) {
  const response = await fetchLibrary(href);
  await store(href, response);
  return response;
}

async function precacheStyle(href) {
  const response = await precacheLibrary(href);
  if (!response.ok) return;
  const css = await response.text();
  const fonts = [...css.matchAll(/url\(["']?([^"')]+\.woff2[^"')]*)["']?\)/g)]
    .map((match) => new URL(match[1], href).href);
  await Promise.allSettled([...new Set(fonts)].map(precacheLibrary));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((path) => new Request(path, { cache: 'reload' }))))
      // Best effort: a CDN hiccup must not block the update.
      .then(() => Promise.allSettled([
        ...LIBS.map(precacheLibrary),
        ...LIB_STYLES.map(precacheStyle)
      ]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

async function serveLibrary(event, url) {
  const href = event.request.url;
  if (isPinned(url)) {
    const cached = await findCached(href);
    if (cached) return cached;
  }
  try {
    const response = await fetchLibrary(href);
    event.waitUntil(store(href, response.clone()));
    return response;
  } catch (err) {
    const cached = await findCached(href);
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (isLibrary(url)) {
    event.respondWith(serveLibrary(event, url));
    return;
  }

  // Never cache Firebase data, photo storage or weather — always network.
  if (url.origin !== self.location.origin) return;

  // App shell: network first, fall back to cache (stale ok when offline).
  // GitHub Pages lets browsers reuse files for 10 minutes. Checking each one with the
  // server stops an update from pairing a new page with old scripts.
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((response) => {
        if (!response || !response.ok) return response;
        const fresh = alwaysRecheck(response);
        const copy = fresh.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        return fresh;
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') return caches.match('./index.html');
          return Response.error();
        })
      )
  );
});
