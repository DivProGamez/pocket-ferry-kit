/* Pocket Ferry Kit service worker — generated at build time. */
const CACHE = "pfk-field-notes-c8301c90f6f7";
const PRECACHE = ["./","./index.html","./assets/hero-ferry-Cw4ECt8f.webp","./assets/index-Bm2c7ghq.css","./assets/index-Bu4xcf1w.js","./assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","./assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","./assets/inter-greek-ext-wght-normal-DlzME5K_.woff2","./assets/inter-greek-wght-normal-CkhJZR-_.woff2","./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/inter-vietnamese-wght-normal-CBcvBZtf.woff2","./assets/splash-DiP3eI0o.webp","./icon-192.png","./icon-512.png","./icon.svg","./manifest.webmanifest"];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pfk-') && k !== CACHE && k.includes("field")).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch other origins
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    return fetch(req);
  })());
});

self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'pf-check-precache') return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      const missing = [];
      for (const f of PRECACHE) if (!(await cache.match(f))) missing.push(f);
      if (missing.length) event.source && event.source.postMessage({ type: 'pf-precache-error', error: missing.length + ' files missing' });
      else event.source && event.source.postMessage({ type: 'pf-precache-complete', files: PRECACHE.length });
    } catch (e) {
      event.source && event.source.postMessage({ type: 'pf-precache-error', error: String(e) });
    }
  })());
});
