/**
 * Assembles the deployable static site (Opus):
 *   site/index.html        launcher (choose an app)
 *   site/tool-library/     apps/tool-library/dist
 *   site/field-notes/      apps/field-notes/dist
 * One origin → both apps share the appearance preference; each app keeps its
 * own IndexedDB database and service worker scope.
 * Usage: npm run site   (builds first)   ·   node scripts/assemble-site.mjs
 */

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const apps = ['tool-library', 'field-notes'];
for (const a of apps) {
  if (!existsSync(`apps/${a}/dist/index.html`)) {
    console.error(`apps/${a}/dist is missing — run "npm run build" first.`);
    process.exit(1);
  }
}
rmSync('site', { recursive: true, force: true });
mkdirSync('site', { recursive: true });
for (const a of apps) cpSync(`apps/${a}/dist`, `site/${a}`, { recursive: true, filter: (src) => !src.endsWith('.map') });
cpSync('apps/tool-library/public/icon.svg', 'site/icon.svg');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; script-src 'none'; object-src 'none'; base-uri 'self'" />
<title>Pocket Ferry Kit — sample apps</title>
<link rel="icon" href="./icon.svg" type="image/svg+xml" />
<style>
  :root{color-scheme:dark light;font-family:'Segoe UI',system-ui,-apple-system,sans-serif}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#031326;color:#f5f9ff}
  @media (prefers-color-scheme: light){body{background:#f6f9fc;color:#102d3e}a.card{background:#fff!important;border-color:#d3e1e9!important}p{color:#526675!important}}
  main{width:min(880px,92vw);padding:32px 0}
  h1{font-size:clamp(32px,5vw,52px);margin:0 0 8px;letter-spacing:-.03em}
  p{color:#9fbdd0;margin:0 0 28px;font-size:18px;line-height:1.5}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px}
  a.card{display:block;padding:28px;border-radius:20px;text-decoration:none;color:inherit;background:#08253e;border:1px solid #1b5274}
  a.card:hover,a.card:focus-visible{border-color:#00e8f5;outline:none}
  a.card strong{display:block;font-size:24px;margin-bottom:6px}
  img{width:64px;height:64px;margin-bottom:16px}
</style>
</head>
<body>
<main>
  <img src="./icon.svg" alt="" />
  <h1>Pocket Ferry Kit</h1>
  <p>Offline sync by QR ferry. Two sample apps built on the same shared kit. Each keeps its data on this device and syncs with nearby devices by animated QR codes.</p>
  <div class="grid">
    <a class="card" href="./tool-library/"><strong>Tool Library</strong>Lend shared tools offline; double-lends become explicit conflicts.</a>
    <a class="card" href="./field-notes/"><strong>Field Notes</strong>Field observations that merge edits from several devices.</a>
  </div>
</main>
</body>
</html>
`;
writeFileSync('site/index.html', html);
writeFileSync('site/.nojekyll', '');
console.log('site/ assembled:', apps.map((a) => `site/${a}/`).join(', '));
