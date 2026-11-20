/**
 * Real QR encoding (Opus implementation, replaces the Spec 1 stub).
 *
 * Uses the `qr` library (paulmillr/qr, MIT/Apache-2.0, pure JS, already a
 * declared dependency) to produce a genuine QR module matrix, and provides a
 * deterministic rasteriser that turns the matrix into RGBA pixels. The pixel
 * buffer is what the decoder sees in tests — there is no text shortcut.
 */

import encodeQR from 'qr';

export type ErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

/** Row-major module matrix; `true` = dark module. No quiet zone included. */
export type QRMatrix = boolean[][];

const ECC_MAP = {
  L: 'low',
  M: 'medium',
  Q: 'quartile',
  H: 'high',
} as const;

/**
 * Encodes text into a real QR module matrix (no border).
 * Throws if the text exceeds QR capacity for the chosen error-correction level.
 */
export function encodeToMatrix(text: string, ecLevel: ErrorCorrectionLevel = 'M'): QRMatrix {
  // The library requires border >= 1; request 1 and strip it so callers get
  // the bare symbol and control the quiet zone themselves.
  const withBorder = encodeQR(text, 'raw', { ecc: ECC_MAP[ecLevel], border: 1 });
  return withBorder.slice(1, -1).map((row) => row.slice(1, -1));
}

/** QR version (1–40) implied by a borderless matrix size. */
export function qrVersionOf(matrix: QRMatrix): number {
  return (matrix.length - 17) / 4;
}

/** A plain RGBA raster compatible with the DOM `ImageData` shape. */
export interface RasterImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * Rasterises a matrix to RGBA pixels: black modules on white, with a quiet
 * zone of `quietModules` modules (QR spec minimum is 4).
 */
export function rasteriseMatrix(matrix: QRMatrix, scale = 4, quietModules = 4): RasterImage {
  const n = matrix.length;
  const size = (n + quietModules * 2) * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  data.fill(255);
  for (let y = 0; y < n; y++) {
    const row = matrix[y]!;
    for (let x = 0; x < n; x++) {
      if (!row[x]) continue;
      const px0 = (x + quietModules) * scale;
      const py0 = (y + quietModules) * scale;
      for (let dy = 0; dy < scale; dy++) {
        let i = ((py0 + dy) * size + px0) * 4;
        for (let dx = 0; dx < scale; dx++) {
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
          i += 4;
        }
      }
    }
  }
  return { width: size, height: size, data };
}

/**
 * Draws a matrix onto a 2D canvas context, filling `sizePx` square pixels.
 * High-contrast black on white, with a 4-module quiet zone. Nothing is ever
 * drawn over the modules (no logo overlay), so codes stay scannable.
 */
export function drawMatrixToCanvas(
  ctx: {
    fillStyle: string | CanvasGradient | CanvasPattern;
    fillRect(x: number, y: number, w: number, h: number): void;
  },
  matrix: QRMatrix,
  sizePx: number,
  quietModules = 4,
): void {
  const n = matrix.length;
  const total = n + quietModules * 2;
  const module = sizePx / total;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sizePx, sizePx);
  ctx.fillStyle = '#000000';
  for (let y = 0; y < n; y++) {
    const row = matrix[y]!;
    for (let x = 0; x < n; x++) {
      if (!row[x]) continue;
      // Snap to whole pixels to avoid anti-aliased seams between modules.
      const x0 = Math.round((x + quietModules) * module);
      const y0 = Math.round((y + quietModules) * module);
      const x1 = Math.round((x + quietModules + 1) * module);
      const y1 = Math.round((y + quietModules + 1) * module);
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }
}
