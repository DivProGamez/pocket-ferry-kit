/**
 * QR transport sender.
 *
 * createSender(payload, profile) → AsyncIterable of frame text strings.
 * Each string is ready to encode as a QR code.
 *
 * The sender loops indefinitely (rateless fountain). The UI calls next()
 * on the iterator at the target frame rate and renders each frame.
 * The receiver signals completion through a separate channel.
 */

import { computeSessionId } from './session.js';
import { CURRENT_PROTOCOL, encodeFrame } from './frame.js';
import { createFountainEncoder, DEFAULT_BLOCK_SIZE } from './fountain.js';
import type { FrameEncoding } from './encoding.js';

// ─── Profiles ────────────────────────────────────────────────────────────────

/**
 * Sender profile controls QR density and frame rate target.
 *
 * Actual QR version and frame rate values come from Kill Test B measurements.
 * These are placeholder values for Spec 1.
 *
 * TODO(opus): Replace placeholder values with measured values from RESULTS.md.
 */
export interface SenderProfile {
  name: 'fast' | 'careful';
  /** Target frame interval in ms. */
  frameIntervalMs: number;
  /** Maximum bytes per fountain block. Lower = more modules visible per frame. */
  blockSize: number;
  /** Text encoding for frame data. */
  encoding: FrameEncoding;
}

export const PROFILE_FAST: SenderProfile = {
  name: 'fast',
  frameIntervalMs: 100,  // 10 fps placeholder
  blockSize: DEFAULT_BLOCK_SIZE,
  encoding: 'base45',
};

export const PROFILE_CAREFUL: SenderProfile = {
  name: 'careful',
  frameIntervalMs: 200,  // 5 fps placeholder
  blockSize: Math.floor(DEFAULT_BLOCK_SIZE / 2),  // smaller blocks = lower QR version
  encoding: 'base45',
};

// ─── Sender ──────────────────────────────────────────────────────────────────

export interface SenderState {
  sessionIdHex: string;
  sourceBlockCount: number;
  framesSent: number;
}

export interface Sender {
  /** Returns the next frame text. Loops indefinitely. */
  nextFrame(): Promise<string>;
  /** Current sender state for UI display. */
  getState(): SenderState;
}

/**
 * Creates a sender for the given payload and profile.
 *
 * @param payload  Bytes to send.
 * @param profile  Fast or Careful profile.
 */
export async function createSender(
  payload: Uint8Array,
  profile: SenderProfile = PROFILE_FAST,
): Promise<Sender> {
  const sessionId = await computeSessionId(payload);
  const encoder = createFountainEncoder(payload, profile.blockSize);
  let framesSent = 0;

  const sessionIdHex = Array.from(sessionId, (b) => b.toString(16).padStart(2, '0')).join('');

  return {
    async nextFrame(): Promise<string> {
      const blockData = encoder.nextBlock();
      const kind = encoder.sourceBlockCount === 1 ? 'static' : 'data';
      const frameText = encodeFrame(
        { header: { protocol: CURRENT_PROTOCOL, kind, sessionId }, blockData },
        profile.encoding,
      );
      framesSent++;
      return frameText;
    },

    getState(): SenderState {
      return {
        sessionIdHex,
        sourceBlockCount: encoder.sourceBlockCount,
        framesSent,
      };
    },
  };
}
