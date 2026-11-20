/**
 * Payload envelope: optional compression with a bounded inflater, plus the
 * transport size limits from ARCHITECTURE.md ("warn above 64 KB, refuse above
 * 256 KB over QR"). Opus implementation.
 *
 * Wire format (all integers big-endian):
 *   0..1  magic "PF" (0x50 0x46)
 *   2     envelope version (1)
 *   3     method: 0 = stored, 1 = deflate-raw
 *   4..7  original (uncompressed) length, u32
 *   8..   body
 *
 * The session id / SHA-256 integrity check covers the whole envelope, so a
 * corrupted body is rejected before inflation is ever attempted.
 */

export const ENVELOPE_MAGIC_0 = 0x50;
export const ENVELOPE_MAGIC_1 = 0x46;
export const ENVELOPE_VERSION = 1;
export const ENVELOPE_HEADER = 8;

/** Warn the user above this many envelope bytes over QR. */
export const QR_WARN_BYTES = 64 * 1024;
/** Refuse QR transfer above this many envelope bytes (offer file export). */
export const QR_MAX_BYTES = 256 * 1024;
/** Hard cap on decompressed size accepted from any untrusted envelope. */
export const MAX_INFLATED_BYTES = 4 * 1024 * 1024;

export type CompressionMethod = 'stored' | 'deflate-raw';

export interface PackResult {
  envelope: Uint8Array;
  method: CompressionMethod;
  originalBytes: number;
  envelopeBytes: number;
}

function hasCompressionStreams(): boolean {
  return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
}

async function streamThrough(
  input: Uint8Array,
  transform: TransformStream<Uint8Array, Uint8Array>,
  cap: number,
): Promise<Uint8Array> {
  const writer = transform.writable.getWriter();
  const reader = transform.readable.getReader();
  const writeDone = (async () => {
    try {
      await writer.write(input);
      await writer.close();
    } catch {
      /* reader side reports the error */
    }
  })();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > cap) {
        await reader.cancel('size cap exceeded');
        throw new Error(`Decompressed data exceeds limit of ${cap} bytes`);
      }
      parts.push(value);
    }
  } finally {
    await writeDone;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

/** Packs bytes into an envelope, compressing only if it makes the payload smaller. */
export async function packPayload(bytes: Uint8Array): Promise<PackResult> {
  let method: CompressionMethod = 'stored';
  let body = bytes;
  if (hasCompressionStreams() && bytes.length > 64) {
    const deflated = await streamThrough(
      bytes,
      new CompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>,
      Number.MAX_SAFE_INTEGER,
    );
    if (deflated.length < bytes.length) {
      method = 'deflate-raw';
      body = deflated;
    }
  }
  const envelope = new Uint8Array(ENVELOPE_HEADER + body.length);
  envelope[0] = ENVELOPE_MAGIC_0;
  envelope[1] = ENVELOPE_MAGIC_1;
  envelope[2] = ENVELOPE_VERSION;
  envelope[3] = method === 'stored' ? 0 : 1;
  new DataView(envelope.buffer).setUint32(4, bytes.length, false);
  envelope.set(body, ENVELOPE_HEADER);
  return { envelope, method, originalBytes: bytes.length, envelopeBytes: envelope.length };
}

/** Unpacks an envelope. Throws on malformed input or if limits are exceeded. */
export async function unpackPayload(
  envelope: Uint8Array,
  maxBytes: number = MAX_INFLATED_BYTES,
): Promise<Uint8Array> {
  if (envelope.length < ENVELOPE_HEADER) throw new Error('Envelope too short');
  if (envelope[0] !== ENVELOPE_MAGIC_0 || envelope[1] !== ENVELOPE_MAGIC_1) {
    throw new Error('Not a Pocket Ferry envelope (bad magic)');
  }
  if (envelope[2] !== ENVELOPE_VERSION) {
    throw new Error(`Unsupported envelope version ${envelope[2]} — update this device first`);
  }
  const declared = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength).getUint32(4, false);
  if (declared > maxBytes) throw new Error(`Declared size ${declared} exceeds limit of ${maxBytes} bytes`);
  const body = envelope.subarray(ENVELOPE_HEADER);
  const method = envelope[3];
  if (method === 0) {
    if (body.length !== declared) throw new Error('Stored envelope length mismatch');
    return body.slice();
  }
  if (method === 1) {
    if (!hasCompressionStreams()) throw new Error('This browser cannot decompress (no DecompressionStream)');
    const out = await streamThrough(
      body,
      new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>,
      Math.min(maxBytes, declared),
    );
    if (out.length !== declared) throw new Error('Decompressed length mismatch');
    return out;
  }
  throw new Error(`Unknown compression method ${method}`);
}

export type SizeVerdict = 'ok' | 'warn' | 'refuse';

/** Classifies an envelope size against the QR transport limits. */
export function qrSizeVerdict(envelopeBytes: number): SizeVerdict {
  if (envelopeBytes > QR_MAX_BYTES) return 'refuse';
  if (envelopeBytes > QR_WARN_BYTES) return 'warn';
  return 'ok';
}
