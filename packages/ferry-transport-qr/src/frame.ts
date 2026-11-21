/**
 * QR frame header encoding and decoding.
 *
 * Frame layout (before text encoding):
 *   byte 0:    frame protocol version (see below)
 *   byte 1:    frame kind: DATA=0x01, STATIC=0x02
 *   bytes 2–9: session ID (8 bytes = truncated SHA-256 of payload)
 *   bytes 10+: fountain block data
 *
 * The entire frame (header + data) is then text-encoded (Base45 or Base64)
 * before being rendered as a QR code.
 *
 * Protocol versions (Opus, 2026-11-21 — explicit versioning instead of a silent
 * wire change):
 *   v1 (0x01)  Kiro Spec 1 frames. Base45 text uses the legacy, NON-standard
 *              most-significant-digit-first order. Still ACCEPTED when reading.
 *   v2 (0x02)  RFC 9285 Base45 text. WRITTEN by every sender from now on.
 *   v3+        Not known to this build: reported as `code: 'newer-protocol'` so
 *              the UI can say "update this device" instead of silently ignoring.
 *
 * The two Base45 orders cannot be confused: every v1 frame starts with bytes
 * 01 01|02 (legacy text "05W"/"05X"), which RFC 9285 reads as 0xFE…; every v2
 * frame starts with 02 01|02 (RFC text "IB0"/"JB0"), which the legacy reader
 * reads as 0x90…. The protocol byte therefore identifies the text format.
 * Base64 text is identical for both versions.
 */

import type { SessionId } from './session.js';
import type { FrameEncoding } from './encoding.js';
import { base45Decode, base45DecodeLegacy, base45EncodeLegacy, frameDecode, frameEncode } from './encoding.js';

export const PROTOCOL_V1 = 0x01;
export const PROTOCOL_V2 = 0x02;
/** Protocol written by this build. */
export const CURRENT_PROTOCOL = PROTOCOL_V2;
/** Highest protocol this build can read. */
export const MAX_KNOWN_PROTOCOL = PROTOCOL_V2;
/** Spec 1 constant, kept for API compatibility: the v1 protocol byte. */
export const PROTOCOL_BYTE = PROTOCOL_V1;
export const FRAME_KIND_DATA = 0x01;
export const FRAME_KIND_STATIC = 0x02;
export const HEADER_SIZE = 10; // 1 + 1 + 8

export type FrameKind = 'data' | 'static';
export type FrameProtocol = 1 | 2;

export interface FrameHeader {
  protocol: FrameProtocol;
  kind: FrameKind;
  sessionId: SessionId;
}

export interface Frame {
  header: FrameHeader;
  /** Raw fountain block bytes. */
  blockData: Uint8Array;
}

// ─── Encode ──────────────────────────────────────────────────────────────────

/**
 * Encodes a frame to its text representation for QR rendering. The Base45
 * variant follows the header's protocol: v2 → RFC 9285, v1 → legacy order.
 */
export function encodeFrame(frame: Frame, encoding: FrameEncoding): string {
  const raw = encodeFrameRaw(frame);
  if (encoding === 'base45' && frame.header.protocol === PROTOCOL_V1) return base45EncodeLegacy(raw);
  return frameEncode(raw, encoding);
}

/**
 * Encodes a frame to raw bytes (before text encoding).
 */
export function encodeFrameRaw(frame: Frame): Uint8Array {
  const result = new Uint8Array(HEADER_SIZE + frame.blockData.length);
  result[0] = frame.header.protocol;
  result[1] = frame.header.kind === 'data' ? FRAME_KIND_DATA : FRAME_KIND_STATIC;
  result.set(frame.header.sessionId, 2);
  result.set(frame.blockData, HEADER_SIZE);
  return result;
}

// ─── Decode ──────────────────────────────────────────────────────────────────

export type FrameDecodeErrorCode = 'bad-encoding' | 'too-short' | 'bad-protocol' | 'newer-protocol' | 'bad-kind';

export type FrameDecodeResult =
  | { ok: true; frame: Frame }
  | { ok: false; reason: string; code: FrameDecodeErrorCode; protocol?: number };

function tryDecode(fn: (t: string) => Uint8Array, text: string): Uint8Array | null {
  try {
    return fn(text);
  } catch {
    return null;
  }
}

/** Plausible future protocol byte with a valid frame kind (not random garbage). */
function looksLikeNewerProtocol(raw: Uint8Array | null): boolean {
  return (
    !!raw &&
    raw.length >= HEADER_SIZE &&
    raw[0]! > MAX_KNOWN_PROTOCOL &&
    raw[0]! <= 0x0f &&
    (raw[1] === FRAME_KIND_DATA || raw[1] === FRAME_KIND_STATIC)
  );
}

/**
 * Decodes a QR frame text string.
 * Returns an error result for any structural invalidity.
 */
export function decodeFrame(text: string, encoding: FrameEncoding): FrameDecodeResult {
  if (encoding === 'base45') {
    const rfc = tryDecode(base45Decode, text);
    if (rfc && rfc[0] === PROTOCOL_V2) return decodeFrameRaw(rfc);
    const legacy = tryDecode(base45DecodeLegacy, text);
    if (legacy && legacy[0] === PROTOCOL_V1) return decodeFrameRaw(legacy);
    if (rfc && looksLikeNewerProtocol(rfc)) return decodeFrameRaw(rfc);
    if (rfc) return decodeFrameRaw(rfc);
    if (legacy) return decodeFrameRaw(legacy);
    return { ok: false, code: 'bad-encoding', reason: 'Encoding decode failed: not valid Base45 in either order' };
  }
  let raw: Uint8Array;
  try {
    raw = frameDecode(text, encoding);
  } catch (err) {
    return { ok: false, code: 'bad-encoding', reason: `Encoding decode failed: ${String(err)}` };
  }
  return decodeFrameRaw(raw);
}

/**
 * Decodes a raw (pre-text-decoded) frame byte array.
 */
export function decodeFrameRaw(raw: Uint8Array): FrameDecodeResult {
  if (raw.length < HEADER_SIZE) {
    return { ok: false, code: 'too-short', reason: `Frame too short: ${raw.length} < ${HEADER_SIZE}` };
  }
  const protocol = raw[0]!;
  if (looksLikeNewerProtocol(raw)) {
    return {
      ok: false,
      code: 'newer-protocol',
      protocol,
      reason: `Frame protocol v${protocol} is newer than this device supports (v1–v${MAX_KNOWN_PROTOCOL}). Update this device.`,
    };
  }
  if (protocol !== PROTOCOL_V1 && protocol !== PROTOCOL_V2) {
    return { ok: false, code: 'bad-protocol', protocol, reason: `Wrong protocol byte: 0x${protocol.toString(16)}` };
  }
  const kindByte = raw[1];
  let kind: FrameKind;
  if (kindByte === FRAME_KIND_DATA) {
    kind = 'data';
  } else if (kindByte === FRAME_KIND_STATIC) {
    kind = 'static';
  } else {
    return { ok: false, code: 'bad-kind', reason: `Unknown frame kind: 0x${kindByte?.toString(16)}` };
  }

  const sessionId = raw.slice(2, HEADER_SIZE) as SessionId;
  const blockData = raw.slice(HEADER_SIZE);

  return {
    ok: true,
    frame: {
      header: { protocol: protocol as FrameProtocol, kind, sessionId },
      blockData,
    },
  };
}
