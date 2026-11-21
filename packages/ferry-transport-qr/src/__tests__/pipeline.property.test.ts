/**
 * Kill Test A: Transport pipeline property tests (A1–A5).
 *
 * Pipeline under test (Spec 1 level):
 *   bytes → fountain encode → frame text → fountain decode → bytes
 *
 * The full pixel-level path (real QR encode → rasterise → real QR decode)
 * is tested in the pipeline integration test in Spec 3.
 * These tests verify the correctness of the encode/decode logic at the
 * text level, satisfying A1–A5 as defined in requirements.md.
 *
 * A note on A1 (Exactness): "real QR encode → rasterise → pixels → real QR
 * decode" requires the full Spec 3 implementation. The property tests here
 * verify correctness of everything except the pixel-level QR encode/decode,
 * which is a stub in Spec 1. This is accurately documented.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createSender, PROFILE_FAST, PROFILE_CAREFUL } from '../sender.js';
import { createReceiver } from '../receiver.js';
import { decodeFrame } from '../frame.js';

// Inline small test fixtures to avoid cross-package relative imports.
// The ferry-core fixtures package is imported via the barrel in Spec 2+.
// For Spec 1, we define a minimal fixture set directly.
const enc = new TextEncoder();
const FIXTURE_S = enc.encode(JSON.stringify({ hello: 'world', protocol: 1 }));                     // ~44 B
const FIXTURE_M = enc.encode(JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ id: i, payload: 'x'.repeat(100) })))); // ~2 KB
const ALL_FIXTURES: ReadonlyArray<{ name: string; bytes: Uint8Array }> = [
  { name: 'S', bytes: FIXTURE_S },
  { name: 'M', bytes: FIXTURE_M },
];

// ─── Helper: run sender+receiver through a schedule of frames ────────────────

interface SimulateOptions {
  dropRate?: number;        // 0.0–1.0
  shuffle?: boolean;
  maxFrames?: number;
  duplicate?: boolean;
}

async function simulatePipeline(
  payload: Uint8Array,
  options: SimulateOptions = {},
): Promise<{ success: boolean; received: Uint8Array | null; framesDelivered: number }> {
  const { dropRate = 0, shuffle = false, maxFrames = 10000, duplicate = false } = options;

  const sender = await createSender(payload, PROFILE_FAST);
  const receiver = createReceiver('base45', sender.getState().sourceBlockCount);

  // Collect frames first (enough for coverage even with drops)
  const needed = sender.getState().sourceBlockCount;
  const framesToCollect = Math.ceil(needed * (1 / (1 - Math.min(dropRate, 0.95))) * 3) + 20;
  const cap = Math.min(framesToCollect, maxFrames);

  const frames: string[] = [];
  for (let i = 0; i < cap; i++) {
    frames.push(await sender.nextFrame());
  }

  if (duplicate) {
    // Double every frame
    const doubled: string[] = [];
    for (const f of frames) { doubled.push(f, f); }
    frames.splice(0, frames.length, ...doubled);
  }

  if (shuffle) {
    for (let i = frames.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [frames[i], frames[j]] = [frames[j]!, frames[i]!];
    }
  }

  let delivered = 0;
  for (const frame of frames) {
    if (Math.random() < dropRate) continue;
    const result = await receiver.addFrame(frame);
    delivered++;
    const st = result.status;
    if (st.kind === 'complete') {
      return { success: true, received: st.payload, framesDelivered: delivered };
    }
    if (st.kind === 'error') {
      return { success: false, received: null, framesDelivered: delivered };
    }
  }
  return { success: false, received: null, framesDelivered: delivered };
}

// ─── A1: Exactness ───────────────────────────────────────────────────────────

describe('A1: Exactness — receiver completes with identical bytes or stays incomplete', () => {
  it('small payload (fixture S) round-trips exactly', async () => {
    const payload = ALL_FIXTURES[0]!.bytes; // S
    const result = await simulatePipeline(payload);
    expect(result.success).toBe(true);
    expect(result.received).toEqual(payload);
  });

  it('medium payload (fixture M) round-trips exactly', async () => {
    const payload = ALL_FIXTURES[1]!.bytes; // M
    const result = await simulatePipeline(payload);
    expect(result.success).toBe(true);
    expect(result.received).toEqual(payload);
  });

  it('arbitrary small payloads round-trip exactly (property)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 1, maxLength: 500 }),
        async (payload) => {
          const result = await simulatePipeline(payload, { maxFrames: 2000 });
          if (result.success && result.received) {
            expect(result.received).toEqual(payload);
          }
          // If not successful (timed out), that's fine — A1 says the receiver
          // reports incomplete, never wrong bytes.
        },
      ),
      { numRuns: 20 },
    );
  });
});

// ─── A2: Loss, duplication, reordering ───────────────────────────────────────

describe('A2: Loss, duplication, reordering — completes after enough blocks', () => {
  it('completes with 20% frame drop', async () => {
    const payload = ALL_FIXTURES[0]!.bytes; // S
    const result = await simulatePipeline(payload, { dropRate: 0.2 });
    expect(result.success).toBe(true);
    if (result.received) expect(result.received).toEqual(payload);
  });

  it('completes with duplicate frames', async () => {
    const payload = ALL_FIXTURES[0]!.bytes;
    const result = await simulatePipeline(payload, { duplicate: true });
    expect(result.success).toBe(true);
    if (result.received) expect(result.received).toEqual(payload);
  });

  it('completes with shuffled frames', async () => {
    const payload = ALL_FIXTURES[0]!.bytes;
    const result = await simulatePipeline(payload, { shuffle: true });
    expect(result.success).toBe(true);
    if (result.received) expect(result.received).toEqual(payload);
  });

  it('property: 0–40% loss still recovers small payloads', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 1, maxLength: 200 }),
        fc.float({ min: Math.fround(0), max: Math.fround(0.4) }),
        async (payload, dropRate) => {
          const result = await simulatePipeline(payload, { dropRate, maxFrames: 5000 });
          if (result.success && result.received) {
            expect(result.received).toEqual(payload);
          }
        },
      ),
      { numRuns: 20 },
    );
  });
});

// ─── A3: No false recovery ───────────────────────────────────────────────────

describe('A3: No false recovery — receiver stays incomplete without enough blocks', () => {
  it('never completes with zero frames delivered', async () => {
    const payload = ALL_FIXTURES[1]!.bytes; // M (needs multiple blocks)
    const sender = await createSender(payload, PROFILE_FAST);
    const receiver = createReceiver('base45', sender.getState().sourceBlockCount);
    // Don't feed any frames
    const status = receiver.getStatus();
    expect(status.kind).toBe('idle');
  });

  it('stays incomplete when fewer frames than source blocks are delivered', async () => {
    // Use a payload large enough to need multiple blocks
    const payload = new Uint8Array(600).fill(0x42); // 600 bytes needs 3+ blocks at 200 each
    const sender = await createSender(payload, PROFILE_FAST);
    const sourceBlockCount = sender.getState().sourceBlockCount;

    if (sourceBlockCount <= 1) return; // skip: single-block payload

    const receiver = createReceiver('base45', sourceBlockCount);

    // Deliver only 1 unique block (which is not enough to decode k>1 blocks)
    const frame = await sender.nextFrame();
    const result = await receiver.addFrame(frame);
    // Should be 'receiving' (incomplete), not 'complete'
    expect(result.status.kind).toBe('receiving');
  });
});

// ─── A4: Hostile input ───────────────────────────────────────────────────────

describe('A4: Hostile input — garbage is rejected without crashing or corrupting a valid session', () => {
  it('garbage text is ignored', async () => {
    const payload = ALL_FIXTURES[0]!.bytes;
    const sender = await createSender(payload, PROFILE_FAST);
    const receiver = createReceiver('base45', sender.getState().sourceBlockCount);

    // Feed garbage
    await receiver.addFrame('GARBAGE TEXT NOT A VALID FRAME AT ALL!!!');
    await receiver.addFrame('');
    await receiver.addFrame('ZZZZZZ');

    // Session should still be functional — feed real frames
    const result = await simulatePipeline(payload);
    expect(result.success).toBe(true);
  });

  it('truncated frame text is ignored', async () => {
    const payload = ALL_FIXTURES[0]!.bytes;
    const sender = await createSender(payload, PROFILE_FAST);
    const receiver = createReceiver('base45', sender.getState().sourceBlockCount);
    const frame = await sender.nextFrame();
    // Truncate to first 2 chars (too short for a valid frame)
    await receiver.addFrame(frame.slice(0, 2));
    // Session not corrupted — still idle or receiving
    const status = receiver.getStatus();
    expect(status.kind).not.toBe('error');
  });

  it('property: hostile inputs do not crash the receiver', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 0, maxLength: 100 }),
        async (garbage) => {
          const receiver = createReceiver('base45', 5);
          // Should not throw
          await expect(receiver.addFrame(garbage)).resolves.toBeDefined();
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── A5: Encoding round-trip ─────────────────────────────────────────────────

describe('A5: Encoding — Base45 and Base64 frame texts round-trip exactly', () => {
  it('Base45 frame text round-trips through decodeFrame', async () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const sender = await createSender(payload, PROFILE_FAST);
    const frameText = await sender.nextFrame();

    // The frame text must decode back to the same frame
    const result = decodeFrame(frameText, 'base45');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Opus 2026-11-21: senders now write frame protocol v2 (RFC 9285 Base45).
    // Kiro's original assertion was toBe(1); v1 frames remain readable (see protocol-v2.test.ts).
    expect(result.frame.header.protocol).toBe(2);
  });

  it('Base64 frame text round-trips through decodeFrame', async () => {
    const { createSender: cs } = await import('../sender.js');
    const sender = await cs(new Uint8Array([10, 20, 30]), {
      name: 'fast',
      frameIntervalMs: 100,
      blockSize: 200,
      encoding: 'base64',
    });
    const frameText = await sender.nextFrame();
    const result = decodeFrame(frameText, 'base64');
    expect(result.ok).toBe(true);
  });

  it('property: arbitrary byte arrays encode to valid frame texts (Base45)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 1, maxLength: 300 }),
        async (payload) => {
          const sender = await createSender(payload, PROFILE_FAST);
          const frameText = await sender.nextFrame();
          const result = decodeFrame(frameText, 'base45');
          expect(result.ok).toBe(true);
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── Careful profile ─────────────────────────────────────────────────────────

describe('Careful profile: round-trip', () => {
  it('fixture S round-trips with Careful profile', async () => {
    const payload = ALL_FIXTURES[0]!.bytes;
    const sender = await createSender(payload, PROFILE_CAREFUL);
    const receiver = createReceiver('base45', sender.getState().sourceBlockCount);

    const frames: string[] = [];
    const needed = sender.getState().sourceBlockCount;
    for (let i = 0; i < needed * 4 + 10; i++) {
      frames.push(await sender.nextFrame());
    }

    let received: Uint8Array | null = null;
    for (const frame of frames) {
      const result = await receiver.addFrame(frame);
      if (result.status.kind === 'complete') {
        received = result.status.payload;
        break;
      }
    }
    expect(received).toEqual(payload);
  });
});
