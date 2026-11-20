/**
 * Kill Test A at PIXEL level (Opus).
 *
 * Pipeline under test, with no text shortcut between sender and receiver:
 *   bytes → packPayload (deflate-raw, bounded) → chunked fountain → frame text
 *   → REAL QR encode (qr) → rasterise to RGBA pixels → REAL QR decode (qr/decode)
 *   → receiver → SHA-256 integrity → unpackPayload → bytes
 *
 * Uses the committed deterministic fixtures from ferry-core.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createSender, PROFILE_FAST, PROFILE_CAREFUL } from '../sender.js';
import type { SenderProfile } from '../sender.js';
import { createReceiver } from '../receiver.js';
import { encodeToMatrix, rasteriseMatrix, qrVersionOf } from '../qr-encode.js';
import { PureJsDecoder } from '../qr-decode.js';
import { packPayload, unpackPayload, qrSizeVerdict, QR_MAX_BYTES } from '../payload.js';
import { encodeFrame } from '../frame.js';
import { computeSessionId } from '../session.js';
import { base45Encode, base64Encode } from '../encoding.js';
import { fixtureS, fixtureM, fixtureL, fixtureRM } from '@pocket-ferry/ferry-core/fixtures'; // test-only: committed deterministic fixtures

const decoder = new PureJsDecoder();

/** Seeded PRNG so loss patterns are reproducible. */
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

/** Frame text → real QR → pixels → real decode. Returns decoded text or null. */
function throughPixels(text: string, scale = 3): string | null {
  const matrix = encodeToMatrix(text, 'M');
  const img = rasteriseMatrix(matrix, scale, 4);
  const res = decoder.decodeImageSync(img);
  return res.ok ? res.text : null;
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

interface PixelRun {
  complete: boolean;
  bytes: Uint8Array | null;
  framesShown: number;
  framesDecoded: number;
  sourceBlocks: number;
  qrVersion: number;
}

async function runPixelPipeline(
  original: Uint8Array,
  opts: { profile?: SenderProfile; dropRate?: number; seed?: number; duplicate?: boolean; maxFrames?: number } = {},
): Promise<PixelRun> {
  const { profile = PROFILE_FAST, dropRate = 0, seed = 1, duplicate = false } = opts;
  const rnd = mulberry32(seed);
  const packed = await packPayload(original);
  const sender = await createSender(packed.envelope, profile);
  const receiver = createReceiver(profile.encoding);
  const k = sender.getState().sourceBlockCount;
  const maxFrames = opts.maxFrames ?? k * 12 + 20;
  let framesShown = 0;
  let framesDecoded = 0;
  let qrVersion = 0;
  while (framesShown < maxFrames) {
    const text = await sender.nextFrame();
    framesShown++;
    if (rnd() < dropRate) continue; // camera missed this frame
    const matrix = encodeToMatrix(text, 'M');
    qrVersion = Math.max(qrVersion, qrVersionOf(matrix));
    const decoded = decoder.decodeImageSync(rasteriseMatrix(matrix, 3, 4));
    if (!decoded.ok) continue;
    framesDecoded++;
    const deliveries = duplicate ? 2 : 1;
    for (let d = 0; d < deliveries; d++) {
      const { status } = await receiver.addFrame(decoded.text);
      if (status.kind === 'complete') {
        const bytes = await unpackPayload(status.payload);
        return { complete: true, bytes, framesShown, framesDecoded, sourceBlocks: k, qrVersion };
      }
      if (status.kind === 'error') {
        return { complete: false, bytes: null, framesShown, framesDecoded, sourceBlocks: k, qrVersion };
      }
    }
  }
  return { complete: false, bytes: null, framesShown, framesDecoded, sourceBlocks: k, qrVersion };
}

// ─── A5 at pixel level ───────────────────────────────────────────────────────

describe('A5 (pixels): real QR encode → raster → real decode returns exact frame text', () => {
  it('Base45 frame text survives the pixel round-trip', async () => {
    const sid = await computeSessionId(fixtureS);
    const text = encodeFrame({ header: { protocol: 1, kind: 'static', sessionId: sid }, blockData: fixtureS.slice(0, 120) }, 'base45');
    expect(throughPixels(text)).toBe(text);
  });

  it('Base64 frame text survives the pixel round-trip', async () => {
    const sid = await computeSessionId(fixtureS);
    const text = encodeFrame({ header: { protocol: 1, kind: 'data', sessionId: sid }, blockData: fixtureS.slice(0, 120) }, 'base64');
    expect(throughPixels(text)).toBe(text);
  });

  it('property: arbitrary bytes → Base45/Base64 text → pixels → identical text', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 1, maxLength: 220 }), fc.boolean(), (bytes, use45) => {
        const text = use45 ? base45Encode(bytes) : base64Encode(bytes);
        expect(throughPixels(text)).toBe(text);
      }),
      { numRuns: 25 },
    );
  });

  it('a blank (white) image decodes to nothing rather than inventing text', async () => {
    const data = new Uint8ClampedArray(120 * 120 * 4).fill(255);
    const res = await decoder.decodeImage({ width: 120, height: 120, data });
    expect(res.ok).toBe(false);
  });
});

// ─── A1 / A2 at pixel level ──────────────────────────────────────────────────

describe('A1/A2 (pixels): full pipeline is byte-exact under loss, duplication and reordering', () => {
  it('fixture S completes byte-exact (single static frame)', async () => {
    const run = await runPixelPipeline(fixtureS);
    expect(run.complete).toBe(true);
    expect(equalBytes(run.bytes!, fixtureS)).toBe(true);
  });

  it('fixture M completes byte-exact at 0% loss (Fast)', async () => {
    const run = await runPixelPipeline(fixtureM);
    expect(run.complete).toBe(true);
    expect(equalBytes(run.bytes!, fixtureM)).toBe(true);
    expect(run.framesDecoded).toBe(run.sourceBlocks);
  });

  it('fixture M completes byte-exact at 20% and 40% loss (Fast)', async () => {
    for (const dropRate of [0.2, 0.4]) {
      const run = await runPixelPipeline(fixtureM, { dropRate, seed: 7 });
      expect(run.complete).toBe(true);
      expect(equalBytes(run.bytes!, fixtureM)).toBe(true);
    }
  });

  it('fixture M completes byte-exact at 60% loss with duplicates (Careful)', async () => {
    const run = await runPixelPipeline(fixtureM, { profile: PROFILE_CAREFUL, dropRate: 0.6, seed: 11, duplicate: true });
    expect(run.complete).toBe(true);
    expect(equalBytes(run.bytes!, fixtureM)).toBe(true);
  });

  it('incompressible fixture R-M completes byte-exact (stored, not deflated)', async () => {
    const packed = await packPayload(fixtureRM);
    expect(packed.method).toBe('stored');
    const run = await runPixelPipeline(fixtureRM, { dropRate: 0.2, seed: 3 });
    expect(run.complete).toBe(true);
    expect(equalBytes(run.bytes!, fixtureRM)).toBe(true);
  });

  it('fixture L completes byte-exact at 0% loss', async () => {
    const run = await runPixelPipeline(fixtureL);
    expect(run.complete).toBe(true);
    expect(equalBytes(run.bytes!, fixtureL)).toBe(true);
  }, 60_000);

  it('reordered pixel-decoded frames still reconstruct exactly', async () => {
    const packed = await packPayload(fixtureM);
    const sender = await createSender(packed.envelope, PROFILE_FAST);
    const k = sender.getState().sourceBlockCount;
    const texts: string[] = [];
    for (let i = 0; i < k; i++) {
      const t = throughPixels(await sender.nextFrame());
      expect(t).not.toBeNull();
      texts.push(t!);
    }
    texts.reverse();
    const receiver = createReceiver('base45');
    let last = receiver.getStatus();
    for (const t of texts) last = (await receiver.addFrame(t)).status;
    expect(last.kind).toBe('complete');
    if (last.kind === 'complete') expect(equalBytes(await unpackPayload(last.payload), fixtureM)).toBe(true);
  });
});

// ─── A3 ──────────────────────────────────────────────────────────────────────

describe('A3 (pixels): no false recovery', () => {
  it('k-1 distinct blocks (each duplicated many times) never completes', async () => {
    const packed = await packPayload(fixtureM);
    const sender = await createSender(packed.envelope, PROFILE_FAST);
    const k = sender.getState().sourceBlockCount;
    expect(k).toBeGreaterThan(1);
    const receiver = createReceiver('base45');
    const texts: string[] = [];
    for (let i = 0; i < k; i++) texts.push(throughPixels(await sender.nextFrame())!);
    const withheld = texts.slice(0, k - 1);
    for (let round = 0; round < 5; round++) {
      for (const t of withheld) {
        const { status } = await receiver.addFrame(t);
        expect(status.kind).not.toBe('complete');
      }
    }
    const st = receiver.getStatus();
    expect(st.kind).toBe('receiving');
    if (st.kind === 'receiving') {
      // Truthful progress: duplicates are not counted as unique blocks.
      expect(st.blocksUnique).toBe(k - 1);
      expect(st.blocksNeeded).toBe(k);
    }
  });

  it('a forged block with the right session id is caught by SHA-256 and never imported', async () => {
    const packed = await packPayload(fixtureM);
    const sender = await createSender(packed.envelope, PROFILE_FAST);
    const k = sender.getState().sourceBlockCount;
    const sessionId = await computeSessionId(packed.envelope);
    const receiver = createReceiver('base45');
    // Forged copy of block 0 delivered first (same header, flipped data byte).
    const forgedBlock = new Uint8Array(8 + 50);
    const v = new DataView(forgedBlock.buffer);
    v.setUint32(0, 0, false);
    v.setUint32(4, k, false);
    forgedBlock.fill(0x41, 8);
    await receiver.addFrame(encodeFrame({ header: { protocol: 1, kind: 'data', sessionId }, blockData: forgedBlock }, 'base45'));
    let final = receiver.getStatus();
    for (let i = 0; i < k; i++) final = (await receiver.addFrame(throughPixels(await sender.nextFrame())!)).status;
    expect(final.kind).toBe('error');
    if (final.kind === 'error') expect(final.reason).toMatch(/integrity/i);
  });
});

// ─── A4 ──────────────────────────────────────────────────────────────────────

describe('A4 (pixels): hostile frames interleaved with a valid session', () => {
  it('garbage, truncation, wrong protocol, foreign sessions and oversized declarations do not stall or corrupt', async () => {
    const packed = await packPayload(fixtureM);
    const sender = await createSender(packed.envelope, PROFILE_FAST);
    const k = sender.getState().sourceBlockCount;
    const receiver = createReceiver('base45');

    const foreignPacked = await packPayload(fixtureRM);
    const foreign = await createSender(foreignPacked.envelope, PROFILE_FAST);
    const foreignSid = await computeSessionId(foreignPacked.envelope);

    const oversized = new Uint8Array(8 + 10);
    new DataView(oversized.buffer).setUint32(4, 0xffffffff, false);
    const oversizedText = encodeFrame({ header: { protocol: 1, kind: 'data', sessionId: foreignSid }, blockData: oversized }, 'base45');

    let final = receiver.getStatus();
    for (let i = 0; i < k; i++) {
      const good = throughPixels(await sender.nextFrame())!;
      const hostile = [
        'HELLO WORLD',
        good.slice(0, Math.floor(good.length / 2)),
        'Z'.repeat(5000),
        oversizedText,
        await foreign.nextFrame(), // valid frame from a different session
        // wrong protocol byte: re-encode a valid frame with byte 0 changed
        base45Encode(Uint8Array.from([0x07, 0x01, ...new Uint8Array(8), 1, 2, 3])),
      ];
      for (const h of hostile) {
        const r = await receiver.addFrame(h);
        expect(r.status.kind).not.toBe('error');
      }
      final = (await receiver.addFrame(good)).status;
    }
    expect(final.kind).toBe('complete');
    if (final.kind === 'complete') expect(equalBytes(await unpackPayload(final.payload), fixtureM)).toBe(true);
    expect(receiver.getStats().framesRejected).toBeGreaterThan(0);
  });
});

// ─── Envelope limits ─────────────────────────────────────────────────────────

describe('Payload envelope: compression is exact and bounded against hostile input', () => {
  it('round-trips compressible and incompressible fixtures exactly', async () => {
    for (const f of [fixtureS, fixtureM, fixtureL, fixtureRM]) {
      const p = await packPayload(f);
      expect(equalBytes(await unpackPayload(p.envelope), f)).toBe(true);
    }
  });

  it('compresses realistic event JSON (fixture L) below its raw size', async () => {
    const p = await packPayload(fixtureL);
    expect(p.method).toBe('deflate-raw');
    expect(p.envelopeBytes).toBeLessThan(fixtureL.length);
  });

  it('rejects a decompression bomb that exceeds the inflate cap', async () => {
    const zeros = new Uint8Array(2 * 1024 * 1024);
    const p = await packPayload(zeros);
    await expect(unpackPayload(p.envelope, 64 * 1024)).rejects.toThrow(/limit/);
  });

  it('rejects a lying declared length and bad magic', async () => {
    const p = await packPayload(fixtureM);
    const lie = p.envelope.slice();
    new DataView(lie.buffer).setUint32(4, 10, false);
    await expect(unpackPayload(lie)).rejects.toThrow();
    const bad = p.envelope.slice();
    bad[0] = 0;
    await expect(unpackPayload(bad)).rejects.toThrow(/magic/);
  });

  it('classifies QR size limits (warn > 64 KB, refuse > 256 KB)', () => {
    expect(qrSizeVerdict(1000)).toBe('ok');
    expect(qrSizeVerdict(70 * 1024)).toBe('warn');
    expect(qrSizeVerdict(QR_MAX_BYTES + 1)).toBe('refuse');
  });
});
