/**
 * Independent QR frame decoder for verification (no application code used).
 *
 * PNG → RGBA (Python Pillow) → `qr/decode.js` (pixel decoder) → Base45 decode
 * (own implementation below) → Pocket Ferry frame header parse.
 * Reassembles complete sessions, checks SHA-256(envelope)[0..8] == session id,
 * unpacks the "PF" envelope with Node's zlib, and returns the bundle JSON.
 *
 * CLI: node decode-qr-png.mjs <png>... → prints one JSON line per file.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { inflateRawSync } from 'node:zlib';
import decodeQR from 'qr/decode.js';

// 'app' below = the legacy v1 order; 'rfc9285' = the standard order (frame protocol v2).
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

/**
 * VERIFICATION FINDING: the app's Base45 (packages/ferry-transport-qr/src/encoding.ts)
 * writes the MOST significant digit first (n = a·45² + b·45 + c). RFC 9285 Base45
 * writes it LAST (n = c + d·45 + e·45²). `order` selects which reading to use; the
 * proof decodes with 'app' (the wire format actually used) and also reports whether
 * standard RFC 9285 decoding yields a valid frame.
 */
export function base45Decode(text, order = 'app') {
  const out = [];
  for (let i = 0; i < text.length; i += 3) {
    const c = text.slice(i, i + 3).split('').map((ch) => {
      const v = ALPHABET.indexOf(ch);
      if (v < 0) throw new Error(`invalid Base45 character ${JSON.stringify(ch)}`);
      return v;
    });
    if (c.length === 3) {
      const n = order === 'rfc9285' ? c[0] + c[1] * 45 + c[2] * 2025 : c[0] * 2025 + c[1] * 45 + c[2];
      if (n > 0xffff) throw new Error('Base45 value overflow');
      out.push(n >> 8, n & 0xff);
    } else if (c.length === 2) {
      const n = order === 'rfc9285' ? c[0] + c[1] * 45 : c[0] * 45 + c[1];
      if (n > 0xff) throw new Error('Base45 value overflow');
      out.push(n);
    } else throw new Error('dangling Base45 character');
  }
  return Uint8Array.from(out);
}

/** True if standard RFC 9285 decoding of the text gives a valid Pocket Ferry header. */
export function rfc9285Readable(text) {
  try {
    // Correction (run 2): accept any known frame protocol (1 or 2). The first version
    // only accepted protocol 1, so it could never count a v2 frame as readable.
    const raw = base45Decode(text, 'rfc9285');
    return (raw[0] === 1 || raw[0] === 2) && (raw[1] === 1 || raw[1] === 2);
  } catch {
    return false;
  }
}

export function pngToRgba(path) {
  const buf = execFileSync('python', [
    '-c',
    "import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGBA');sys.stdout.buffer.write(im.size[0].to_bytes(4,'big')+im.size[1].to_bytes(4,'big')+im.tobytes())",
    path,
  ], { maxBuffer: 64 * 1024 * 1024 });
  const width = buf.readUInt32BE(0);
  const height = buf.readUInt32BE(4);
  return { width, height, data: new Uint8ClampedArray(buf.subarray(8)) };
}

const hex = (b) => Buffer.from(b).toString('hex');

/** Decodes one PNG file into a parsed frame (or an error record). */
export function decodePng(path) {
  const sha256 = createHash('sha256').update(execFileSync('python', ['-c', "import sys;sys.stdout.buffer.write(open(sys.argv[1],'rb').read())", path])).digest('hex');
  try {
    const img = pngToRgba(path);
    const text = decodeQR(img);
    // Frame protocol v2 = RFC 9285 Base45 text; v1 = legacy (most-significant-digit-first).
    let raw = null;
    let wire = null;
    try {
      const r = base45Decode(text, 'rfc9285');
      if (r[0] === 2) [raw, wire] = [r, 'v2 (RFC 9285 Base45)'];
    } catch {
      // Not valid RFC 9285 text: fall through to the legacy v1 reading.
    }
    if (!raw) {
      const l = base45Decode(text, 'app');
      if (l[0] !== 1) throw new Error(`unknown protocol byte ${l[0]}`);
      [raw, wire] = [l, 'v1 (legacy Base45 order)'];
    }
    const kind = raw[1] === 1 ? 'data' : raw[1] === 2 ? 'static' : `unknown(${raw[1]})`;
    const sessionId = hex(raw.subarray(2, 10));
    const block = raw.subarray(10);
    const dv = new DataView(block.buffer, block.byteOffset, block.byteLength);
    return {
      file: path,
      pngSha256: sha256,
      size: `${img.width}x${img.height}`,
      ok: true,
      protocol: raw[0],
      wire,
      text,
      qrTextLength: text.length,
      rfc9285Readable: rfc9285Readable(text),
      kind,
      sessionId,
      blockIndex: dv.getUint32(0, false),
      blockTotal: dv.getUint32(4, false),
      chunk: block.subarray(8),
    };
  } catch (e) {
    return { file: path, pngSha256: sha256, ok: false, error: String(e.message ?? e) };
  }
}

/** Reassembles a session from decoded frames and verifies integrity independently. */
export function reassemble(frames) {
  const ok = frames.filter((f) => f.ok);
  const sessions = [...new Set(ok.map((f) => f.sessionId))];
  if (sessions.length !== 1) return { complete: false, reason: `sessions seen: ${sessions.join(',') || 'none'}` };
  const total = ok[0].blockTotal;
  const byIndex = new Map();
  for (const f of ok) if (!byIndex.has(f.blockIndex)) byIndex.set(f.blockIndex, f);
  const missing = [];
  for (let i = 0; i < total; i++) if (!byIndex.has(i)) missing.push(i);
  if (missing.length) return { complete: false, sessionId: sessions[0], total, have: byIndex.size, missing };
  const envelope = Buffer.concat([...Array(total).keys()].map((i) => Buffer.from(byIndex.get(i).chunk)));
  const digest = createHash('sha256').update(envelope).digest('hex');
  const integrity = digest.slice(0, 16) === sessions[0];
  if (envelope[0] !== 0x50 || envelope[1] !== 0x46) return { complete: false, reason: 'no PF envelope magic' };
  const method = envelope[3];
  const declared = envelope.readUInt32BE(4);
  const body = envelope.subarray(8);
  const bytes = method === 1 ? inflateRawSync(body) : body;
  const bundle = JSON.parse(bytes.toString('utf8'));
  return {
    complete: true,
    sessionId: sessions[0],
    total,
    framesUsed: [...byIndex.values()].map((f) => f.file),
    envelopeBytes: envelope.length,
    envelopeSha256: digest,
    integritySha256PrefixMatchesSessionId: integrity,
    compression: method === 1 ? 'deflate-raw' : 'stored',
    declaredLength: declared,
    inflatedLength: bytes.length,
    bundle,
  };
}

if (process.argv[1] && process.argv[1].endsWith('decode-qr-png.mjs')) {
  for (const p of process.argv.slice(2)) {
    const r = decodePng(p);
    console.log(JSON.stringify({ ...r, chunk: r.chunk ? `${r.chunk.length} bytes` : undefined }));
  }
}
