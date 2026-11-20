/**
 * Text-safe encoding for QR transport frames.
 *
 * QR codes have an "alphanumeric" mode that fits more data into fewer modules
 * when only the 45-character alphanumeric alphabet is used. Base45 targets
 * this mode. Base64 is the fallback if the QR library or decoder has issues.
 *
 * Kill Test A5 confirms which encoding to use as the default.
 *
 * Base45 alphabet (RFC 9285):
 *   0-9 A-Z SPACE $ % * + - . / :
 *
 * Binary safety: neither encoding produces characters outside the
 * alphanumeric set (Base45) or the standard ASCII printable set (Base64),
 * so decoders that return strings are safe.
 */

// ─── Base45 ──────────────────────────────────────────────────────────────────

const BASE45_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const BASE45_DECODE: Readonly<Record<string, number>> = Object.fromEntries(
  BASE45_ALPHABET.split('').map((c, i) => [c, i]),
);

/**
 * Encodes a Uint8Array to a Base45 string.
 * Encodes pairs of bytes as 3 Base45 characters; a trailing byte as 2.
 */
export function base45Encode(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      // Two bytes → three characters
      const n = (bytes[i]! << 8) | bytes[i + 1]!;
      const c = n % 45;
      const b = Math.floor(n / 45) % 45;
      const a = Math.floor(n / (45 * 45));
      result += BASE45_ALPHABET[a]! + BASE45_ALPHABET[b]! + BASE45_ALPHABET[c]!;
    } else {
      // One trailing byte → two characters
      const n = bytes[i]!;
      const b = n % 45;
      const a = Math.floor(n / 45);
      result += BASE45_ALPHABET[a]! + BASE45_ALPHABET[b]!;
    }
  }
  return result;
}

/**
 * Decodes a Base45 string to a Uint8Array.
 * Throws on invalid characters or malformed padding.
 */
export function base45Decode(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; ) {
    if (i + 2 < text.length) {
      // Three characters → two bytes
      const a = BASE45_DECODE[text[i]!];
      const b = BASE45_DECODE[text[i + 1]!];
      const c = BASE45_DECODE[text[i + 2]!];
      if (a === undefined || b === undefined || c === undefined) {
        throw new Error(`Invalid Base45 character at position ${i}`);
      }
      const n = a * 45 * 45 + b * 45 + c;
      if (n > 0xffff) throw new Error(`Base45 value overflow at position ${i}`);
      out.push((n >> 8) & 0xff, n & 0xff);
      i += 3;
    } else if (i + 1 < text.length) {
      // Two characters → one byte
      const a = BASE45_DECODE[text[i]!];
      const b = BASE45_DECODE[text[i + 1]!];
      if (a === undefined || b === undefined) {
        throw new Error(`Invalid Base45 character at position ${i}`);
      }
      const n = a * 45 + b;
      if (n > 0xff) throw new Error(`Base45 value overflow at position ${i}`);
      out.push(n);
      i += 2;
    } else {
      throw new Error('Base45 string has odd trailing character');
    }
  }
  return new Uint8Array(out);
}

// ─── Base64 (wrapper) ────────────────────────────────────────────────────────

/**
 * Encodes a Uint8Array to a Base64 string using the standard alphabet.
 * Uses btoa (browser/Node.js).
 */
export function base64Encode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/**
 * Decodes a Base64 string to a Uint8Array.
 * Throws on invalid Base64 input.
 */
export function base64Decode(text: string): Uint8Array {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    throw new Error('Invalid Base64 string');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// ─── Unified interface ───────────────────────────────────────────────────────

export type FrameEncoding = 'base45' | 'base64';

export function frameEncode(bytes: Uint8Array, encoding: FrameEncoding): string {
  return encoding === 'base45' ? base45Encode(bytes) : base64Encode(bytes);
}

export function frameDecode(text: string, encoding: FrameEncoding): Uint8Array {
  return encoding === 'base45' ? base45Decode(text) : base64Decode(text);
}
