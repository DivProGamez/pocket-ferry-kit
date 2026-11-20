/**
 * Vite plugin (Opus): offline shell for a Pocket Ferry Kit app.
 *
 * At build time it
 *   1. emits sw.js that precaches EVERY file in the build output (versioned by
 *      a hash of the file list + contents), serves them cache-first, and only
 *      reports "precache complete" after verifying each entry is stored;
 *   2. injects a strict Content-Security-Policy whose script-src allows the
 *      inline theme boot script by its exact SHA-256 hash.
 * No third-party network origin is ever contacted by the app.
 */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';

function swSource(cacheName: string, files: string[]): string {
  return `/* Pocket Ferry Kit service worker — generated at build time. */
const CACHE = ${JSON.stringify(cacheName)};
const PRECACHE = ${JSON.stringify(files)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pfk-') && k !== CACHE && k.includes(${JSON.stringify(cacheName.split('-')[1])})).map((k) => caches.delete(k))))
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
`;
}

function listFiles(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p, base));
    else out.push(relative(base, p).split('\\').join('/'));
  }
  return out;
}

export function ferryServiceWorker(opts: { appKey?: string } = {}): Plugin {
  let inlineHash = '';
  let publicDir = '';
  return {
    name: 'pocket-ferry-sw',
    apply: 'build',
    enforce: 'post',
    configResolved(cfg) {
      publicDir = cfg.publicDir;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const m = html.match(/<script>([\s\S]*?)<\/script>/);
        if (m?.[1]) inlineHash = createHash('sha256').update(m[1]).digest('base64');
        const csp = [
          "default-src 'self'",
          `script-src 'self'${inlineHash ? ` 'sha256-${inlineHash}'` : ''}`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "media-src 'self' blob: mediastream:",
          "font-src 'self'",
          "connect-src 'self'",
          "worker-src 'self'",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'none'",
        ].join('; ');
        return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);
      },
    },
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'sw.js');
      const h = createHash('sha256');
      for (const f of files.sort()) {
        const item = bundle[f]!;
        h.update(f);
        h.update(item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : Buffer.from(item.source));
      }
      const publicFiles = listFiles(publicDir);
      for (const f of publicFiles.sort()) {
        h.update(f);
        h.update(readFileSync(join(publicDir, f)));
      }
      const version = h.digest('hex').slice(0, 12);
      const all = new Set(['index.html', ...files, ...publicFiles]);
      const precache = ['./', ...[...all].map((f) => `./${f}`)];
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: swSource(`pfk-${opts.appKey ?? 'app'}-${version}`, precache),
      });
    },
  };
}
