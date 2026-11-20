/**
 * Full SHA-256 integrity verification.
 *
 * After fountain code reconstruction, the full payload SHA-256 is compared
 * against the session ID prefix. A mismatch means the reconstructed data is
 * corrupt and must never be imported.
 *
 * This is the final safety gate before any reconstructed bytes leave the
 * transport layer.
 */

import { type SessionId, sessionIdsEqual } from './session.js';

/**
 * Verifies that SHA-256(data)[0..8] matches the expected session ID.
 *
 * Returns true if the integrity check passes.
 * Returns false if the check fails; the caller must discard the data.
 */
export async function verifyIntegrity(
  data: Uint8Array,
  expectedSessionId: SessionId,
): Promise<boolean> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data as BufferSource); // Opus: TS 5.9 typed-array cast, no runtime change
  const hash = new Uint8Array(hashBuffer);
  const prefix = hash.slice(0, 8) as SessionId;
  return sessionIdsEqual(prefix, expectedSessionId);
}

/**
 * Computes the full SHA-256 of the given data.
 * Returned as a Uint8Array (32 bytes).
 */
export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data as BufferSource); // Opus: TS 5.9 typed-array cast, no runtime change
  return new Uint8Array(hashBuffer);
}
