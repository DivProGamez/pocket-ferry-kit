/**
 * Independent proof run (verification only — no app or test code is changed).
 *
 *   node docs/verification/scripts/serve? (use: node scripts/serve-site.mjs 4173)
 *   node docs/verification/scripts/proof-two-profiles.mjs
 *
 * - Two ISOLATED browser profiles: two separate Edge processes launched with
 *   launchPersistentContext on two different user-data directories.
 * - QR frames leave profile A only as ON-SCREEN element screenshots of the QR
 *   canvas (compositor output), saved as PNG files.
 * - Every PNG is decoded independently in Node (decode-qr-png.mjs: Pillow +
 *   qr/decode.js + own Base45 reader), the session is reassembled and its
 *   SHA-256 checked, and the bundle is inflated — no application code involved.
 * - Profile B receives the same PNGs only through its UI "From images" importer.
 * - Convergence: both profiles' IndexedDB event logs are read (read-only) and
 *   hashed canonically.
 * - Offline: both profiles are closed, relaunched with the network disabled
 *   BEFORE the first request, and checked for data.
 * - Every context records a .webm video and a Playwright trace.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { decodePng, reassemble } from './decode-qr-png.mjs';

const BASE = process.env.PFK_BASE ?? 'http://localhost:4173';
const OUT = 'docs/verification/04-proof';
const PROFILES = resolve('e2e-output/proof-profiles'); // browser profiles (git-ignored scratch)
rmSync(OUT, { recursive: true, force: true });
rmSync(PROFILES, { recursive: true, force: true });
for (const d of ['qr-frames', 'decoded', 'screens', 'traces', 'videos', 'state']) mkdirSync(join(OUT, d), { recursive: true });

const log = [];
const say = (s) => {
  const line = `[${new Date().toISOString()}] ${s}`;
  console.log(line);
  log.push(line);
};
const results = [];
const verdict = (id, name, status, evidence) => {
  results.push({ id, name, status, evidence });
  say(`${status} ${id} ${name} — ${evidence}`);
};
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

// ─── Profiles ────────────────────────────────────────────────────────────────
async function launch(label, phase, { offline = false } = {}) {
  const ctx = await chromium.launchPersistentContext(join(PROFILES, label), {
    channel: process.env.PFK_BROWSER_CHANNEL ?? 'msedge',
    headless: true,
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: join(OUT, 'videos', `${label}-${phase}`), size: { width: 1440, height: 900 } },
  });
  if (offline) await ctx.setOffline(true);
  await ctx.tracing.start({ screenshots: true, snapshots: true, title: `profile ${label} ${phase}` });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  const net = { swServed: 0, network: [] };
  page.on('response', (r) => {
    const u = r.url();
    if (u.startsWith('data:') || u.startsWith('blob:')) return;
    if (r.fromServiceWorker()) net.swServed++;
    else net.network.push(u);
  });
  return { label, phase, ctx, page, net };
}
async function close(p) {
  await p.ctx.tracing.stop({ path: join(OUT, 'traces', `${p.label}-${p.phase}.zip`) });
  await p.ctx.close();
}

async function openApp(p, app, hash = '/') {
  await p.page.goto(`${BASE}/${app}/#${hash}`);
  await p.page.waitForSelector('.pf-shell', { timeout: 30000 });
  await p.page.waitForSelector('.pf-splash', { state: 'detached', timeout: 30000 });
}
async function go(p, hash) {
  if (await p.page.evaluate((h) => location.hash === `#${h}`, hash)) {
    await p.page.evaluate(() => (location.hash = '/'));
    await p.page.waitForTimeout(80);
  }
  await p.page.evaluate((h) => (location.hash = h), hash);
  await p.page.waitForTimeout(200);
}
const shot = (p, name) => p.page.screenshot({ path: join(OUT, 'screens', `${name}.png`) });
const toast = (p, text) => p.page.locator('.pf-toast', { hasText: text }).first().waitFor({ timeout: 15000 });

// Tool Library actions (through the UI only)
async function addTool(p, name) {
  await go(p, '/tools');
  await p.page.locator('[data-testid=add-tool], [data-testid=add-first-tool]').first().click();
  await p.page.fill('#t-name', name);
  await p.page.click('[data-testid=save-tool]');
  await p.page.waitForURL(/#\/tools\/tool-/);
}
async function addBorrower(p, name) {
  await go(p, '/tools');
  await p.page.getByRole('button', { name: 'Add borrower' }).first().click();
  await p.page.fill('#b-name', name);
  await p.page.click('[data-testid=save-borrower]');
  await toast(p, `${name} added`);
}
async function openTool(p, name) {
  await go(p, '/tools');
  await p.page.locator('[data-testid=tool-card]', { hasText: name }).first().click();
  await p.page.waitForURL(/#\/tools\/tool-/);
}
async function lend(p, tool, borrower) {
  await openTool(p, tool);
  await p.page.selectOption('[data-testid=checkout-borrower]', { label: borrower });
  await p.page.click('[data-testid=checkout-submit]');
  await toast(p, 'checked out');
}

// ─── QR transfer via on-screen screenshots + independent decode ─────────────
let transferNo = 0;
async function transfer(from, to, baseline, tag) {
  transferNo++;
  const dir = join(OUT, 'qr-frames', `${String(transferNo).padStart(2, '0')}-${tag}`);
  mkdirSync(dir, { recursive: true });
  await go(from, '/send');
  const label = baseline === 'peer' ? /Device [0-9a-f]{6}/ : 'Everything on this device';
  await from.page.locator('label.pf-choice', { hasText: label }).first().locator('input').check();
  await from.page.click('[data-testid=prepare-transfer]');
  await from.page.click('[data-testid=show-qr]');
  await from.page.click('[data-testid=start-transfer]');
  const canvas = from.page.locator('[data-testid=qr-canvas]');
  const ariaTotal = Number((await canvas.getAttribute('aria-label')).match(/of (\d+)/)[1]);
  let captured = [];
  let frames = [];
  let rec = { complete: false };
  for (let round = 0; round < 4 && !rec.complete; round++) {
    const until = Date.now() + Math.max(2500, ariaTotal * 100 * 3);
    while (Date.now() < until) {
      const f = join(dir, `screen-${String(captured.length + 1).padStart(3, '0')}.png`);
      await canvas.screenshot({ path: f });
      captured.push(f);
    }
    frames = captured.map((f) => decodePng(f));
    rec = reassemble(frames);
  }
  const liveSession = (await from.page.locator('.pf-kv', { hasText: 'Session' }).first().textContent()).match(/[0-9a-f]{16}/)?.[0];
  await shot(from, `${String(transferNo).padStart(2, '0')}-${tag}-A-sending`);
  await from.page.getByRole('button', { name: 'Pause' }).click().catch(() => undefined);
  assert(rec.complete, `independent decoder could not reassemble: ${JSON.stringify({ ...rec, bundle: undefined })}`);
  // One PNG per block index → that is all profile B gets.
  const chosen = rec.framesUsed;
  writeFileSync(
    join(OUT, 'decoded', `${String(transferNo).padStart(2, '0')}-${tag}.json`),
    JSON.stringify(
      {
        transfer: transferNo,
        tag,
        from: from.label,
        to: to.label,
        senderShownSession: liveSession,
        screenshotsTaken: captured.length,
        decodedOk: frames.filter((f) => f.ok).length,
        decodeFailures: frames.filter((f) => !f.ok).map((f) => ({ file: f.file, error: f.error })),
        rfc9285ReadableFrames: frames.filter((f) => f.ok && f.rfc9285Readable).length,
        frames: frames.map((f) => ({ ...f, chunk: f.chunk ? `${f.chunk.length} bytes` : undefined })),
        reassembly: { ...rec, bundle: undefined },
        deliveredToReceiver: chosen,
      },
      null,
      2,
    ),
  );
  writeFileSync(join(OUT, 'decoded', `${String(transferNo).padStart(2, '0')}-${tag}.bundle.json`), JSON.stringify(rec.bundle, null, 2));
  // Receiver: UI image importer only.
  await go(to, '/receive');
  await to.page.getByRole('tab', { name: /From images/ }).click();
  await to.page.setInputFiles('input[type=file][accept="image/*"]', chosen);
  const summary = to.page.locator('[data-testid=import-summary]');
  await summary.waitFor({ timeout: 30000 });
  const text = (await summary.textContent()).trim();
  await shot(to, `${String(transferNo).padStart(2, '0')}-${tag}-B-received`);
  await go(to, '/history');
  await to.page.locator('a.pf-row').first().click();
  const kv = await to.page.locator('.pf-kv').first().textContent();
  const receivedSession = kv.match(/Session \(SHA-256 prefix\)([0-9a-f]{16})/)?.[1];
  return {
    transfer: transferNo,
    tag,
    frames: rec.total,
    screenshots: captured.length,
    events: rec.bundle.events.length,
    independentSession: rec.sessionId,
    senderShownSession: liveSession,
    receiverRecordedSession: receivedSession,
    sha256PrefixMatchesSession: rec.integritySha256PrefixMatchesSessionId,
    receiverSummary: text,
  };
}

// ─── Read-only state snapshot from IndexedDB ────────────────────────────────
async function snapshot(p, appId, name) {
  const data = await p.page.evaluate(async (dbName) => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open(dbName);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const get = (store, keys) =>
      new Promise((res, rej) => {
        const r = db.transaction(store).objectStore(store)[keys ? 'getAllKeys' : 'getAll']();
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    const events = await get('events');
    const pending = await get('pending');
    const metaKeys = await get('meta', true);
    const metaVals = await get('meta');
    const meta = Object.fromEntries(metaKeys.map((k, i) => [k, metaVals[i]]));
    db.close();
    return { events, pending, replicaId: meta.replicaId };
  }, `pocket-ferry:${appId}:default`);
  const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
  const sorted = [...data.events].sort((a, b) => `${a.replica}:${String(a.seq).padStart(8, '0')}`.localeCompare(`${b.replica}:${String(b.seq).padStart(8, '0')}`));
  const hash = createHash('sha256').update(canon(sorted)).digest('hex');
  const vv = {};
  for (const e of data.events) vv[e.replica] = Math.max(vv[e.replica] ?? 0, e.seq);
  const snap = { profile: p.label, appId, replicaId: data.replicaId, eventCount: data.events.length, pendingCount: data.pending.length, versionVector: vv, eventLogSha256: hash, events: sorted };
  writeFileSync(join(OUT, 'state', `${name}.json`), JSON.stringify(snap, null, 2));
  return snap;
}
async function visibleTools(p) {
  await go(p, '/tools');
  return (await p.page.locator('[data-testid=tool-card]').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim()).sort();
}
async function visibleNotes(p) {
  await go(p, '/notes');
  return (await p.page.locator('[data-testid=note-row]').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim()).sort();
}

// ═════════════════════════════════════════════════════════════════════════════
const TL = 'pocket-ferry.tool-library';
const FN = 'pocket-ferry.field-notes';
const transfers = [];
let A = await launch('A', 'online');
let B = await launch('B', 'online');
say(`Profiles: A=${join(PROFILES, 'A')} · B=${join(PROFILES, 'B')} (separate Edge processes)`);

try {
  // ── P1 Tool Library: real data on A, transfer to B ─────────────────────────
  await openApp(A, 'tool-library');
  await openApp(B, 'tool-library');
  for (const t of ['Cordless drill XR-18', 'Laser level LL-90']) await addTool(A, t);
  for (const b of ['Sam', 'Priya', 'Li']) await addBorrower(A, b);
  await lend(A, 'Cordless drill XR-18', 'Sam');
  const t1 = await transfer(A, B, 'everything', 'tool-library-A-to-B');
  transfers.push(t1);
  const a1 = await snapshot(A, TL, 'tl-1-A-after-first-transfer');
  const b1 = await snapshot(B, TL, 'tl-1-B-after-first-transfer');
  try {
    assert(a1.replicaId !== b1.replicaId, 'profiles share a replica id');
    // Run-1 correction: the expected count is what the independent decoder found
    // in the QR pixels (this scenario creates 6 events), not a hard-coded number.
    assert(t1.receiverSummary.startsWith(`${t1.events} new change`), `${t1.receiverSummary} vs ${t1.events} decoded events`);
    assert(t1.independentSession === t1.senderShownSession && t1.senderShownSession === t1.receiverRecordedSession, 'session ids differ');
    assert(t1.sha256PrefixMatchesSession, 'sha mismatch');
    assert(a1.eventLogSha256 === b1.eventLogSha256, 'event logs differ');
    verdict('P1', 'Tool Library A→B over on-screen QR screenshots, independently decoded', 'PASS',
      `${t1.frames} frames (${t1.screenshots} screenshots), ${t1.events} events; session ${t1.independentSession} identical in sender UI, independent decode and receiver history; SHA-256 prefix check true; B: "${t1.receiverSummary}"; event-log SHA-256 A=B=${a1.eventLogSha256.slice(0, 16)}…; replica ids A=${a1.replicaId.slice(0, 8)} B=${b1.replicaId.slice(0, 8)}`);
  } catch (e) {
    verdict('P1', 'Tool Library A→B over on-screen QR screenshots, independently decoded', 'FAIL', e.message);
  }

  // ── P2 Concurrent conflict + resolution + convergence ──────────────────────
  try {
    await lend(A, 'Laser level LL-90', 'Priya'); // A, offline from B
    await lend(B, 'Laser level LL-90', 'Li'); // B, at the same time, unaware of A
    const t2 = await transfer(A, B, 'everything', 'conflict-A-to-B');
    const t3 = await transfer(B, A, 'peer', 'conflict-B-to-A');
    transfers.push(t2, t3);
    assert(/1 conflict/.test(t2.receiverSummary) && /1 conflict/.test(t3.receiverSummary), `${t2.receiverSummary} / ${t3.receiverSummary}`);
    for (const p of [A, B]) {
      await openTool(p, 'Laser level LL-90');
      await p.page.locator('.pf-badge', { hasText: 'Conflict — lent twice' }).first().waitFor();
    }
    await go(A, '/conflicts');
    await shot(A, '05-conflict-A-before-decision');
    await go(B, '/conflicts');
    await shot(B, '05-conflict-B-before-decision');
    const aMid = await snapshot(A, TL, 'tl-2-A-conflict-open');
    const bMid = await snapshot(B, TL, 'tl-2-B-conflict-open');
    assert(aMid.eventLogSha256 === bMid.eventLogSha256, 'logs differ while conflict open');
    await go(A, '/conflicts');
    await A.page.locator('.pf-candidate', { hasText: 'Li has it' }).locator('input').check();
    await A.page.fill('textarea[placeholder^="Why is this"]', 'Verified in person: Li has the laser level');
    await A.page.click('[data-testid=resolve-conflict]');
    await toast(A, 'Decision recorded');
    const t4 = await transfer(A, B, 'peer', 'resolution-A-to-B');
    transfers.push(t4);
    const aEnd = await snapshot(A, TL, 'tl-3-A-converged');
    const bEnd = await snapshot(B, TL, 'tl-3-B-converged');
    const toolsA = await visibleTools(A);
    const toolsB = await visibleTools(B);
    await shot(A, '06-tools-A-converged');
    await shot(B, '06-tools-B-converged');
    const conflictsA = await A.page.locator('.pf-nav-count').count();
    const conflictsB = await B.page.locator('.pf-nav-count').count();
    assert(aEnd.eventLogSha256 === bEnd.eventLogSha256, `event logs differ ${aEnd.eventLogSha256} ${bEnd.eventLogSha256}`);
    assert(JSON.stringify(toolsA) === JSON.stringify(toolsB), `UI differs: ${toolsA} | ${toolsB}`);
    assert(toolsA.some((t) => t.includes('Laser level LL-90') && t.includes('On loan to Li')), toolsA.join(' | '));
    assert(conflictsA === 0 && conflictsB === 0, 'conflict still open');
    verdict('P2', 'Concurrent Tool Library double-lend → conflict on both → explicit decision → convergence', 'PASS',
      `both replicas received "1 conflict"; while open, logs already equal (${aMid.eventCount} events); after the decision and one more QR transfer ("${t4.receiverSummary}") both logs = ${aEnd.eventCount} events, SHA-256 ${aEnd.eventLogSha256.slice(0, 16)}… on A and B; visible inventory identical: ${toolsA.join(' | ')}`);
  } catch (e) {
    verdict('P2', 'Concurrent Tool Library double-lend → conflict on both → explicit decision → convergence', 'FAIL', e.message);
  }

  // ── P3 Field Notes: same transfer path, same kit ───────────────────────────
  try {
    await openApp(A, 'field-notes', '/notes/new');
    await openApp(B, 'field-notes', '/');
    await A.page.fill('[data-testid=note-title]', 'Heron at the weir');
    await A.page.fill('[data-testid=note-body]', 'Two adults fishing below the weir.');
    await A.page.fill('#n-count', '2');
    await A.page.click('[data-testid=save-note]');
    await A.page.waitForURL(/#\/notes\/note-/);
    const t5 = await transfer(A, B, 'everything', 'field-notes-A-to-B');
    transfers.push(t5);
    // Concurrent edits to DIFFERENT fields → automatic merge.
    for (const [p, field, value] of [[B, '#n-count', '3'], [A, '#n-tags', 'river, birds']]) {
      await go(p, '/notes');
      await p.page.locator('[data-testid=note-row]', { hasText: 'Heron' }).dblclick();
      await p.page.click('[data-testid=edit-note]');
      await p.page.fill(field, value);
      await p.page.getByRole('button', { name: 'Save changes' }).click();
      await toast(p, 'field(s) saved');
    }
    const t6 = await transfer(B, A, 'peer', 'field-notes-B-to-A');
    const t7 = await transfer(A, B, 'peer', 'field-notes-A-to-B-2');
    transfers.push(t6, t7);
    const fa = await snapshot(A, FN, 'fn-A-converged');
    const fb = await snapshot(B, FN, 'fn-B-converged');
    // Run-1 correction: the sharing badge is device-relative by design (QR is one-way:
    // the last sender cannot know the receiver got it), so it is excluded from the
    // UI comparison and reported separately.
    const badge = /(Changes not yet shared|Only on this device|Shared)$/;
    const rawA = await visibleNotes(A);
    const rawB = await visibleNotes(B);
    const notesA = rawA.map((t) => t.replace(badge, '').trim());
    const notesB = rawB.map((t) => t.replace(badge, '').trim());
    say(`Field Notes sharing badge (device-relative): A="${rawA[0].match(badge)?.[1]}" B="${rawB[0].match(badge)?.[1]}"`);
    await shot(A, '07-notes-A-converged');
    await shot(B, '07-notes-B-converged');
    assert(fa.eventLogSha256 === fb.eventLogSha256, 'field notes logs differ');
    assert(JSON.stringify(notesA) === JSON.stringify(notesB), `${notesA} | ${notesB}`);
    assert(notesA[0].includes('count 3') && notesA[0].includes('Merged'), notesA[0]);
    verdict('P3', 'Field Notes over the same QR path; different-field edits merge; replicas converge', 'PASS',
      `3 QR transfers; both logs ${fa.eventCount} events, SHA-256 ${fa.eventLogSha256.slice(0, 16)}…; row on both: "${notesA[0]}"`);
  } catch (e) {
    verdict('P3', 'Field Notes over the same QR path; different-field edits merge; replicas converge', 'FAIL', e.message);
  }

  // Pre-restart reference states for the offline check
  var ref = {
    A: { tl: await snapshot(A, TL, 'pre-offline-A-tl'), fn: await snapshot(A, FN, 'pre-offline-A-fn') },
    B: { tl: await snapshot(B, TL, 'pre-offline-B-tl'), fn: await snapshot(B, FN, 'pre-offline-B-fn') },
  };
} finally {
  await close(A);
  await close(B);
}

// ── P4 Offline: restart both profiles with the network cut before any request
try {
  const off = [];
  for (const label of ['A', 'B']) {
    const p = await launch(label, 'offline-restart', { offline: true });
    try {
      await openApp(p, 'tool-library', '/tools');
      const tl = await snapshot(p, TL, `offline-${label}-tl`);
      const tools = await visibleTools(p);
      await shot(p, `08-offline-${label}-tool-library`);
      await openApp(p, 'field-notes', '/notes');
      const fn = await snapshot(p, FN, `offline-${label}-fn`);
      const notes = await visibleNotes(p);
      await shot(p, `08-offline-${label}-field-notes`);
      assert(tl.eventLogSha256 === ref[label].tl.eventLogSha256, `${label} tool-library changed`);
      assert(fn.eventLogSha256 === ref[label].fn.eventLogSha256, `${label} field-notes changed`);
      assert(tools.length === 2 && notes.length === 1, `${label}: ${tools.length} tools, ${notes.length} notes`);
      off.push(`${label}: ${p.net.swServed} responses from service worker, ${p.net.network.length} from network${p.net.network.length ? ` (${p.net.network.slice(0, 3).join(', ')})` : ''}; ${tools.length} tools + ${notes.length} note visible; logs identical to before restart`);
      assert(p.net.network.length === 0, `${label} made network responses: ${p.net.network.join(', ')}`);
    } finally {
      await close(p);
    }
  }
  verdict('P4', 'Both profiles restarted with network disabled before first request; data persists', 'PASS', off.join(' · '));
} catch (e) {
  verdict('P4', 'Both profiles restarted with network disabled before first request; data persists', 'FAIL', e.message);
}

verdict('P5', 'Physical camera transfer (lens looking at a screen)', 'BLOCKED',
  'Not performed. A built-in laptop webcam is attached, but presenting a QR to it requires a person or a second device; no phone was available.');

writeFileSync(join(OUT, 'transfers.json'), JSON.stringify(transfers, null, 2));
writeFileSync(join(OUT, 'proof-results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, results }, null, 2));
writeFileSync(join(OUT, 'run-log.txt'), log.join('\n') + '\n');
const fail = results.filter((r) => r.status === 'FAIL').length;
say(`${results.filter((r) => r.status === 'PASS').length} PASS · ${fail} FAIL · ${results.filter((r) => r.status === 'BLOCKED').length} BLOCKED`);
process.exit(fail ? 1 : 0);
