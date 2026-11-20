/**
 * Kill Test A measurement run (Opus). Real QR encode → RGBA raster → real
 * QR decode for every frame. Writes docs/kill-test/A-pixel-measurements.json.
 *
 * Run: npx vite-node scripts/measure-transport.ts
 *
 * Simulated loss only: this measures the software pipeline, not a camera.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import {
  createSender,
  createReceiver,
  PROFILE_FAST,
  PROFILE_CAREFUL,
  packPayload,
  unpackPayload,
  encodeToMatrix,
  rasteriseMatrix,
  qrVersionOf,
  PureJsDecoder,
  sha256,
} from '../packages/ferry-transport-qr/src/index.js';
import type { SenderProfile } from '../packages/ferry-transport-qr/src/index.js';
import { fixtureS, fixtureM, fixtureL, fixtureXL, fixtureRM, fixtureRL } from '../packages/ferry-core/src/__fixtures__/fixtures.js';

const decoder = new PureJsDecoder();
const SEEDS = [1, 2, 3, 4, 5];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

async function framesNeeded(env: Uint8Array, original: Uint8Array, profile: SenderProfile, drop: number, seed: number) {
  const rnd = mulberry32(seed);
  const sender = await createSender(env, profile);
  const receiver = createReceiver(profile.encoding);
  const cap = sender.getState().sourceBlockCount * 20 + 50;
  let encMs = 0;
  let decMs = 0;
  let decodes = 0;
  for (let shown = 1; shown <= cap; shown++) {
    const text = await sender.nextFrame();
    if (rnd() < drop) continue;
    const t0 = performance.now();
    const img = rasteriseMatrix(encodeToMatrix(text, 'M'), 3, 4);
    const t1 = performance.now();
    const res = decoder.decodeImageSync(img);
    const t2 = performance.now();
    encMs += t1 - t0;
    decMs += t2 - t1;
    decodes++;
    if (!res.ok) throw new Error('pixel decode failed: ' + res.reason);
    const { status } = await receiver.addFrame(res.text);
    if (status.kind === 'error') throw new Error(status.reason);
    if (status.kind === 'complete') {
      const out = await unpackPayload(status.payload);
      const exact = hex(await sha256(out)) === hex(await sha256(original));
      if (!exact) throw new Error('STOP: byte mismatch');
      return { shown, exact, encMsPerFrame: encMs / decodes, decMsPerFrame: decMs / decodes };
    }
  }
  return { shown: -1, exact: false, encMsPerFrame: encMs / decodes, decMsPerFrame: decMs / decodes };
}

const fixtures = { S: fixtureS, M: fixtureM, L: fixtureL, XL: fixtureXL, 'R-M': fixtureRM, 'R-L': fixtureRL };
const rows: unknown[] = [];

for (const [name, bytes] of Object.entries(fixtures)) {
  for (const profile of [PROFILE_FAST, PROFILE_CAREFUL]) {
    if (name === 'XL' && profile.name === 'careful') continue; // informational only
    const packed = await packPayload(bytes);
    const sender = await createSender(packed.envelope, profile);
    const firstFrame = await sender.nextFrame();
    const version = qrVersionOf(encodeToMatrix(firstFrame, 'M'));
    const result: Record<string, unknown> = {
      fixture: name,
      profile: profile.name,
      rawBytes: bytes.length,
      envelopeBytes: packed.envelopeBytes,
      compression: packed.method,
      blockBytes: profile.blockSize,
      frameChars: firstFrame.length,
      qrVersion: version,
      ecc: 'M',
      sourceBlocks: sender.getState().sourceBlockCount,
      nominalFrameIntervalMs: profile.frameIntervalMs,
    };
    for (const drop of [0, 0.2, 0.4]) {
      const runs = [];
      for (const seed of SEEDS) runs.push(await framesNeeded(packed.envelope, bytes, profile, drop, seed));
      const key = `loss${Math.round(drop * 100)}`;
      result[`${key}_framesShown_median`] = median(runs.map((r) => r.shown));
      result[`${key}_framesShown_max`] = Math.max(...runs.map((r) => r.shown));
      result[`${key}_allExact`] = runs.every((r) => r.exact);
      if (drop === 0) {
        result.encodeRasterMsPerFrame = +median(runs.map((r) => r.encMsPerFrame)).toFixed(2);
        result.decodeMsPerFrame = +median(runs.map((r) => r.decMsPerFrame)).toFixed(2);
      }
    }
    rows.push(result);
    console.log(JSON.stringify(result));
  }
}

mkdirSync('docs/kill-test', { recursive: true });
writeFileSync(
  'docs/kill-test/A-pixel-measurements.json',
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      command: 'npx vite-node scripts/measure-transport.ts',
      environment: { node: process.version, platform: process.platform, arch: process.arch },
      note: 'Simulated frame loss with seeded PRNG (5 seeds). Real QR encode (qr) → RGBA raster (3 px/module, 4-module quiet zone) → real QR decode (qr/decode.js) on every delivered frame. Not a camera measurement.',
      rows,
    },
    null,
    2,
  ),
);
console.log('wrote docs/kill-test/A-pixel-measurements.json');
