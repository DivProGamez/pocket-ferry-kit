/**
 * QR frame receiver.
 *
 * Original structure by Kiro (Spec 1). Hardened by Opus:
 * - `blocksUnique` now counts genuinely new blocks (duplicates no longer
 *   inflate progress).
 * - Several sessions are tracked side by side (bounded LRU), so a stray frame
 *   from another session can no longer wipe the progress of a valid session
 *   (Kill Test A4).
 * - Declared block counts and frame text lengths are bounded.
 * - Frame/rejection counters are exposed for truthful UI feedback.
 */

import { decodeFrame } from './frame.js';
import { createFountainDecoder } from './fountain.js';
import { verifyIntegrity } from './integrity.js';
import { sessionIdToHex } from './session.js';
import type { SessionId } from './session.js';
import type { FrameEncoding } from './encoding.js';
import type { FountainDecoder } from './fountain.js';

/** Largest QR alphanumeric capacity (v40-L) — anything longer is not a QR frame. */
export const MAX_FRAME_TEXT = 4296;
/** Upper bound on source blocks a session may declare (256 KB / 64 B blocks). */
export const MAX_SOURCE_BLOCKS = 4096;
/** Sessions tracked concurrently. */
const MAX_SESSIONS = 4;

export type ReceiverStatus =
  | { kind: 'idle' }
  | {
      kind: 'receiving';
      sessionIdHex: string;
      blocksUnique: number;
      blocksNeeded: number;
      framesTotal: number;
    }
  | { kind: 'verifying'; sessionIdHex: string }
  | { kind: 'complete'; payload: Uint8Array; sessionIdHex: string }
  | { kind: 'error'; reason: string; sessionIdHex: string | null };

export interface AddFrameResult {
  status: ReceiverStatus;
  /** What happened to this specific frame. */
  frame?: 'new-block' | 'duplicate' | 'rejected' | 'ignored';
  /** Why a frame was rejected (from the frame decoder or receiver limits). */
  reason?: string;
}

export interface ReceiverStats {
  framesAccepted: number;
  framesRejected: number;
  framesDuplicate: number;
  sessionsSeen: number;
  /** Accepted frames that used legacy frame protocol v1 (pre-RFC 9285 Base45). */
  framesLegacyV1: number;
  /** Frames rejected because they come from a newer, unknown frame protocol. */
  framesNewerProtocol: number;
  /** Highest unknown protocol seen (0 if none). */
  newestProtocolSeen: number;
}

export interface Receiver {
  addFrame(frameText: string): Promise<AddFrameResult>;
  getStatus(): ReceiverStatus;
  getStats(): ReceiverStats;
  reset(): void;
}

interface SessionState {
  id: SessionId;
  hex: string;
  decoder: FountainDecoder;
  blocksNeeded: number;
  framesTotal: number;
  done: boolean;
  failed: string | null;
}

export function createReceiver(encoding: FrameEncoding = 'base45', sourceBlockCount = 0): Receiver {
  let status: ReceiverStatus = { kind: 'idle' };
  const sessions = new Map<string, SessionState>();
  const freshStats = (): ReceiverStats => ({ framesAccepted: 0, framesRejected: 0, framesDuplicate: 0, sessionsSeen: 0, framesLegacyV1: 0, framesNewerProtocol: 0, newestProtocolSeen: 0 });
  let stats: ReceiverStats = freshStats();

  function reset(): void {
    status = { kind: 'idle' };
    sessions.clear();
    stats = freshStats();
  }

  function declaredBlocks(blockData: Uint8Array): number | null {
    if (sourceBlockCount > 0) return sourceBlockCount;
    if (blockData.length < 8) return null;
    const view = new DataView(blockData.buffer, blockData.byteOffset, blockData.byteLength);
    const n = view.getUint32(4, false);
    if (n < 1 || n > MAX_SOURCE_BLOCKS) return null;
    return n;
  }

  function touch(hex: string, s: SessionState): void {
    sessions.delete(hex);
    sessions.set(hex, s);
    while (sessions.size > MAX_SESSIONS) {
      const oldest = sessions.keys().next().value as string;
      sessions.delete(oldest);
    }
  }

  async function addFrame(frameText: string): Promise<AddFrameResult> {
    if (status.kind === 'complete') return { status, frame: 'ignored' };
    if (!frameText || frameText.trim().length === 0) return { status, frame: 'ignored' };
    if (frameText.length > MAX_FRAME_TEXT) {
      stats.framesRejected++;
      return { status, frame: 'rejected' };
    }

    const decoded = decodeFrame(frameText, encoding);
    if (!decoded.ok) {
      stats.framesRejected++;
      if (decoded.code === 'newer-protocol') {
        stats.framesNewerProtocol++;
        stats.newestProtocolSeen = Math.max(stats.newestProtocolSeen, decoded.protocol ?? 0);
      }
      return { status, frame: 'rejected', reason: decoded.reason };
    }
    const { frame } = decoded;
    const hex = sessionIdToHex(frame.header.sessionId);

    let s = sessions.get(hex);
    if (!s) {
      const n = declaredBlocks(frame.blockData);
      if (n === null) {
        stats.framesRejected++;
        return { status, frame: 'rejected' };
      }
      s = {
        id: frame.header.sessionId,
        hex,
        decoder: createFountainDecoder(n),
        blocksNeeded: n,
        framesTotal: 0,
        done: false,
        failed: null,
      };
      stats.sessionsSeen++;
    }
    touch(hex, s);

    if (s.failed) {
      stats.framesRejected++;
      return { status, frame: 'rejected' };
    }

    const before = s.decoder.uniqueCount();
    const result = s.decoder.addBlock(frame.blockData);
    if (result === 'error') {
      stats.framesRejected++;
      return { status, frame: 'rejected' };
    }
    s.framesTotal++;
    stats.framesAccepted++;
    if (frame.header.protocol === 1) stats.framesLegacyV1++;
    const isNew = s.decoder.uniqueCount() > before;
    if (!isNew) stats.framesDuplicate++;

    if (result === 'done') {
      const reconstructed = s.decoder.result();
      if (!reconstructed) {
        s.failed = 'Decoder reported done without a result';
        status = { kind: 'error', reason: s.failed, sessionIdHex: hex };
        return { status, frame: 'rejected' };
      }
      status = { kind: 'verifying', sessionIdHex: hex };
      const valid = await verifyIntegrity(reconstructed, s.id);
      if (!valid) {
        s.failed = 'SHA-256 integrity check failed — reconstructed data does not match session ID';
        status = { kind: 'error', reason: s.failed, sessionIdHex: hex };
        return { status, frame: 'rejected' };
      }
      s.done = true;
      status = { kind: 'complete', payload: reconstructed, sessionIdHex: hex };
      return { status, frame: 'new-block' };
    }

    status = {
      kind: 'receiving',
      sessionIdHex: hex,
      blocksUnique: s.decoder.uniqueCount(),
      blocksNeeded: s.blocksNeeded,
      framesTotal: s.framesTotal,
    };
    return { status, frame: isNew ? 'new-block' : 'duplicate' };
  }

  return {
    addFrame,
    getStatus: () => status,
    getStats: () => ({ ...stats }),
    reset,
  };
}
