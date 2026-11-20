/**
 * Bundle and Hello message serialisation / deserialisation.
 *
 * Wire format for Spec 1: deterministic JSON encoded to UTF-8.
 * Binary framing and compression are added in Spec 2/3.
 */

import type { HelloMessage, Bundle, FerryEvent } from './types.js';
import { serialiseToBytes, deserialiseBytes } from './serialise.js';

// ─── Hello ───────────────────────────────────────────────────────────────────

/**
 * Encodes a HelloMessage to UTF-8 bytes.
 */
export function encodeHello(hello: HelloMessage): Uint8Array {
  return serialiseToBytes(hello);
}

/**
 * Decodes a HelloMessage from UTF-8 bytes.
 * Throws if the bytes do not parse as a valid HelloMessage.
 */
export function decodeHello(bytes: Uint8Array): HelloMessage {
  const obj = deserialiseBytes<unknown>(bytes);
  assertHello(obj);
  return obj;
}

// ─── Bundle ──────────────────────────────────────────────────────────────────

/**
 * Encodes a Bundle to UTF-8 bytes.
 */
export function encodeBundle(bundle: Bundle): Uint8Array {
  return serialiseToBytes(bundle);
}

/**
 * Decodes a Bundle from UTF-8 bytes.
 * Throws if the bytes do not parse as a valid Bundle.
 *
 * Note: semantic validation of event payloads is NOT performed here.
 * Per ARCHITECTURE.md, semantic oddities are handled by the reducer;
 * structural invalidity rejects the whole bundle.
 */
export function decodeBundle(bytes: Uint8Array): Bundle {
  const obj = deserialiseBytes<unknown>(bytes);
  assertBundle(obj);
  return obj;
}

// ─── Structural validators ───────────────────────────────────────────────────

function assertHello(obj: unknown): asserts obj is HelloMessage {
  if (
    obj === null ||
    typeof obj !== 'object' ||
    (obj as Record<string, unknown>)['protocol'] !== 1 ||
    typeof (obj as Record<string, unknown>)['appId'] !== 'string' ||
    typeof (obj as Record<string, unknown>)['schemaVersion'] !== 'number' ||
    typeof (obj as Record<string, unknown>)['replicaId'] !== 'string' ||
    typeof (obj as Record<string, unknown>)['vv'] !== 'object'
  ) {
    throw new Error('Invalid HelloMessage structure');
  }
}

function assertBundle(obj: unknown): asserts obj is Bundle {
  if (
    obj === null ||
    typeof obj !== 'object'
  ) {
    throw new Error('Invalid Bundle: not an object');
  }

  const b = obj as Record<string, unknown>;

  if (b['protocol'] !== 1) throw new Error('Invalid Bundle: protocol must be 1');
  if (typeof b['appId'] !== 'string') throw new Error('Invalid Bundle: appId must be string');
  if (typeof b['schemaVersion'] !== 'number') throw new Error('Invalid Bundle: schemaVersion must be number');
  if (typeof b['fromReplica'] !== 'string') throw new Error('Invalid Bundle: fromReplica must be string');
  if (typeof b['fromVV'] !== 'object' || b['fromVV'] === null) throw new Error('Invalid Bundle: fromVV must be object');
  if (!Array.isArray(b['events'])) throw new Error('Invalid Bundle: events must be array');

  for (const event of b['events'] as unknown[]) {
    assertEvent(event);
  }
}

function assertEvent(obj: unknown): asserts obj is FerryEvent {
  if (obj === null || typeof obj !== 'object') {
    throw new Error('Invalid Event: not an object');
  }
  const e = obj as Record<string, unknown>;
  if (typeof e['replica'] !== 'string') throw new Error('Invalid Event: replica must be string');
  if (typeof e['seq'] !== 'number' || e['seq'] < 1) throw new Error('Invalid Event: seq must be positive number');
  if (typeof e['vv'] !== 'object' || e['vv'] === null) throw new Error('Invalid Event: vv must be object');
  if (typeof e['lam'] !== 'number') throw new Error('Invalid Event: lam must be number');
  if (typeof e['type'] !== 'string') throw new Error('Invalid Event: type must be string');
  if (typeof e['v'] !== 'number') throw new Error('Invalid Event: v must be number');
  if (typeof e['at'] !== 'string') throw new Error('Invalid Event: at must be string');
  // payload: any value is structurally valid; semantic checks are in the reducer
}
