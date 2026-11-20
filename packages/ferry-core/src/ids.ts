/**
 * Replica identifier generation.
 * Uses crypto.getRandomValues for cryptographic-quality randomness.
 * Available in all modern browsers and Node.js >= 15.
 */

import type { ReplicaId } from './types.js';

/**
 * Generates a new 128-bit random replica ID as a 32-character lowercase hex string.
 *
 * @example
 * const id = generateReplicaId();
 * // "a3f9bc12e4d08765a3f9bc12e4d08765"
 */
export function generateReplicaId(): ReplicaId {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes) as ReplicaId;
}

/**
 * Converts a Uint8Array to a lowercase hex string.
 */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Converts a lowercase hex string to a Uint8Array.
 * Throws if the string length is odd or contains non-hex characters.
 */
export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new Error(`hex string length must be even, got ${hex.length}`);
  }
  if (!/^[0-9a-f]*$/.test(hex)) {
    throw new Error(`hex string contains non-hex characters`);
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Checks whether a string is a valid ReplicaId (32 lowercase hex characters).
 */
export function isValidReplicaId(s: string): s is ReplicaId {
  return /^[0-9a-f]{32}$/.test(s);
}
