import { describe, it, expect } from 'vitest';
import { encodeFrame, decodeFrame, encodeFrameRaw, decodeFrameRaw, HEADER_SIZE, PROTOCOL_BYTE } from '../frame.js';
import type { Frame } from '../frame.js';
import type { SessionId } from '../session.js';

function makeSessionId(fill = 0xAB): SessionId {
  return new Uint8Array(8).fill(fill) as SessionId;
}

function makeFrame(kind: 'data' | 'static' = 'data', blockData?: Uint8Array): Frame {
  return {
    header: { protocol: 1, kind, sessionId: makeSessionId() },
    blockData: blockData ?? new Uint8Array([1, 2, 3, 4, 5]),
  };
}

describe('frame: raw encode/decode round-trip', () => {
  it('data frame round-trips', () => {
    const frame = makeFrame('data');
    const raw = encodeFrameRaw(frame);
    const result = decodeFrameRaw(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.frame.header.kind).toBe('data');
    expect(result.frame.header.protocol).toBe(1);
    expect(result.frame.blockData).toEqual(frame.blockData);
  });

  it('static frame round-trips', () => {
    const frame = makeFrame('static', new Uint8Array([0xDE, 0xAD, 0xBE, 0xEF]));
    const raw = encodeFrameRaw(frame);
    const result = decodeFrameRaw(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.frame.header.kind).toBe('static');
    expect(result.frame.blockData).toEqual(frame.blockData);
  });

  it('session ID is preserved', () => {
    const sessionId = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) as SessionId;
    const frame: Frame = { header: { protocol: 1, kind: 'data', sessionId }, blockData: new Uint8Array([0]) };
    const raw = encodeFrameRaw(frame);
    const result = decodeFrameRaw(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Array.from(result.frame.header.sessionId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('frame: text encode/decode round-trip', () => {
  it('Base45 round-trip', () => {
    const frame = makeFrame('data', new Uint8Array([10, 20, 30, 40]));
    const text = encodeFrame(frame, 'base45');
    const result = decodeFrame(text, 'base45');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.frame.header.kind).toBe('data');
    expect(result.frame.blockData).toEqual(frame.blockData);
  });

  it('Base64 round-trip', () => {
    const frame = makeFrame('data', new Uint8Array([0, 127, 128, 255]));
    const text = encodeFrame(frame, 'base64');
    const result = decodeFrame(text, 'base64');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.frame.blockData).toEqual(frame.blockData);
  });

  it('round-trips empty block data', () => {
    const frame = makeFrame('static', new Uint8Array(0));
    const text = encodeFrame(frame, 'base45');
    const result = decodeFrame(text, 'base45');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.frame.blockData).toEqual(new Uint8Array(0));
  });
});

describe('frame: error cases', () => {
  it('rejects frame that is too short', () => {
    const short = new Uint8Array(HEADER_SIZE - 1);
    const result = decodeFrameRaw(short);
    expect(result.ok).toBe(false);
  });

  it('rejects wrong protocol byte', () => {
    const raw = encodeFrameRaw(makeFrame());
    raw[0] = 0x99;
    const result = decodeFrameRaw(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/protocol/i);
  });

  it('rejects unknown frame kind', () => {
    const raw = encodeFrameRaw(makeFrame());
    raw[1] = 0x99;
    const result = decodeFrameRaw(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/kind/i);
  });

  it('rejects garbage text', () => {
    const result = decodeFrame('!!!NOT_BASE45!!!', 'base45');
    expect(result.ok).toBe(false);
  });

  it('rejects empty string', () => {
    // Empty string decodes to empty bytes which is too short for a header
    const result = decodeFrame('', 'base45');
    expect(result.ok).toBe(false);
  });
});

describe('frame: protocol byte constant', () => {
  it('PROTOCOL_BYTE is 0x01', () => {
    expect(PROTOCOL_BYTE).toBe(0x01);
  });

  it('encoded frame starts with PROTOCOL_BYTE', () => {
    const raw = encodeFrameRaw(makeFrame());
    expect(raw[0]).toBe(PROTOCOL_BYTE);
  });
});
