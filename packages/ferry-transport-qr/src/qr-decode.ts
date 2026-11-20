/**
 * QR decoding (Opus implementation, replaces the Spec 1 stub decoder).
 *
 * Default path: the pure-JS decoder from the `qr` package (`qr/decode.js`).
 * It ships inside the app bundle, so it works offline with no WASM download.
 * Optional fast path: the native `BarcodeDetector` API where the browser
 * provides it (Chromium on Android/macOS). Both return exact frame text.
 *
 * Deviation from ARCHITECTURE.md (documented in docs/OPUS-IMPLEMENTATION-REPORT.md):
 * zxing-wasm is not installed in this repository; the planning doc lists the
 * `qr` pure-JS decoder as the fallback, and we promote it to the default
 * because it needs no self-hosted WASM to be precached.
 */

import decodeQR from 'qr/decode.js';

export type DecoderResult =
  | { ok: true; text: string }
  | { ok: false; reason: string };

/** Minimal image shape accepted by decoders (structurally matches DOM ImageData). */
export interface DecodableImage {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

export interface QRDecoder {
  readonly name: string;
  decodeImage(image: DecodableImage): Promise<DecoderResult>;
  isAvailable(): boolean;
}

/** Pure-JS decoder (`qr/decode.js`). Always available. */
export class PureJsDecoder implements QRDecoder {
  readonly name = 'qr-js';

  async decodeImage(image: DecodableImage): Promise<DecoderResult> {
    return this.decodeImageSync(image);
  }

  decodeImageSync(image: DecodableImage): DecoderResult {
    try {
      const text = decodeQR({ width: image.width, height: image.height, data: image.data });
      return { ok: true, text };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  }

  isAvailable(): boolean {
    return true;
  }
}

interface NativeDetector {
  detect(source: unknown): Promise<Array<{ rawValue: string }>>;
}

/** Native `BarcodeDetector` wrapper (browser-only, optional fast path). */
export class NativeBarcodeDecoder implements QRDecoder {
  readonly name = 'native-barcode-detector';
  private detector: NativeDetector | null = null;

  isAvailable(): boolean {
    return typeof globalThis !== 'undefined' && 'BarcodeDetector' in globalThis;
  }

  async decodeImage(image: DecodableImage): Promise<DecoderResult> {
    if (!this.isAvailable()) return { ok: false, reason: 'BarcodeDetector not available' };
    try {
      if (!this.detector) {
        const Ctor = (globalThis as unknown as { BarcodeDetector: new (o: unknown) => NativeDetector })
          .BarcodeDetector;
        this.detector = new Ctor({ formats: ['qr_code'] });
      }
      const ImageDataCtor = (globalThis as unknown as { ImageData?: new (d: Uint8ClampedArray, w: number, h: number) => unknown }).ImageData;
      const src = ImageDataCtor
        ? new ImageDataCtor(new Uint8ClampedArray(image.data), image.width, image.height)
        : image;
      const found = await this.detector.detect(src);
      const first = found[0];
      if (!first) return { ok: false, reason: 'No QR code found' };
      return { ok: true, text: first.rawValue };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  }
}

/**
 * Returns the default decoder. `preferNative` opts into the native fast path
 * when present; the pure-JS decoder is the guaranteed default.
 */
export function getDecoder(preferNative = false): QRDecoder {
  if (preferNative) {
    const native = new NativeBarcodeDecoder();
    if (native.isAvailable()) return native;
  }
  return new PureJsDecoder();
}

/**
 * Kept for backward compatibility with Spec 1 tests: a decoder that never
 * decodes. Not used by any application code.
 */
export class StubDecoder implements QRDecoder {
  readonly name = 'stub';
  async decodeImage(image: DecodableImage): Promise<DecoderResult> {
    void image;
    return { ok: false, reason: 'StubDecoder: does not decode pixels' };
  }
  isAvailable(): boolean {
    return false;
  }
}

/**
 * Text-level shortcut kept for Spec 1 text pipeline tests. Real flows decode
 * pixels via `PureJsDecoder` / `NativeBarcodeDecoder`.
 */
export function decodeFrameText(text: string): DecoderResult {
  return { ok: true, text };
}
