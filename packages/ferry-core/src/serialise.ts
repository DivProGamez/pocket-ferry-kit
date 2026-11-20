/**
 * Deterministic serialisation utilities.
 *
 * JSON.stringify does not guarantee key order across engines.
 * These utilities produce a deterministic output by sorting object keys
 * recursively. This is required for SHA-256 session IDs and golden vectors.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Serialises a value to a deterministic JSON string (keys sorted recursively).
 */
export function serialise(value: unknown): string {
  return JSON.stringify(value, replacer);
}

/**
 * Encodes a value to UTF-8 bytes using deterministic JSON.
 */
export function serialiseToBytes(value: unknown): Uint8Array {
  return encoder.encode(serialise(value));
}

/**
 * Deserialises a JSON string.
 * Plain JSON.parse; determinism is on the serialiser side.
 */
export function deserialise<T>(json: string): T {
  return JSON.parse(json) as T;
}

/**
 * Deserialises UTF-8 bytes to a value.
 */
export function deserialiseBytes<T>(bytes: Uint8Array): T {
  return deserialise<T>(decoder.decode(bytes));
}

// ─── Implementation ──────────────────────────────────────────────────────────

function replacer(_key: string, value: unknown): unknown {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[k] = (value as Record<string, unknown>)[k];
    }
    return sorted;
  }
  return value;
}
