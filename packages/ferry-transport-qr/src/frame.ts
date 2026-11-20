/**
 * QR frame header encoding and decoding.
 *
 * Frame layout (before text encoding):
 *   byte 0:    protocol version = 0x01
 *   byte 1:    frame kind: DATA=0x01, STATIC=0x02
 *   bytes 2–9: session ID (8 bytes = truncated SHA-256 of payload)
 *   bytes 10+: fountain block data
 *
 * The entire frame (header + data) is then text-encoded (Base45 or Base64)
 * before being rendered as a QR code.
 */

import type { SessionId } from './session.js';
import type { FrameEncoding } from './encoding.js';
import { frameEncode, frameDecode } from './encoding.js';

export const PROTOCOL_BYTE = 0x01;
export const FRAME_KIND_DATA = 0x01;
export const FRAME_KIND_STATIC = 0x02;
export const HEADER_SIZE = 10; // 1 + 1 + 8

export type FrameKind = 'data' | 'static';

export interface FrameHeader {
  protocol: 1;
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
 * Encodes a frame to its text representation for QR rendering.
 */
export function encodeFrame(frame: Frame, encoding: FrameEncoding): string {
  const raw = encodeFrameRaw(frame);
  return frameEncode(raw, encoding);
}

/**
 * Encodes a frame to raw bytes (before text encoding).
 */
export function encodeFrameRaw(frame: Frame): Uint8Array {
  const result = new Uint8Array(HEADER_SIZE + frame.blockData.length);
  result[0] = PROTOCOL_BYTE;
  result[1] = frame.header.kind === 'data' ? FRAME_KIND_DATA : FRAME_KIND_STATIC;
  result.set(frame.header.sessionId, 2);
  result.set(frame.blockData, HEADER_SIZE);
  return result;
}

// ─── Decode ──────────────────────────────────────────────────────────────────

export type FrameDecodeResult =
  | { ok: true; frame: Frame }
  | { ok: false; reason: string };

/**
 * Decodes a QR frame text string.
 * Returns an error result for any structural invalidity.
 */
export function decodeFrame(text: string, encoding: FrameEncoding): FrameDecodeResult {
  let raw: Uint8Array;
  try {
    raw = frameDecode(text, encoding);
  } catch (err) {
    return { ok: false, reason: `Encoding decode failed: ${String(err)}` };
  }
  return decodeFrameRaw(raw);
}

/**
 * Decodes a raw (pre-text-decoded) frame byte array.
 */
export function decodeFrameRaw(raw: Uint8Array): FrameDecodeResult {
  if (raw.length < HEADER_SIZE) {
    return { ok: false, reason: `Frame too short: ${raw.length} < ${HEADER_SIZE}` };
  }
  if (raw[0] !== PROTOCOL_BYTE) {
    return { ok: false, reason: `Wrong protocol byte: 0x${raw[0]?.toString(16)}` };
  }
  const kindByte = raw[1];
  let kind: FrameKind;
  if (kindByte === FRAME_KIND_DATA) {
    kind = 'data';
  } else if (kindByte === FRAME_KIND_STATIC) {
    kind = 'static';
  } else {
    return { ok: false, reason: `Unknown frame kind: 0x${kindByte?.toString(16)}` };
  }

  const sessionId = raw.slice(2, HEADER_SIZE) as SessionId;
  const blockData = raw.slice(HEADER_SIZE);

  return {
    ok: true,
    frame: {
      header: { protocol: 1, kind, sessionId },
      blockData,
    },
  };
}
