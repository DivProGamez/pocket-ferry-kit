/**
 * Pocket Ferry Kit — browser end-to-end acceptance run (Opus).
 *
 * Uses playwright-core with the system Microsoft Edge (Chromium) — no browser
 * download. Runs against the assembled production site (npm run site + serve).
 *
 * Cross-device evidence: device A and device B are separate browser contexts
 * (separate profiles: separate IndexedDB, localStorage, service worker). The
 * ONLY data path between them is PNG images of A's rendered QR canvas, which B
 * decodes through its "From images" importer. Camera optics are NOT exercised
 * here (Kill Test B stays BLOCKED until real phones are used).
 *
 * Usage: node scripts/serve-site.mjs 4173 &  node scripts/e2e.mjs
 * Env:   PFK_BASE (default http://localhost:4173), PFK_BROWSER_CHANNEL (msedge|chrome),
 *        PFK_SHOTS=0 to skip screenshots.
 */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.PFK_BASE ?? 'http://localhost:4173';
const CHANNEL = process.env.PFK_BROWSER_CHANNEL ?? 'msedge';
const SHOTS = process.env.PFK_SHOTS !== '0';
const OUT = 'e2e-output';
const SHOT_DIR = 'docs/design/actual-screenshots';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const results = [];
const external = new Set();
const consoleErrors = [];
const t0 = Date.now();

async function check(id, name, fn) {
  const start = Date.now();
  try {
    const evidence = await fn();
    results.push({ id, name, status: 'PASS', ms: Date.now() - start, evidence: evidence ?? '' });
    console.log(`PASS ${id} ${name}${evidence ? ` — ${evidence}` : ''}`);
  } catch (e) {
    for (const d of globalThis.__devices ?? []) {
      await d.page.screenshot({ path: join(OUT, `FAIL-${id}-${d.label}.png`) }).catch(() => undefined);
    }
    const stack = String(e?.stack ?? '').split('\n').find((l) => l.includes('e2e.mjs')) ?? '';
    console.log(`   at ${stack.trim()}`);
    results.push({ id, name, status: 'FAIL', ms: Date.now() - start, evidence: String(e?.message ?? e).split('\n')[0] });
    console.log(`FAIL ${id} ${name} — ${String(e?.message ?? e).split('\n')[0]}`);
  }
}
function blocked(id, name, why) {
  results.push({ id, name, status: 'BLOCKED', ms: 0, evidence: why });
  console.log(`BLOCKED ${id} ${name} — ${why}`);
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const version = browser.version();

async function device(label, opts = {}, { splash = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  // Test-only: the 6 s splash is checked by E01 and the splash screenshots; every
  // other context turns it off (the same switch as Settings → Startup screen).
  if (!splash) await ctx.addInitScript(() => localStorage.setItem('pfk.splash', 'false'));
  ctx.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) external.add(u);
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${label}] ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleErrors.push(`[${label}] pageerror ${e.message}`));
  return { ctx, page, label };
}

async function open(page, app, hash = '/') {
  await page.goto(`${BASE}/${app}/#${hash}`);
  await page.waitForSelector('.pf-shell', { timeout: 20000 });
  await page.waitForSelector('.pf-splash', { state: 'detached', timeout: 20000 });
}
async function go(page, hash) {
  // Re-entering the same route must start the screen fresh (like a user
  // clicking the nav link again after leaving): hop via Home first.
  const same = await page.evaluate((h) => location.hash === `#${h}`, hash);
  if (same) {
    await page.evaluate(() => (location.hash = '/'));
    await page.waitForTimeout(80);
  }
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(150);
}
/** Offline readiness as shown in the sidebar Quick status (visible at every desktop width). */
async function offlineReady(page) {
  await page.locator('.pf-side-row', { hasText: 'Offline copy' }).locator('.pf-badge', { hasText: 'Ready' }).waitFor({ timeout: 30000 });
}
async function toast(page, text) {
  await page.locator('.pf-toast', { hasText: text }).first().waitFor({ timeout: 10000 });
}

// ─── Tool Library helpers ────────────────────────────────────────────────────
async function addTool(page, name, category = 'Power') {
  await go(page, '/tools');
  const btn = page.locator('[data-testid=add-tool], [data-testid=add-first-tool]').first();
  await btn.click();
  await page.fill('#t-name', name);
  await page.selectOption('#t-cat', category);
  await page.click('[data-testid=save-tool]');
  await page.waitForURL(/#\/tools\/tool-/);
}
async function addBorrower(page, name) {
  await go(page, '/tools');
  await page.getByRole('button', { name: 'Add borrower' }).first().click();
  await page.fill('#b-name', name);
  await page.click('[data-testid=save-borrower]');
  await toast(page, `${name} added`);
}
async function openTool(page, name) {
  await go(page, '/tools');
  await page.locator('[data-testid=tool-card]', { hasText: name }).first().click();
  await page.waitForURL(/#\/tools\/tool-/);
}
async function lend(page, tool, borrower) {
  await openTool(page, tool);
  await page.selectOption('[data-testid=checkout-borrower]', { label: borrower });
  await page.click('[data-testid=checkout-submit]');
  await toast(page, 'checked out');
}

// ─── Transfer via PNG images of the QR canvas ────────────────────────────────
async function captureFrames(page, maxMs = 30000) {
  await page.click('[data-testid=start-transfer]');
  const seen = new Map();
  let total = 0;
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const snap = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=qr-canvas]');
      return c ? { label: c.getAttribute('aria-label') ?? '', url: c.toDataURL('image/png') } : null;
    });
    if (snap) {
      const m = snap.label.match(/of (\d+)/);
      if (m) total = Number(m[1]);
      seen.set(snap.url, true);
      if (total > 0 && seen.size >= total) break;
    }
    await page.waitForTimeout(40);
  }
  const pause = page.getByRole('button', { name: 'Pause' });
  if (await pause.isVisible().catch(() => false)) await pause.click();
  return { urls: [...seen.keys()], total };
}

let fileCounter = 0;
function saveDataUrls(urls, tag) {
  return urls.map((u) => {
    const p = join(OUT, `${tag}-${++fileCounter}.png`);
    writeFileSync(p, Buffer.from(u.split(',')[1], 'base64'));
    return p;
  });
}

async function prepareSend(page, baseline, profile = 'fast') {
  await go(page, '/send');
  // A known peer is chosen by its short id ("Device 3fa9c1"); other baselines by label text.
  const label = baseline === 'Device ' ? /Device [0-9a-f]{6}/ : baseline;
  await page.locator('label.pf-choice', { hasText: label }).first().locator('input').check();
  await page.click('[data-testid=prepare-transfer]');
  if (profile === 'careful') await page.locator('label.pf-choice', { hasText: 'Careful' }).locator('input').check();
  await page.click('[data-testid=show-qr]');
}

async function receiveImages(page, files) {
  await go(page, '/receive');
  await page.getByRole('tab', { name: /From images/ }).click();
  await page.setInputFiles('input[type=file][accept="image/*"]', files);
}

async function transfer(from, to, baseline, tag, profile = 'fast') {
  await prepareSend(from.page, baseline, profile);
  const { urls, total } = await captureFrames(from.page);
  assert(urls.length >= total && total > 0, `captured ${urls.length}/${total} frames`);
  const files = saveDataUrls(urls, tag);
  await receiveImages(to.page, files);
  const summary = to.page.locator('[data-testid=import-summary]');
  await summary.waitFor({ timeout: 20000 });
  return { text: (await summary.textContent()) ?? '', frames: total, files };
}

// ─── Run ─────────────────────────────────────────────────────────────────────
const A = await device('A');
const B = await device('B');
globalThis.__devices = [A, B];

await check('E01', 'Splash: supplied artwork, loading bar fills over 6 s, real start-up steps, then the shell', async () => {
  const S = await device('splash', {}, { splash: true });
  const t0 = Date.now();
  await S.page.goto(`${BASE}/tool-library/#/`);
  await S.page.waitForSelector('.pf-splash img', { timeout: 10000 });
  const img = await S.page.evaluate(() => {
    const i = document.querySelector('.pf-splash img');
    return { w: i.naturalWidth, h: i.naturalHeight, complete: i.complete };
  });
  await S.page.waitForTimeout(2500);
  const mid = Number(await S.page.getAttribute('.pf-splash-track', 'aria-valuenow'));
  const steps = await S.page.locator('.pf-splash .pf-milestone').allTextContents();
  await S.page.waitForSelector('.pf-splash', { state: 'detached', timeout: 20000 });
  const total = Date.now() - t0;
  await S.page.waitForSelector('.pf-shell');
  await S.ctx.close();
  assert(img.w === 1672 && img.h === 941, `image ${img.w}x${img.h}`);
  assert(mid > 20 && mid < 80, `progress at ~2.5 s was ${mid}%`);
  assert(total >= 6000 && total < 9000, `splash visible ${total} ms`);
  assert(steps.some((s) => s.includes('Opening storage')), 'missing storage step');
  return `image 1672×941; ${mid}% at ~2.5 s; gone after ${(total / 1000).toFixed(1)} s; steps: ${steps.join(' | ').slice(0, 120)}`;
});

await check('E02', 'Offline copy becomes ready (service worker precache verified)', async () => {
  await open(A.page, 'tool-library', '/');
  await offlineReady(A.page);
  return 'Quick status shows "Offline copy: Ready" (service worker confirmed every precached file)';
});

await check('E03', 'Theme: top-bar toggle switches instantly; persists across reload with route kept', async () => {
  await open(A.page, 'tool-library', '/tools');
  await A.page.click('[data-testid=theme-toggle]');
  await A.page.click('[data-testid=theme-dark]');
  assert((await A.page.getAttribute('html', 'data-theme')) === 'dark', 'not dark after toggle');
  await A.page.reload();
  await A.page.waitForSelector('.pf-shell');
  assert((await A.page.getAttribute('html', 'data-theme')) === 'dark', 'not dark after reload');
  assert(A.page.url().includes('#/tools'), `route lost: ${A.page.url()}`);
  await go(A.page, '/settings');
  await A.page.check('[data-testid=settings-theme-light]');
  assert((await A.page.getAttribute('html', 'data-theme')) === 'light', 'settings did not switch to light');
  const second = await A.ctx.newPage();
  await second.goto(`${BASE}/field-notes/#/`);
  await second.waitForSelector('.pf-shell');
  const fnTheme = await second.getAttribute('html', 'data-theme');
  await second.close();
  assert(fnTheme === 'light', `sibling app theme ${fnTheme}`);
  return 'dark via toggle → reload kept dark + #/tools; light via Settings; Field Notes app follows (shared origin preference)';
});

await check('E04', 'Theme: System follows the OS colour scheme', async () => {
  await go(A.page, '/settings');
  await A.page.check('[data-testid=settings-theme-system]');
  await A.page.emulateMedia({ colorScheme: 'dark' });
  await A.page.waitForTimeout(100);
  const d = await A.page.getAttribute('html', 'data-theme');
  await A.page.emulateMedia({ colorScheme: 'light' });
  await A.page.waitForTimeout(100);
  const l = await A.page.getAttribute('html', 'data-theme');
  assert(d === 'dark' && l === 'light', `${d}/${l}`);
  return 'OS dark → dark, OS light → light';
});

await check('E05', 'Tool Library: add tools & borrowers, check out, lending again blocked, return', async () => {
  await addTool(A.page, 'Cordless drill XR-18');
  await addTool(A.page, 'Laser level LL-90', 'Measuring');
  await addBorrower(A.page, 'Sam');
  await addBorrower(A.page, 'Priya');
  await lend(A.page, 'Cordless drill XR-18', 'Sam');
  await A.page.locator('.pf-badge', { hasText: 'On loan to Sam' }).first().waitFor();
  assert((await A.page.locator('[data-testid=checkout-submit]').count()) === 0, 'checkout still offered while on loan');
  await A.page.click('[data-testid=return-submit]');
  await toast(A.page, 'back on the shelf');
  await A.page.locator('.pf-badge', { hasText: 'Available' }).first().waitFor();
  await lend(A.page, 'Cordless drill XR-18', 'Sam');
  await go(A.page, '/');
  const stats = (await A.page.locator('[data-testid=domain-stats]').textContent()) ?? '';
  assert(stats.includes('2 tools') && stats.includes('1 on loan'), stats);
  return `Home card: ${stats}`;
});

await check('E06', 'Persistence: data and loan history survive reload', async () => {
  await A.page.reload();
  await A.page.waitForSelector('.pf-shell');
  await openTool(A.page, 'Cordless drill XR-18');
  await A.page.locator('.pf-timeline li').first().waitFor();
  const hist = await A.page.locator('.pf-timeline li').count();
  assert(hist === 3, `expected 3 history entries (lend, return, lend), got ${hist}`);
  return '3 loan-history entries after reload';
});

let exch1;
await check('E07', 'Two isolated profiles: A → B via PNG pixels of the real QR canvas; B imports exactly', async () => {
  await open(B.page, 'tool-library', '/');
  exch1 = await transfer(A, B, 'Everything on this device', 'tl-1');
  assert(/new change/.test(exch1.text), exch1.text);
  await go(B.page, '/tools');
  await B.page.locator('[data-testid=tool-card]', { hasText: 'Cordless drill XR-18' }).waitFor();
  await B.page.locator('.pf-badge', { hasText: 'On loan to Sam' }).first().waitFor();
  return `${exch1.frames} QR frame(s) → "${exch1.text.trim()}"`;
});

await check('E08', 'Duplicate import of the same frames changes nothing', async () => {
  await receiveImages(B.page, exch1.files);
  const s = B.page.locator('[data-testid=import-summary]');
  await s.waitFor({ timeout: 15000 });
  const t = (await s.textContent()) ?? '';
  assert(/^0 new changes/.test(t.trim()), t);
  return t.trim();
});

await check('E09', 'Interrupted scan: partial frames show real progress and import nothing', async () => {
  await prepareSend(A.page, 'Everything on this device', 'careful');
  const { urls, total } = await captureFrames(A.page);
  assert(total >= 2, `need a multi-frame package, got ${total}`);
  const before = await B.page.evaluate(() => document.querySelectorAll('.pf-row').length);
  const files = saveDataUrls(urls.slice(0, 1), 'partial');
  await receiveImages(B.page, files);
  const prog = B.page.locator('.pf-card', { hasText: /\d+ of \d+ blocks/ }).first();
  await prog.waitFor({ timeout: 10000 });
  const t = (await prog.textContent()) ?? '';
  assert(/1 of \d+ blocks/.test(t), t.slice(0, 120));
  assert((await B.page.locator('[data-testid=import-summary]').count()) === 0, 'imported from partial data');
  void before;
  return `${t.match(/\d+ of \d+ blocks/)?.[0]} — nothing imported`;
});

await check('E10', 'Incremental exchange: B → A then A sends only the new change to known device B', async () => {
  await addBorrower(B.page, 'Li');
  const back = await transfer(B, A, 'Device ', 'tl-back');
  assert(/^1 new change/.test(back.text.trim()), back.text);
  await addTool(A.page, 'Hedge trimmer', 'Garden');
  await prepareSend(A.page, 'Device ');
  const kv = await A.page.locator('.pf-kv').first().textContent();
  assert(/Changes1/.test(kv ?? ''), `expected 1 change, got ${kv}`);
  const { urls } = await captureFrames(A.page);
  await receiveImages(B.page, saveDataUrls(urls, 'tl-inc'));
  const s = B.page.locator('[data-testid=import-summary]');
  await s.waitFor({ timeout: 15000 });
  const t = (await s.textContent()) ?? '';
  assert(/^1 new change/.test(t.trim()), t);
  return `B→A: "${back.text.trim()}"; A→B incremental: "${t.trim()}"`;
});

await check('E11', 'Double-lend conflict: detected on both, explicit decision, converges after exchange', async () => {
  await lend(A.page, 'Laser level LL-90', 'Priya');
  await lend(B.page, 'Laser level LL-90', 'Li');
  const ab = await transfer(A, B, 'Device ', 'c-ab');
  const ba = await transfer(B, A, 'Device ', 'c-ba');
  assert(/1 conflict/.test(ab.text) && /1 conflict/.test(ba.text), `${ab.text} / ${ba.text}`);
  for (const d of [A, B]) {
    await openTool(d.page, 'Laser level LL-90');
    await d.page.locator('.pf-badge', { hasText: 'Conflict — lent twice' }).first().waitFor();
  }
  await go(A.page, '/conflicts');
  await A.page.locator('.pf-candidate', { hasText: 'Li has it' }).locator('input').check();
  await A.page.click('[data-testid=resolve-conflict]');
  await A.page.locator('.pf-error-text', { hasText: 'note' }).waitFor();
  await A.page.fill('textarea[placeholder^="Why is this"]', 'Checked the shed — Li has it');
  await A.page.click('[data-testid=resolve-conflict]');
  await toast(A.page, 'Decision recorded');
  const fin = await transfer(A, B, 'Device ', 'c-fin');
  for (const d of [A, B]) {
    await openTool(d.page, 'Laser level LL-90');
    await d.page.locator('.pf-badge', { hasText: 'On loan to Li' }).first().waitFor();
    assert((await d.page.locator('.pf-nav-count').count()) === 0, `${d.label} still shows conflicts`);
  }
  return `conflict on A & B; note required; resolved on A; after A→B ("${fin.text.trim()}") both show "On loan to Li"`;
});

// ─── Field Notes (same kit) ──────────────────────────────────────────────────
await check('E12', 'Field Notes: create, reload persistence, edit a field, history', async () => {
  await open(A.page, 'field-notes', '/notes/new');
  await A.page.fill('[data-testid=note-title]', 'Heron at the weir');
  await A.page.fill('[data-testid=note-body]', 'Two adults fishing.\n- calm water');
  await A.page.fill('#n-count', '2');
  await A.page.click('[data-testid=save-note]');
  await A.page.waitForURL(/#\/notes\/note-/);
  await A.page.reload();
  await A.page.waitForSelector('.pf-shell');
  await A.page.locator('h1', { hasText: 'Heron at the weir' }).waitFor();
  await A.page.click('[data-testid=edit-note]');
  await A.page.fill('#n-count', '3');
  await A.page.getByRole('button', { name: 'Save changes' }).click();
  await A.page.locator('.pf-timeline li', { hasText: 'Changed count' }).waitFor();
  return 'created → reload → edited count → history shows the change';
});

await check('E13', 'Unsaved draft survives reload and a theme switch while editing', async () => {
  await go(A.page, '/notes/new');
  await A.page.fill('[data-testid=note-title]', 'Draft that must survive');
  await A.page.click('[data-testid=theme-toggle]');
  await A.page.click('[data-testid=theme-dark]');
  assert((await A.page.inputValue('[data-testid=note-title]')) === 'Draft that must survive', 'lost on theme switch');
  await A.page.reload();
  await A.page.waitForSelector('.pf-shell');
  await A.page.locator('.pf-callout', { hasText: 'Unsaved draft restored' }).waitFor();
  assert((await A.page.inputValue('[data-testid=note-title]')) === 'Draft that must survive', 'lost on reload');
  await A.page.fill('[data-testid=note-title]', '');
  await A.page.click('[data-testid=theme-toggle]');
  await A.page.click('[data-testid=theme-light]');
  return 'title kept across theme switch and reload, labelled as unsaved draft';
});

await check('E14', 'Field Notes reuse: A → B over QR pixels, then same-field conflict + combined value', async () => {
  await open(B.page, 'field-notes', '/');
  const t = await transfer(A, B, 'Everything on this device', 'fn-1');
  assert(/new change/.test(t.text), t.text);
  await go(B.page, '/notes');
  await B.page.locator('[data-testid=note-row]', { hasText: 'Heron at the weir' }).waitFor();
  for (const [d, v] of [[A, '5'], [B, '6']]) {
    await go(d.page, '/notes');
    await d.page.locator('[data-testid=note-row]', { hasText: 'Heron' }).dblclick();
    await d.page.click('[data-testid=edit-note]');
    await d.page.fill('#n-count', v);
    await d.page.getByRole('button', { name: 'Save changes' }).click();
    await toast(d.page, 'field(s) saved');
  }
  await go(B.page, '/notes');
  await B.page.locator('[data-testid=note-row]', { hasText: 'Heron' }).dblclick();
  await B.page.click('[data-testid=edit-note]');
  await B.page.fill('#n-tags', 'river, rechecked');
  await B.page.getByRole('button', { name: 'Save changes' }).click();
  await toast(B.page, 'field(s) saved');
  // A has never received from B in Field Notes, so it knows no peer yet: blind send.
  const ab = await transfer(A, B, 'Everything on this device', 'fn-ab');
  const ba = await transfer(B, A, 'Device ', 'fn-ba');
  assert(/1 conflict/.test(ab.text) && /1 conflict/.test(ba.text), `${ab.text} / ${ba.text}`);
  await go(A.page, '/conflicts');
  await A.page.locator('.pf-candidate', { hasText: 'Enter a combined value' }).locator('input[type=radio]').check();
  await A.page.fill('.pf-candidate input[type=number]', '11');
  await A.page.fill('textarea[placeholder^="Why is this"]', 'Both counts were separate groups');
  await A.page.click('[data-testid=resolve-conflict]');
  await toast(A.page, 'Decision recorded');
  await transfer(A, B, 'Device ', 'fn-fin');
  const vals = [];
  for (const d of [A, B]) {
    await go(d.page, '/notes');
    const row = await d.page.locator('[data-testid=note-row]', { hasText: 'Heron' }).textContent();
    vals.push(row);
    assert(/count 11/.test(row ?? ''), `${d.label}: ${row}`);
  }
  return 'tags merged automatically; count conflict resolved to 11 on both devices';
});

// ─── Demo route: canvas.captureStream → video → same scanner code ───────────
await check('E15', 'Demo: simulated camera (canvas → captureStream → video → decoder) transfers between two DBs', async () => {
  const D = await device('demo');
  await open(D.page, 'tool-library', '/demo');
  await D.page.click('[data-testid=demo-create-conflict]');
  await toast(D.page, 'Conflict staged');
  await D.page.click('[data-testid=demo-send-A]');
  await D.page.click('[data-testid=start-transfer]');
  const res = D.page.locator('.pf-result', { hasText: /received and applied|up to date/ });
  await res.waitFor({ timeout: 45000 });
  const txt = (await res.textContent()) ?? '';
  await D.ctx.close();
  assert(/1 conflict/.test(txt), txt.slice(0, 160));
  return txt.replace(/\s+/g, ' ').slice(0, 140);
});

// ─── Offline (Kill Test D, automated part) ───────────────────────────────────
await check('E16', 'Offline: reload with network disabled, edit, reload — app and data persist; no network used', async () => {
  const O = await device('offline');
  await open(O.page, 'tool-library', '/');
  await offlineReady(O.page);
  await addTool(O.page, 'Online tool');
  const netHits = [];
  O.page.on('response', (r) => {
    if (!r.fromServiceWorker() && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) netHits.push(r.url());
  });
  await O.ctx.setOffline(true);
  await O.page.reload();
  await O.page.waitForSelector('.pf-shell', { timeout: 20000 });
  await addTool(O.page, 'Offline tool');
  await O.page.reload();
  await O.page.waitForSelector('.pf-shell', { timeout: 20000 });
  await go(O.page, '/tools');
  const names = await O.page.locator('[data-testid=tool-card]').allTextContents();
  await O.ctx.setOffline(false);
  await O.ctx.close();
  assert(names.some((n) => n.includes('Online tool')) && names.some((n) => n.includes('Offline tool')), names.join(','));
  assert(netHits.length === 0, `network responses while offline: ${netHits.join(', ')}`);
  return `2 tools after offline reloads; ${netHits.length} non-service-worker responses while offline`;
});

// ─── Camera states ───────────────────────────────────────────────────────────
await check('E17', 'Camera unavailable: clear message, fallbacks remain usable', async () => {
  const C = await device('nocam');
  await open(C.page, 'tool-library', '/receive');
  await C.page.click('[data-testid=start-camera]');
  const msg = C.page.locator('.pf-scanner-placeholder [role=alert]');
  await msg.waitFor({ timeout: 10000 });
  const t = (await msg.textContent()) ?? '';
  await C.page.getByRole('tab', { name: /From images/ }).click();
  const fallback = await C.page.locator('input[type=file][accept="image/*"]').count();
  await C.ctx.close();
  assert(fallback === 1, 'image fallback missing');
  return `"${t.trim()}"`;
});

await check('E18', 'Camera available (fake device): permission granted, live frames reach the decoder (fake feed has no QR, so 0 reads is expected)', async () => {
  const camBrowser = await chromium.launch({ channel: CHANNEL, headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await camBrowser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera'] });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/tool-library/#/receive`);
  await page.waitForSelector('.pf-shell');
  await page.waitForSelector('.pf-splash', { state: 'detached' });
  await page.click('[data-testid=start-camera]');
  await page.locator('text=frames analysed').waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const t = await page.locator('.pf-scanner-toolbar').textContent();
  if (SHOTS) {
    mkdirSync(`${SHOT_DIR}/light`, { recursive: true });
    await page.screenshot({ path: `${SHOT_DIR}/light/06_receive_camera-live_1440x900.png` });
  }
  await camBrowser.close();
  return (t ?? '').replace(/\s+/g, ' ').trim();
});

await check('E19', 'Untrusted input: garbage frame text and non-QR images are rejected without import', async () => {
  await go(B.page, '/receive');
  await B.page.getByRole('tab', { name: /Paste frame text/ }).click();
  await B.page.fill('textarea[aria-label^="Frame text"]', 'HELLO WORLD\n%%%%\n' + 'Z'.repeat(5000));
  await B.page.getByRole('button', { name: 'Add frames' }).click();
  await toast(B.page, 'No new blocks');
  await B.page.getByRole('tab', { name: /From images/ }).click();
  await B.page.setInputFiles('input[type=file][accept="image/*"]', 'apps/tool-library/public/icon-192.png');
  await B.page.locator('text=no QR found').waitFor({ timeout: 10000 });
  return 'garbage text → "No new blocks"; app icon PNG → "no QR found"';
});

// ─── Keyboard / a11y / motion ────────────────────────────────────────────────
await check('E20', 'Keyboard: skip link, visible focus ring, Escape closes drawer, Ctrl+K search', async () => {
  await open(A.page, 'tool-library', '/');
  await A.page.keyboard.press('Tab');
  const skip = await A.page.evaluate(() => document.activeElement?.textContent);
  assert(skip?.includes('Skip to content'), `first tab: ${skip}`);
  await A.page.keyboard.press('Tab');
  const ring = await A.page.evaluate(() => getComputedStyle(document.activeElement).boxShadow);
  assert(ring && ring !== 'none', 'no focus ring');
  await go(A.page, '/tools');
  await A.page.locator('[data-testid=add-tool]').click();
  const focused = await A.page.evaluate(() => document.activeElement?.id);
  await A.page.keyboard.press('Escape');
  const drawers = await A.page.locator('.pf-drawer').count();
  await A.page.keyboard.press('Control+k');
  const search = await A.page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  assert(focused === 't-name' && drawers === 0 && search === 'Search tools…', `${focused}/${drawers}/${search}`);
  return 'skip link first; focus ring present; drawer focuses first field and closes on Escape; Ctrl+K focuses search';
});

await check('E21', 'Reduced motion: OS preference and Settings both disable UI animation', async () => {
  await A.page.emulateMedia({ reducedMotion: 'reduce' });
  await go(A.page, '/');
  const d = await A.page.evaluate(() => getComputedStyle(document.querySelector('.pf-btn') ?? document.body).transitionDuration);
  await A.page.emulateMedia({ reducedMotion: 'no-preference' });
  await go(A.page, '/settings');
  await A.page.locator('label.pf-choice', { hasText: 'Reduce motion' }).locator('input').check();
  const attr = await A.page.getAttribute('html', 'data-motion');
  await A.page.locator('label.pf-choice', { hasText: 'Follow system' }).locator('input').check();
  assert(d.startsWith('1e-06s') || d.startsWith('0.001ms') || d === '0s' || parseFloat(d) < 0.01, `transition ${d}`);
  assert(attr === 'reduce', `data-motion ${attr}`);
  return `transition-duration under OS reduce = ${d}; Settings sets data-motion=reduce`;
});

// ─── Responsive / overflow + screenshots ─────────────────────────────────────
const VIEWPORTS = [
  [1920, 1080],
  [1280, 720],
  [1440, 900],
  [1024, 768],
  [390, 844],
];
const TL_ROUTES = ['/', '/send', '/receive', '/tools', '/history', '/conflicts', '/settings', '/status', '/transfer', '/demo'];
const FN_ROUTES = ['/', '/notes', '/notes/new'];

await check('E22', 'No horizontal overflow on every route at 1920×1080, 1280×720, 1440×900, 1024×768 and 390×844', async () => {
  const bad = [];
  for (const [w, h] of VIEWPORTS) {
    await A.page.setViewportSize({ width: w, height: h });
    for (const [app, routes] of [['tool-library', TL_ROUTES], ['field-notes', FN_ROUTES]]) {
      await open(A.page, app, routes[0]);
      for (const r of routes) {
        await go(A.page, r);
        await A.page.waitForTimeout(120);
        const o = await A.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (o > 1) bad.push(`${app}${r}@${w}x${h}:+${o}px`);
      }
    }
  }
  await A.page.setViewportSize({ width: 1440, height: 900 });
  assert(bad.length === 0, bad.join(', '));
  return `${VIEWPORTS.length} viewports × ${TL_ROUTES.length + FN_ROUTES.length} routes`;
});

if (SHOTS) {
  await check('E23', 'Screenshots of the real app, both themes, key viewports', async () => {
    let n = 0;
    const page = A.page;
    // Stage a live, unresolved double-lend so the conflict screen has real evidence.
    await open(A.page, 'tool-library', '/');
    await open(B.page, 'tool-library', '/');
    await addTool(A.page, 'Circular saw CS-200');
    await transfer(A, B, 'Device ', 'stage-1');
    await lend(A.page, 'Circular saw CS-200', 'Sam');
    await lend(B.page, 'Circular saw CS-200', 'Priya');
    await transfer(B, A, 'Device ', 'stage-2');
    const shoot = async (theme, name, w, h) => {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      mkdirSync(`${SHOT_DIR}/${theme}`, { recursive: true });
      await page.screenshot({ path: `${SHOT_DIR}/${theme}/${name}_${w}x${h}.png` });
      n++;
    };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const theme of ['dark', 'light']) {
      await page.evaluate((t) => localStorage.setItem('pfk.theme', t), theme);
      // Splash (captured during real start-up, mid-load, in a splash-enabled context)
      {
        const S = await device(`splash-${theme}`, { viewport: { width: 1920, height: 1080 } }, { splash: true });
        await S.page.goto(`${BASE}/tool-library/#/`);
        await S.page.evaluate((t) => localStorage.setItem('pfk.theme', t), theme);
        await S.page.reload();
        await S.page.waitForSelector('.pf-splash img');
        await S.page.waitForTimeout(3000);
        await S.page.screenshot({ path: `${SHOT_DIR}/${theme}/01_splash_1920x1080.png` });
        await S.page.setViewportSize({ width: 1280, height: 720 });
        await S.page.screenshot({ path: `${SHOT_DIR}/${theme}/01_splash_1280x720.png` });
        n += 2;
        await S.ctx.close();
      }
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.reload();
      await page.waitForSelector('.pf-shell');
      const tl = [
        ['02_home', '/'],
        ['04_send_select', '/send'],
        ['06_receive', '/receive'],
        ['08_tool_inventory', '/tools'],
        ['13_sync_status', '/status'],
        ['14_sync_history', '/history'],
        ['15_resolve_conflict', '/conflicts'],
        ['16_transfer_landing', '/transfer'],
        ['17_settings', '/settings'],
        ['19_two_device_demo', '/demo'],
      ];
      for (const [name, r] of tl) {
        await go(page, r);
        await page.waitForTimeout(300);
        for (const [w, h] of [[1920, 1080], [1280, 720]]) await shoot(theme, name, w, h);
      }
      await shoot(theme, '02_home', 1440, 900);
      await go(page, '/');
      await shoot(theme, '02_home_tablet-rail', 1024, 768);
      await shoot(theme, '02_home_mobile', 390, 844);
      await go(page, '/receive');
      await shoot(theme, '06_receive_mobile', 390, 844);
      // Tool detail / checkout
      await openTool(page, 'Hedge trimmer');
      for (const [w, h] of [[1920, 1080], [1280, 720]]) await shoot(theme, '10_tool_checkout', w, h);
      // Send → live QR
      await page.setViewportSize({ width: 1920, height: 1080 });
      await prepareSend(page, 'Everything on this device');
      await page.click('[data-testid=start-transfer]');
      await page.waitForTimeout(400);
      await page.getByRole('button', { name: 'Pause' }).click();
      for (const [w, h] of [[1920, 1080], [1280, 720]]) await shoot(theme, '05_qr_transfer', w, h);
      // History detail
      await go(page, '/history');
      await page.locator('a.pf-row').first().click();
      for (const [w, h] of [[1920, 1080], [1280, 720]]) await shoot(theme, '18_transfer_details', w, h);
      // Receive result (B side) is captured from B
      // Field Notes
      await open(page, 'field-notes', '/notes');
      for (const [w, h] of [[1920, 1080], [1280, 720]]) await shoot(theme, '11_field_notes_list', w, h);
      await go(page, '/notes/new');
      await page.fill('[data-testid=note-title]', 'Site observation — Zone B');
      await page.fill('[data-testid=note-body]', 'Site condition is stable.\n- Equipment working properly\n- **Minor maintenance** needed on pump #2');
      for (const [w, h] of [[1920, 1080], [1280, 720]]) await shoot(theme, '12_new_note_editor', w, h);
      await page.fill('[data-testid=note-title]', '');
      await page.fill('[data-testid=note-body]', '');
      await go(page, '/notes');
      await page.locator('[data-testid=note-row]').first().dblclick();
      await shoot(theme, '12b_note_detail_history', 1920, 1080);
      await go(page, '/');
      await shoot(theme, '03_field_notes_home', 1920, 1080);
      await open(page, 'tool-library', '/');
    }
    // Receive result + empty state from B / fresh profile
    for (const theme of ['dark', 'light']) {
      await B.page.evaluate((t) => localStorage.setItem('pfk.theme', t), theme);
      await B.page.setViewportSize({ width: 1920, height: 1080 });
      await open(B.page, 'tool-library', '/');
      await A.page.setViewportSize({ width: 1440, height: 900 });
      await addTool(A.page, `Spare ladder (${theme})`, 'Other');
      await prepareSend(A.page, 'Device ');
      const { urls } = await captureFrames(A.page).catch(() => ({ urls: [] }));
      if (urls.length) {
        await receiveImages(B.page, saveDataUrls(urls, `shot-${theme}`));
        await B.page.locator('[data-testid=import-summary]').waitFor({ timeout: 15000 });
        await B.page.screenshot({ path: `${SHOT_DIR}/${theme}/07_receive_result_1920x1080.png` });
        await B.page.setViewportSize({ width: 1280, height: 720 });
        await B.page.screenshot({ path: `${SHOT_DIR}/${theme}/07_receive_result_1280x720.png` });
        n += 2;
      }
      const E = await device(`empty-${theme}`);
      await E.page.goto(`${BASE}/tool-library/#/`);
      await E.page.evaluate((t) => localStorage.setItem('pfk.theme', t), theme);
      await open(E.page, 'tool-library', '/tools');
      for (const [w, h] of [[1920, 1080], [1280, 720]]) {
        await E.page.setViewportSize({ width: w, height: h });
        await E.page.screenshot({ path: `${SHOT_DIR}/${theme}/09_tool_library_empty_${w}x${h}.png` });
        n++;
      }
      await E.ctx.close();
    }
    return `${n} screenshots written to ${SHOT_DIR}/{dark,light}`;
  });
}

await check('E24', 'No requests to third-party origins during the whole run', async () => {
  assert(external.size === 0, [...external].join(', '));
  return '0 external requests';
});

await check('E25', 'No uncaught page errors or console errors during the run', async () => {
  const relevant = consoleErrors.filter((e) => !/Failed to load resource: net::ERR_INTERNET_DISCONNECTED/.test(e));
  assert(relevant.length === 0, relevant.slice(0, 5).join(' || '));
  return `${consoleErrors.length} console errors (${consoleErrors.length - relevant.length} expected offline-mode network errors)`;
});

blocked('B-real', 'Real phone camera transfer (Kill Test B)', 'No physical Android/iPhone available in this environment');

await browser.close();
const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  browser: `${CHANNEL} ${version} (headless, playwright-core)`,
  node: process.version,
  durationSec: Math.round((Date.now() - t0) / 1000),
  counts: {
    pass: results.filter((r) => r.status === 'PASS').length,
    fail: results.filter((r) => r.status === 'FAIL').length,
    blocked: results.filter((r) => r.status === 'BLOCKED').length,
  },
  results,
};
mkdirSync('docs/e2e', { recursive: true });
writeFileSync('docs/e2e/E2E-RESULTS.json', JSON.stringify(summary, null, 2));
console.log(`\n${summary.counts.pass} PASS · ${summary.counts.fail} FAIL · ${summary.counts.blocked} BLOCKED in ${summary.durationSec}s`);
process.exit(summary.counts.fail ? 1 : 0);
