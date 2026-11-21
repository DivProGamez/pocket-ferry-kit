/**
 * ferry-transport-qr public API barrel.
 */

// Encoding
export { base45Encode, base45Decode, base45EncodeLegacy, base45DecodeLegacy, base64Encode, base64Decode, frameEncode, frameDecode } from './encoding.js';
export type { FrameEncoding } from './encoding.js';

// Session
export { computeSessionId, sessionIdsEqual, sessionIdToHex } from './session.js';
export type { SessionId } from './session.js';

// Integrity
export { verifyIntegrity, sha256 } from './integrity.js';

// Frame
export {
  encodeFrame,
  encodeFrameRaw,
  decodeFrame,
  decodeFrameRaw,
  PROTOCOL_BYTE,
  PROTOCOL_V1,
  PROTOCOL_V2,
  CURRENT_PROTOCOL,
  MAX_KNOWN_PROTOCOL,
  FRAME_KIND_DATA,
  FRAME_KIND_STATIC,
  HEADER_SIZE,
} from './frame.js';
export type { Frame, FrameHeader, FrameKind, FrameProtocol, FrameDecodeResult, FrameDecodeErrorCode } from './frame.js';

// Fountain
export { createFountainEncoder, createFountainDecoder, DEFAULT_BLOCK_SIZE, splitIntoChunks } from './fountain.js';
export type { FountainEncoder, FountainDecoder } from './fountain.js';

// QR encode
export { encodeToMatrix, qrVersionOf, rasteriseMatrix, drawMatrixToCanvas } from './qr-encode.js';
export type { QRMatrix, ErrorCorrectionLevel, RasterImage } from './qr-encode.js';

// QR decode
export { getDecoder, PureJsDecoder, NativeBarcodeDecoder, StubDecoder, decodeFrameText } from './qr-decode.js';
export type { QRDecoder, DecoderResult, DecodableImage } from './qr-decode.js';

// Payload envelope (compression + limits) — Opus
export {
  packPayload,
  unpackPayload,
  qrSizeVerdict,
  QR_WARN_BYTES,
  QR_MAX_BYTES,
  MAX_INFLATED_BYTES,
} from './payload.js';
export type { PackResult, CompressionMethod, SizeVerdict } from './payload.js';

// Sender
export { createSender, PROFILE_FAST, PROFILE_CAREFUL } from './sender.js';
export type { Sender, SenderProfile, SenderState } from './sender.js';

// Receiver
export { createReceiver, MAX_FRAME_TEXT, MAX_SOURCE_BLOCKS } from './receiver.js';
export type { Receiver, ReceiverStatus, AddFrameResult, ReceiverStats } from './receiver.js';
