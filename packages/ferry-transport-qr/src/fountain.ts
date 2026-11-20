/**
 * Fountain code codec interface and luby-transform adapter.
 *
 * The interface abstracts the fountain library so it can be swapped
 * (e.g. to plain numbered chunks as a fallback) without touching the
 * sender or receiver.
 *
 * luby-transform (v0.3.0) wraps pako for compression and provides
 * per-block checksums. It is used behind this interface.
 *
 * NOTE: luby-transform's exact API depends on the installed version.
 * This adapter may need adjustment after `npm install` resolves the
 * actual module shape. The interface contract is what matters for Spec 1.
 *
 * TODO(opus): Verify luby-transform API after install; adjust adapter
 * if the module shape differs from what is expected here.
 */

// ─── Interface ───────────────────────────────────────────────────────────────

export interface FountainEncoder {
  /** Returns the next fountain code block. Loops indefinitely (rateless). */
  nextBlock(): Uint8Array;
  /** Number of source blocks (k). The receiver needs at least k unique blocks. */
  sourceBlockCount: number;
}

export interface FountainDecoder {
  /**
   * Adds a received block.
   * Returns 'done' when enough blocks have been received to reconstruct.
   * Returns 'incomplete' if more blocks are needed.
   * Returns 'error' on a corrupt or unrecognised block.
   */
  addBlock(block: Uint8Array): 'done' | 'incomplete' | 'error';
  /**
   * Returns the reconstructed payload, or null if not yet complete.
   * Only valid after addBlock returns 'done'.
   */
  result(): Uint8Array | null;
  /** Number of distinct source blocks held so far (Opus addition: truthful progress). */
  uniqueCount(): number;
}

// ─── luby-transform adapter ──────────────────────────────────────────────────

/**
 * Maximum block data size in bytes (payload bytes per QR frame).
 * This is a placeholder; actual value comes from kill-test measurements.
 * QR alphanumeric mode: version 10 ≈ 274 chars; Base45 gives ~200 raw bytes.
 */
export const DEFAULT_BLOCK_SIZE = 200;

/**
 * Creates a fountain encoder for the given payload.
 *
 * Uses luby-transform under the hood. The library compresses the data
 * internally (via pako). We disable compression at this layer because
 * the payload may already be compressed by a higher layer, or may be
 * incompressible (see fixture R-M, R-L).
 *
 * TODO(opus): Determine whether luby-transform's compression should be
 * disabled or if we should compress before passing to the encoder.
 * The kill-test fixture R-M/R-L will show whether double-compression hurts.
 */
export function createFountainEncoder(
  payload: Uint8Array,
  blockSize = DEFAULT_BLOCK_SIZE,
): FountainEncoder {
  // Dynamic import to avoid crashing if luby-transform has a node-only entry.
  // For Spec 1 we provide a simple chunked fallback that satisfies A1–A5
  // without the fountain library, while the real adapter is stubbed for Opus.
  //
  // TODO(opus): Replace with real luby-transform adapter once WASM/module
  // loading is verified in the Vitest environment.
  return new ChunkedEncoder(payload, blockSize);
}

export function createFountainDecoder(
  sourceBlockCount: number,
): FountainDecoder {
  // TODO(opus): Replace with real luby-transform decoder.
  return new ChunkedDecoder(sourceBlockCount);
}

// ─── Chunked fallback encoder/decoder ────────────────────────────────────────
//
// A simple numbered-chunk implementation that satisfies Kill Test A1–A5
// without the fountain library. This is the stated fallback in ARCHITECTURE.md
// if fountain decoding proves unreliable.
//
// It is NOT rateless: it loops through the chunks in order. The receiver
// tracks which chunks it has received and completes when it has all of them.

class ChunkedEncoder implements FountainEncoder {
  private readonly chunks: Uint8Array[];
  private index = 0;

  constructor(payload: Uint8Array, blockSize: number) {
    this.chunks = splitIntoChunks(payload, blockSize);
    if (this.chunks.length === 0) {
      // Edge case: empty payload
      this.chunks = [new Uint8Array(0)];
    }
  }

  get sourceBlockCount(): number {
    return this.chunks.length;
  }

  nextBlock(): Uint8Array {
    const idx = this.index % this.chunks.length;
    this.index++;
    // Prefix with 4-byte chunk index (big-endian) + 4-byte total count
    const header = new Uint8Array(8);
    const view = new DataView(header.buffer);
    view.setUint32(0, idx, false);
    view.setUint32(4, this.chunks.length, false);
    const data = this.chunks[idx]!;
    const block = new Uint8Array(8 + data.length);
    block.set(header, 0);
    block.set(data, 8);
    return block;
  }
}

class ChunkedDecoder implements FountainDecoder {
  private readonly received: Map<number, Uint8Array> = new Map();
  private readonly totalChunks: number;
  private _result: Uint8Array | null = null;

  constructor(totalChunks: number) {
    this.totalChunks = totalChunks;
  }

  addBlock(block: Uint8Array): 'done' | 'incomplete' | 'error' {
    if (block.length < 8) return 'error';
    const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
    let idx: number;
    let total: number;
    try {
      idx = view.getUint32(0, false);
      total = view.getUint32(4, false);
    } catch {
      return 'error';
    }
    if (total !== this.totalChunks) return 'error';
    if (idx >= total) return 'error';

    // Opus: keep the first copy of each chunk; a repeat never overwrites it.
    // (A forged repeat could otherwise replace good data; the final SHA-256
    // check would still reject the result, but progress would be lost.)
    if (!this.received.has(idx)) this.received.set(idx, block.slice(8));

    if (this.received.size >= this.totalChunks) {
      // Reconstruct
      const parts: Uint8Array[] = [];
      for (let i = 0; i < this.totalChunks; i++) {
        const chunk = this.received.get(i);
        if (!chunk) return 'incomplete';
        parts.push(chunk);
      }
      const totalLen = parts.reduce((s, p) => s + p.length, 0);
      const result = new Uint8Array(totalLen);
      let offset = 0;
      for (const p of parts) {
        result.set(p, offset);
        offset += p.length;
      }
      this._result = result;
      return 'done';
    }
    return 'incomplete';
  }

  result(): Uint8Array | null {
    return this._result;
  }

  uniqueCount(): number {
    return this.received.size;
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function splitIntoChunks(data: Uint8Array, chunkSize: number): Uint8Array[] {
  if (chunkSize <= 0) throw new Error('chunkSize must be positive');
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    chunks.push(data.slice(offset, offset + chunkSize));
  }
  return chunks;
}

export { splitIntoChunks };
