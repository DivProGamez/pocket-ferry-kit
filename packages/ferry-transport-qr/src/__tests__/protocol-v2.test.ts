/**
 * RFC 9285 Base45 conformance + frame protocol versioning (Opus, 2026-11-21).
 *
 * - Official test vectors from RFC 9285 §4.3 (and the §4 overflow example).
 * - An independent reference codec written directly from the RFC text (different
 *   structure: digit arrays + explicit place values), cross-checked against the
 *   production codec on random data.
 * - Real protocol-v1 frames captured from the screen BEFORE the fix are still read.
 * - Unknown newer protocols are reported explicitly, never silently.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createHash } from 'node:crypto';
import { base45Decode, base45DecodeLegacy, base45Encode, base45EncodeLegacy } from '../encoding.js';
import { CURRENT_PROTOCOL, decodeFrame, encodeFrame, MAX_KNOWN_PROTOCOL, PROTOCOL_V1, PROTOCOL_V2 } from '../frame.js';
import { createReceiver } from '../receiver.js';
import { createSender, PROFILE_FAST } from '../sender.js';
import { computeSessionId } from '../session.js';
import { packPayload, unpackPayload } from '../payload.js';
import { readFileSync } from 'node:fs';

interface LegacyFixture {
  frames: string[];
  sessionId: string;
  envelopeSha256: string;
  bundleSha256: string;
  eventCount: number;
}
const legacy = JSON.parse(readFileSync(new URL('./fixtures/legacy-v1-frames.json', import.meta.url), 'utf8')) as LegacyFixture;

const utf8 = (s: string) => new TextEncoder().encode(s);
const text = (b: Uint8Array) => new TextDecoder().decode(b);

// ─── Independent reference implementation (RFC 9285 §4.1–4.2) ───────────────
const REF_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
function refEncode(input: Uint8Array): string {
  const digits: number[] = [];
  for (let i = 0; i < input.length; i += 2) {
    if (i + 1 < input.length) {
      // "the two bytes [a, b] are interpreted as n = (a * 256) + b ... n = c + (d * 45) + (e * 45 * 45)"
      let n = input[i]! * 256 + input[i + 1]!;
      const c = n % 45;
      n = (n - c) / 45;
      const d = n % 45;
      const e = (n - d) / 45;
      digits.push(c, d, e);
    } else {
      // "a single byte [a] is encoded as n = c + (d * 45)"
      const n = input[i]!;
      digits.push(n % 45, (n - (n % 45)) / 45);
    }
  }
  return digits.map((d) => REF_CHARSET.charAt(d)).join('');
}
function refDecode(s: string): Uint8Array {
  const vals = [...s].map((ch) => {
    const v = REF_CHARSET.indexOf(ch);
    if (v < 0) throw new Error('bad char');
    return v;
  });
  if (vals.length % 3 === 1) throw new Error('bad length');
  const bytes: number[] = [];
  for (let i = 0; i < vals.length; i += 3) {
    const group = vals.slice(i, i + 3);
    const n = group.reduce((acc, v, k) => acc + v * 45 ** k, 0);
    if (group.length === 3) {
      if (n > 65535) throw new Error('overflow');
      bytes.push(Math.floor(n / 256), n % 256);
    } else {
      if (n > 255) throw new Error('overflow');
      bytes.push(n);
    }
  }
  return Uint8Array.from(bytes);
}

describe('RFC 9285 Base45 — official test vectors (§4.3)', () => {
  it('encodes "AB" as "BB8"', () => expect(base45Encode(utf8('AB'))).toBe('BB8'));
  it('encodes "Hello!!" as "%69 VD92EX0"', () => expect(base45Encode(utf8('Hello!!'))).toBe('%69 VD92EX0'));
  it('encodes "base-45" as "UJCLQE7W581"', () => expect(base45Encode(utf8('base-45'))).toBe('UJCLQE7W581'));
  it('decodes "QED8WEX0" as "ietf!"', () => expect(text(base45Decode('QED8WEX0'))).toBe('ietf!'));
  it('rejects "GGW" (decodes to 65536, which exceeds two bytes — §4)', () => expect(() => base45Decode('GGW')).toThrow(/overflow/));
  it('rejects characters outside the alphabet and a dangling character', () => {
    expect(() => base45Decode('qed8wex0')).toThrow();
    expect(() => base45Decode('BB8B')).toThrow();
  });
  it('the reference implementation agrees on every official vector', () => {
    expect(refEncode(utf8('AB'))).toBe('BB8');
    expect(refEncode(utf8('Hello!!'))).toBe('%69 VD92EX0');
    expect(refEncode(utf8('base-45'))).toBe('UJCLQE7W581');
    expect(text(refDecode('QED8WEX0'))).toBe('ietf!');
  });
});

describe('RFC 9285 Base45 — production codec vs independent reference', () => {
  it('property: encode matches the reference and the reference decodes it back (500 runs)', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 0, maxLength: 300 }), (bytes) => {
        const s = base45Encode(bytes);
        expect(s).toBe(refEncode(bytes));
        expect(refDecode(s)).toEqual(bytes);
        expect(base45Decode(refEncode(bytes))).toEqual(bytes);
      }),
      { numRuns: 500 },
    );
  });
  it('the legacy (v1) order is genuinely different from RFC 9285', () => {
    expect(base45EncodeLegacy(utf8('AB'))).not.toBe('BB8');
    expect(base45DecodeLegacy(base45EncodeLegacy(utf8('AB')))).toEqual(utf8('AB'));
  });
});

describe('Frame protocol versioning', () => {
  const sid = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]) as never;
  const block = Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 1, 104, 105]);

  it('senders write protocol v2 = RFC 9285 text (data frames start "IB0", static "JB0")', async () => {
    expect(CURRENT_PROTOCOL).toBe(PROTOCOL_V2);
    const v2 = encodeFrame({ header: { protocol: 2, kind: 'data', sessionId: sid }, blockData: block }, 'base45');
    expect(v2.startsWith('IB0')).toBe(true);
    expect(encodeFrame({ header: { protocol: 2, kind: 'static', sessionId: sid }, blockData: block }, 'base45').startsWith('JB0')).toBe(true);
    // The whole frame text is plain RFC 9285 — a standard decoder reads it.
    expect(refDecode(v2)[0]).toBe(PROTOCOL_V2);
    const s = await createSender(utf8('x'.repeat(500)), PROFILE_FAST);
    const t = await s.nextFrame();
    expect(refDecode(t)[0]).toBe(PROTOCOL_V2);
  });

  it('golden v2 frame text (guards against an accidental wire change)', () => {
    expect(encodeFrame({ header: { protocol: 2, kind: 'data', sessionId: sid }, blockData: block }, 'base45')).toBe(
      refEncode(Uint8Array.from([2, 1, 1, 2, 3, 4, 5, 6, 7, 8, ...block])),
    );
  });

  it('the protocol byte identifies the text order unambiguously (property, both directions)', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 8, maxLength: 8 }), fc.uint8Array({ maxLength: 220 }), fc.boolean(), (s, b, data) => {
        const kind = data ? 'data' : 'static';
        const v1 = encodeFrame({ header: { protocol: 1, kind, sessionId: s as never }, blockData: b }, 'base45');
        const v2 = encodeFrame({ header: { protocol: 2, kind, sessionId: s as never }, blockData: b }, 'base45');
        // Reading in the other order either throws (overflow) or yields a different protocol byte.
        const firstByte = (f: (t: string) => Uint8Array, t: string) => {
          try {
            return f(t)[0];
          } catch {
            return -1;
          }
        };
        expect(firstByte(base45Decode, v1)).not.toBe(PROTOCOL_V2); // RFC reading of a v1 frame is never "v2"
        expect(firstByte(base45DecodeLegacy, v2)).not.toBe(PROTOCOL_V1); // legacy reading of a v2 frame is never "v1"
        const d1 = decodeFrame(v1, 'base45');
        const d2 = decodeFrame(v2, 'base45');
        expect(d1.ok && d1.frame.header.protocol).toBe(1);
        expect(d2.ok && d2.frame.header.protocol).toBe(2);
        if (d1.ok && d2.ok) expect(d1.frame.blockData).toEqual(d2.frame.blockData);
      }),
      { numRuns: 200 },
    );
  });

  it('REAL v1 frames generated before the fix (captured from the screen) are still received exactly', async () => {
    expect(legacy.frames).toHaveLength(3);
    expect(legacy.frames.every((f) => f.startsWith('05W'))).toBe(true);
    const r = createReceiver('base45');
    let st = r.getStatus();
    for (const f of legacy.frames) st = (await r.addFrame(f)).status;
    expect(st.kind).toBe('complete');
    if (st.kind !== 'complete') return;
    expect(st.sessionIdHex).toBe(legacy.sessionId);
    expect(createHash('sha256').update(st.payload).digest('hex')).toBe(legacy.envelopeSha256);
    const bundle = JSON.parse(text(await unpackPayload(st.payload)));
    expect(bundle.events).toHaveLength(legacy.eventCount);
    expect(createHash('sha256').update(JSON.stringify(bundle)).digest('hex')).toBe(legacy.bundleSha256);
    expect(r.getStats().framesLegacyV1).toBe(3);
  });

  it('one payload sent partly as v1 and partly as v2 frames still completes (same session)', async () => {
    // Incompressible bytes (seeded) so the payload spans several frames.
    let x = 12345;
    const noise = Uint8Array.from({ length: 900 }, () => ((x = (x * 1103515245 + 12345) >>> 0) >>> 24));
    const packed = await packPayload(noise);
    const sender = await createSender(packed.envelope, PROFILE_FAST);
    const k = sender.getState().sourceBlockCount;
    expect(k).toBeGreaterThan(1);
    const receiver = createReceiver('base45');
    let st = receiver.getStatus();
    for (let i = 0; i < k; i++) {
      const v2 = await sender.nextFrame();
      const parsed = decodeFrame(v2, 'base45');
      if (!parsed.ok) throw new Error(parsed.reason);
      const asV1 = encodeFrame({ header: { ...parsed.frame.header, protocol: 1 }, blockData: parsed.frame.blockData }, 'base45');
      st = (await receiver.addFrame(i % 2 === 0 ? asV1 : v2)).status;
    }
    expect(st.kind).toBe('complete');
    if (st.kind === 'complete') expect(await unpackPayload(st.payload)).toEqual(await unpackPayload(packed.envelope));
  });

  it('a frame from a NEWER protocol is reported explicitly and does not disturb a valid session', async () => {
    const sid3 = await computeSessionId(utf8('future'));
    const future = refEncode(Uint8Array.from([MAX_KNOWN_PROTOCOL + 1, 1, ...sid3, 0, 0, 0, 0, 0, 0, 0, 1, 9]));
    const d = decodeFrame(future, 'base45');
    expect(d.ok).toBe(false);
    if (!d.ok) {
      expect(d.code).toBe('newer-protocol');
      expect(d.protocol).toBe(3);
      expect(d.reason).toMatch(/Update this device/);
    }
    const packed = await packPayload(utf8('hello'));
    const sender = await createSender(packed.envelope, PROFILE_FAST);
    const receiver = createReceiver('base45');
    const r1 = await receiver.addFrame(future);
    expect(r1.frame).toBe('rejected');
    expect(r1.reason).toMatch(/newer/);
    const r2 = await receiver.addFrame(await sender.nextFrame());
    expect(r2.status.kind).toBe('complete');
    expect(receiver.getStats().framesNewerProtocol).toBe(1);
    expect(receiver.getStats().newestProtocolSeen).toBe(3);
  });
});
