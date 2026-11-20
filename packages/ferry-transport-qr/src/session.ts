/**
 * Session identity for QR transport.
 *
 * The session ID is the first 8 bytes of the SHA-256 hash of the payload.
 * The same payload always produces the same session ID, so a restarted
 * sender resumes where it left off; a changed payload is a new session.
 *
 * Uses the Web Crypto API (available in all modern browsers and Node ≥ 15).
 */

export type SessionId = Uint8Array & { readonly __brand: 'SessionId' };

/**
 * Computes the session ID for a payload: first 8 bytes of SHA-256(payload).
 */
export async function computeSessionId(payload: Uint8Array): Promise<SessionId> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', payload as BufferSource); // Opus: TS 5.9 typed-array cast, no runtime change
  const full = new Uint8Array(hashBuffer);
  return full.slice(0, 8) as SessionId;
}

/**
 * Returns true if two session IDs are equal (byte comparison).
 */
export function sessionIdsEqual(a: SessionId, b: SessionId): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Encodes a session ID to a hex string for display.
 */
export function sessionIdToHex(id: SessionId): string {
  return Array.from(id, (b) => b.toString(16).padStart(2, '0')).join('');
}
