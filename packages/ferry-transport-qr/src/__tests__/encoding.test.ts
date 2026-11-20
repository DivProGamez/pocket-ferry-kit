import { describe, it, expect } from 'vitest';
import {
  base45Encode,
  base45Decode,
  base64Encode,
  base64Decode,
} from '../encoding.js';

// ─── Base45 round-trip ───────────────────────────────────────────────────────

describe('Base45: round-trip', () => {
  it('empty bytes', () => {
    const encoded = base45Encode(new Uint8Array(0));
    expect(encoded).toBe('');
    const decoded = base45Decode('');
    expect(decoded).toEqual(new Uint8Array(0));
  });

  it('single byte', () => {
    for (let b = 0; b <= 255; b++) {
      const bytes = new Uint8Array([b]);
      const encoded = base45Encode(bytes);
      const decoded = base45Decode(encoded);
      expect(decoded).toEqual(bytes);
    }
  });

  it('two bytes', () => {
    for (let a = 0; a < 256; a += 17) {
      for (let b = 0; b < 256; b += 17) {
        const bytes = new Uint8Array([a, b]);
        expect(base45Decode(base45Encode(bytes))).toEqual(bytes);
      }
    }
  });

  it('arbitrary byte sequences', () => {
    const cases = [
      [0x00, 0x00, 0x00],
      [0xff, 0xff, 0xff],
      [0x01, 0x02, 0x03, 0x04],
      Array.from({ length: 100 }, (_, i) => i % 256),
    ];
    for (const bytes of cases) {
      const arr = new Uint8Array(bytes);
      expect(base45Decode(base45Encode(arr))).toEqual(arr);
    }
  });

  it('odd-length input (trailing byte)', () => {
    const bytes = new Uint8Array([0xAB, 0xCD, 0xEF]);
    expect(base45Decode(base45Encode(bytes))).toEqual(bytes);
  });
});

describe('Base45: output uses only valid alphabet characters', () => {
  const ALPHABET = new Set('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:');
  it('all 256 single-byte values encode to valid characters', () => {
    for (let b = 0; b <= 255; b++) {
      const encoded = base45Encode(new Uint8Array([b]));
      for (const ch of encoded) {
        expect(ALPHABET.has(ch)).toBe(true);
      }
    }
  });
});

describe('Base45: decoding errors', () => {
  it('throws on invalid character', () => {
    expect(() => base45Decode('A@B')).toThrow();
  });

  it('throws on single trailing character', () => {
    // A string with length % 3 === 1 is malformed
    // Single trailing char is invalid (need at least 2 for 1 byte)
    expect(() => base45Decode('A')).toThrow();
  });
});

// ─── Base64 round-trip ───────────────────────────────────────────────────────

describe('Base64: round-trip', () => {
  it('empty bytes', () => {
    expect(base64Decode(base64Encode(new Uint8Array(0)))).toEqual(new Uint8Array(0));
  });

  it('arbitrary bytes', () => {
    const bytes = new Uint8Array(Array.from({ length: 256 }, (_, i) => i));
    expect(base64Decode(base64Encode(bytes))).toEqual(bytes);
  });

  it('binary data round-trips', () => {
    // All byte values including 0x00 and 0xff
    const bytes = new Uint8Array([0, 1, 127, 128, 254, 255]);
    expect(base64Decode(base64Encode(bytes))).toEqual(bytes);
  });
});

describe('Base64: decoding errors', () => {
  it('throws on invalid base64', () => {
    expect(() => base64Decode('not!base64!!')).toThrow();
  });
});
