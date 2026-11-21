/**
 * QR transfer in the browser (Opus): sender playback, camera scanning,
 * image / file / pasted-text fallbacks and truthful milestones.
 *
 * Milestones are kept distinct and are never implied by one another:
 *   displayed (sender showed frames) · received (all blocks) · verified
 *   (SHA-256 matches the session id) · applied (import transaction committed).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createReceiver,
  createSender,
  drawMatrixToCanvas,
  encodeToMatrix,
  getDecoder,
  packPayload,
  PROFILE_CAREFUL,
  PROFILE_FAST,
  qrVersionOf,
  rasteriseMatrix,
  unpackPayload,
} from '@pocket-ferry/ferry-transport-qr';
import type { PackResult, QRDecoder, ReceiverStatus, Sender, SenderProfile } from '@pocket-ferry/ferry-transport-qr';
import type { Ferry, FullImportReport, HelloMessage, TransferRecord } from '@pocket-ferry/ferry-core';

export type ProfileName = 'fast' | 'careful';
export const profileOf = (p: ProfileName): SenderProfile => (p === 'careful' ? PROFILE_CAREFUL : PROFILE_FAST);

// ─── QR canvas ───────────────────────────────────────────────────────────────

/** Draws one QR code, crisp (integer pixels per module), high contrast, no overlay. */
export function QRCanvas({ text, label, maxPx = 520, canvasRef }: { text: string; label: string; maxPx?: number; canvasRef?: React.RefObject<HTMLCanvasElement> | undefined }) {
  const local = useRef<HTMLCanvasElement>(null);
  const ref = canvasRef ?? local;
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !text) return;
    try {
      const m = encodeToMatrix(text, 'M');
      const total = m.length + 8;
      const per = Math.max(2, Math.floor((maxPx * Math.min(2, globalThis.devicePixelRatio || 1)) / total));
      const px = per * total;
      if (c.width !== px) {
        c.width = px;
        c.height = px;
      }
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        drawMatrixToCanvas(ctx, m, px, 4);
      }
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [text, maxPx, ref]);
  return (
    <div className="pf-qr-frame">
      <span className="pf-qr-corners" aria-hidden />
      <div className="pf-qr-stage">
        <canvas ref={ref} className="pf-qr-canvas" role="img" aria-label={label} data-testid="qr-canvas" style={{ maxWidth: maxPx }} />
      </div>
      {error ? <p className="pf-error-text">QR could not be drawn: {error}</p> : null}
    </div>
  );
}

// ─── Outgoing package ────────────────────────────────────────────────────────

export interface OutgoingPackage {
  bundleBytes: Uint8Array;
  packed: PackResult;
  eventCount: number;
  peer: HelloMessage | null;
  blocks: number;
  qrVersion: number;
}

export async function prepareOutgoing(bundleBytes: Uint8Array, eventCount: number, peer: HelloMessage | null, profile: ProfileName): Promise<OutgoingPackage> {
  const packed = await packPayload(bundleBytes);
  const sender = await createSender(packed.envelope, profileOf(profile));
  const first = await sender.nextFrame();
  return {
    bundleBytes,
    packed,
    eventCount,
    peer,
    blocks: sender.getState().sourceBlockCount,
    qrVersion: qrVersionOf(encodeToMatrix(first, 'M')),
  };
}

/** Animated sender: real frames on a timer, explicit start, pause/resume. */
export function useQrPlayer(envelope: Uint8Array | null, profile: ProfileName) {
  const [sender, setSender] = useState<Sender | null>(null);
  const [frame, setFrame] = useState('');
  const [playing, setPlaying] = useState(false);
  const [framesShown, setFramesShown] = useState(0);
  const [sessionId, setSessionId] = useState('');
  const [blocks, setBlocks] = useState(0);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSender(null);
    setFramesShown(0);
    setPlaying(false);
    startedAt.current = null;
    if (!envelope) return;
    void createSender(envelope, profileOf(profile)).then(async (s) => {
      if (cancelled) return;
      const first = await s.nextFrame();
      setSender(s);
      setFrame(first);
      setSessionId(s.getState().sessionIdHex);
      setBlocks(s.getState().sourceBlockCount);
    });
    return () => {
      cancelled = true;
    };
  }, [envelope, profile]);

  useEffect(() => {
    if (!playing || !sender) return;
    if (startedAt.current === null) startedAt.current = performance.now();
    setFramesShown((n) => (n === 0 ? 1 : n));
    const iv = setInterval(() => {
      void sender.nextFrame().then((t) => {
        setFrame(t);
        setFramesShown((n) => n + 1);
      });
    }, profileOf(profile).frameIntervalMs);
    return () => clearInterval(iv);
  }, [playing, sender, profile]);

  return {
    ready: !!sender,
    frame,
    playing,
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    framesShown,
    sessionId,
    blocks,
    elapsedMs: () => (startedAt.current === null ? 0 : performance.now() - startedAt.current),
    /** Static single-frame payloads need no animation. */
    isStatic: blocks === 1,
  };
}

// ─── Incoming ────────────────────────────────────────────────────────────────

export type IncomingPhase =
  | { kind: 'idle' }
  | { kind: 'receiving'; blocksUnique: number; blocksNeeded: number; framesTotal: number; sessionId: string }
  | { kind: 'verifying'; sessionId: string }
  | { kind: 'applying'; sessionId: string }
  | { kind: 'hello'; hello: HelloMessage; unsent: number }
  | { kind: 'imported'; report: FullImportReport; record: TransferRecord; summary: string[] }
  | { kind: 'error'; message: string; detail?: string | undefined };

export interface IncomingStats {
  framesSeen: number;
  framesRejected: number;
  lastNewBlockAt: number | null;
  startedAt: number | null;
  /** Frames from a newer frame protocol this build cannot read. */
  framesNewerProtocol: number;
  newestProtocol: number;
  /** Frames read in the legacy v1 format (made by an older build). */
  framesLegacyV1: number;
}

/**
 * Feeds decoded frame text into a receiver and finishes the job: verify →
 * unpack (bounded) → hello or bundle → import (atomic) → history record.
 */
export function useIncoming<S>(
  ferry: Ferry<S>,
  transport: TransferRecord['transport'],
  describe: (bytes: Uint8Array) => string[],
) {
  const receiver = useMemo(() => createReceiver('base45'), []);
  const [phase, setPhase] = useState<IncomingPhase>({ kind: 'idle' });
  const stats = useRef<IncomingStats>({ framesSeen: 0, framesRejected: 0, lastNewBlockAt: null, startedAt: null, framesNewerProtocol: 0, newestProtocol: 0, framesLegacyV1: 0 });
  const [, force] = useState(0);
  const busy = useRef(false);
  const transportRef = useRef(transport);
  transportRef.current = transport;

  const reset = useCallback(() => {
    receiver.reset();
    stats.current = { framesSeen: 0, framesRejected: 0, lastNewBlockAt: null, startedAt: null, framesNewerProtocol: 0, newestProtocol: 0, framesLegacyV1: 0 };
    busy.current = false;
    setPhase({ kind: 'idle' });
  }, [receiver]);

  const finish = useCallback(
    async (status: Extract<ReceiverStatus, { kind: 'complete' }>, framesDecoded: number) => {
      const startedAt = stats.current.startedAt ?? performance.now();
      const startedIso = new Date(Date.now() - (performance.now() - startedAt)).toISOString();
      setPhase({ kind: 'verifying', sessionId: status.sessionIdHex });
      let bytes: Uint8Array;
      try {
        bytes = await unpackPayload(status.payload);
      } catch (e) {
        setPhase({ kind: 'error', message: 'The received data could not be unpacked.', detail: (e as Error).message });
        return;
      }
      const inspected = ferry.inspect(bytes);
      if (inspected.kind === 'hello') {
        try {
          await ferry.notePeerHello(inspected.hello);
          setPhase({ kind: 'hello', hello: inspected.hello, unsent: ferry.unsentTo(inspected.hello.replicaId) });
        } catch (e) {
          setPhase({ kind: 'error', message: (e as Error).message });
        }
        return;
      }
      if (inspected.kind !== 'bundle') {
        setPhase({ kind: 'error', message: 'This QR is not Pocket Ferry data.', detail: inspected.reason });
        return;
      }
      setPhase({ kind: 'applying', sessionId: status.sessionIdHex });
      const summary = describe(bytes);
      let report: FullImportReport;
      try {
        report = await ferry.import(bytes);
      } catch (e) {
        setPhase({ kind: 'error', message: 'Saving to this device failed. Nothing was imported.', detail: (e as Error).message });
        return;
      }
      const endedAt = performance.now();
      const record = await ferry.recordTransfer({
        direction: 'received',
        status: report.refusedReason ? 'rejected' : report.pending > 0 ? 'partial' : 'completed',
        transport: transportRef.current,
        payloadKind: 'bundle',
        startedAt: startedIso,
        endedAt: new Date().toISOString(),
        durationMs: Math.round(endedAt - startedAt),
        peerReplica: report.fromReplica || undefined,
        sessionId: status.sessionIdHex,
        rawBytes: bytes.length,
        envelopeBytes: status.payload.length,
        framesDecoded,
        eventCount: report.eventCount,
        summary: summary.slice(0, 12),
        report: { ...report, newConflicts: report.newConflicts.length },
        error: report.refusedReason,
      });
      setPhase({ kind: 'imported', report, record, summary });
    },
    [ferry, describe],
  );

  /** Accepts one decoded QR text. Returns true if it was a new block. */
  const feed = useCallback(
    async (text: string): Promise<boolean> => {
      if (busy.current) return false;
      const s = stats.current;
      if (s.startedAt === null) s.startedAt = performance.now();
      s.framesSeen++;
      const r = await receiver.addFrame(text);
      if (r.frame === 'rejected') s.framesRejected++;
      const rs = receiver.getStats();
      s.framesNewerProtocol = rs.framesNewerProtocol;
      s.newestProtocol = rs.newestProtocolSeen;
      s.framesLegacyV1 = rs.framesLegacyV1;
      const st = r.status;
      if (r.frame === 'new-block') s.lastNewBlockAt = performance.now();
      if (st.kind === 'receiving') {
        setPhase({ kind: 'receiving', blocksUnique: st.blocksUnique, blocksNeeded: st.blocksNeeded, framesTotal: st.framesTotal, sessionId: st.sessionIdHex });
      } else if (st.kind === 'complete') {
        busy.current = true;
        await finish(st, receiver.getStats().framesAccepted);
      } else if (st.kind === 'error') {
        busy.current = true;
        setPhase({ kind: 'error', message: 'Integrity check failed — the data was discarded and nothing was imported.', detail: st.reason });
      }
      force((n) => n + 1);
      return r.frame === 'new-block';
    },
    [receiver, finish],
  );

  /** Imports a whole file: a .ferry envelope or a raw bundle/hello JSON. */
  const importFile = useCallback(
    async (file: File) => {
      reset();
      busy.current = true;
      const t0 = performance.now();
      stats.current.startedAt = t0;
      const buf = new Uint8Array(await file.arrayBuffer());
      if (buf.length > 4 * 1024 * 1024) {
        setPhase({ kind: 'error', message: 'That file is larger than 4 MB and was not opened.' });
        return;
      }
      let bytes: Uint8Array = buf;
      if (buf[0] === 0x50 && buf[1] === 0x46) {
        try {
          bytes = await unpackPayload(buf);
        } catch (e) {
          setPhase({ kind: 'error', message: 'The file is damaged or not Pocket Ferry data.', detail: (e as Error).message });
          return;
        }
      }
      transportRef.current = 'file';
      await finish({ kind: 'complete', payload: (await packPayload(bytes)).envelope, sessionIdHex: 'file' }, 0);
    },
    [finish, reset],
  );

  return { phase, feed, reset, stats: stats.current, importFile };
}

// ─── Camera ──────────────────────────────────────────────────────────────────

export type CameraState =
  | { kind: 'off' }
  | { kind: 'starting' }
  | { kind: 'on'; stream: MediaStream; label: string }
  | { kind: 'error'; reason: 'insecure' | 'unsupported' | 'denied' | 'not-found' | 'busy' | 'other'; message: string };

export function cameraSupport(): 'ok' | 'insecure' | 'unsupported' {
  if (typeof window === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  return 'ok';
}

export function useCamera(facing: 'environment' | 'user' = 'environment') {
  const [state, setState] = useState<CameraState>({ kind: 'off' });
  const streamRef = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setState({ kind: 'off' });
  }, []);

  const start = useCallback(async () => {
    const support = cameraSupport();
    if (support === 'insecure') {
      setState({ kind: 'error', reason: 'insecure', message: 'The camera only works on a secure (https:// or localhost) page.' });
      return;
    }
    if (support === 'unsupported') {
      setState({ kind: 'error', reason: 'unsupported', message: 'This browser does not offer camera access.' });
      return;
    }
    setState({ kind: 'starting' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setState({ kind: 'on', stream, label: stream.getVideoTracks()[0]?.label ?? 'Camera' });
    } catch (e) {
      const name = (e as DOMException).name;
      const map: Record<string, Extract<CameraState, { kind: 'error' }>> = {
        NotAllowedError: { kind: 'error', reason: 'denied', message: 'Camera permission was denied. Allow it in the site settings (the icon left of the address bar), then try again.' },
        SecurityError: { kind: 'error', reason: 'insecure', message: 'The browser blocked the camera for this page.' },
        NotFoundError: { kind: 'error', reason: 'not-found', message: 'No camera was found on this device.' },
        OverconstrainedError: { kind: 'error', reason: 'not-found', message: 'No suitable camera was found.' },
        NotReadableError: { kind: 'error', reason: 'busy', message: 'The camera is in use by another app or tab. Close it and try again.' },
        AbortError: { kind: 'error', reason: 'busy', message: 'The camera could not start. Try again.' },
      };
      setState(map[name] ?? { kind: 'error', reason: 'other', message: `Camera error: ${(e as Error).message}` });
    }
  }, [facing]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);
  return { state, start, stop };
}

/**
 * Decode loop over a <video> element. Used for both the real camera and the
 * simulated camera (canvas.captureStream) — the same code path.
 */
export function useScanLoop(
  video: React.RefObject<HTMLVideoElement>,
  active: boolean,
  onText: (text: string) => void,
  opts: { dropRate?: number; preferNative?: boolean; intervalMs?: number } = {},
) {
  const { dropRate = 0, preferNative = false, intervalMs = 60 } = opts;
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const dropRef = useRef(dropRate);
  dropRef.current = dropRate;
  const [decodes, setDecodes] = useState({ attempts: 0, hits: 0, dropped: 0, decoder: '' });

  useEffect(() => {
    if (!active) return;
    const decoder: QRDecoder = getDecoder(preferNative);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let stopped = false;
    let timer = 0;
    let last = '';
    let attempts = 0;
    let hits = 0;
    let dropped = 0;
    setDecodes({ attempts: 0, hits: 0, dropped: 0, decoder: decoder.name });

    const tick = async () => {
      if (stopped) return;
      const v = video.current;
      if (v && ctx && v.readyState >= 2 && v.videoWidth > 0) {
        if (Math.random() < dropRef.current) {
          dropped++; // simulated frame loss (demo slider only)
        } else {
          const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
          const w = Math.round(v.videoWidth * scale);
          const h = Math.round(v.videoHeight * scale);
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          ctx.drawImage(v, 0, 0, w, h);
          const img = ctx.getImageData(0, 0, w, h);
          attempts++;
          const res = await decoder.decodeImage(img);
          if (res.ok && res.text !== last) {
            last = res.text;
            hits++;
            onTextRef.current(res.text);
          } else if (res.ok) {
            hits++;
          }
        }
        if ((attempts + dropped) % 5 === 0) setDecodes({ attempts, hits, dropped, decoder: decoder.name });
      }
      timer = window.setTimeout(() => void tick(), intervalMs);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, video, preferNative, intervalMs]);

  return decodes;
}

/** Decodes QR codes from still images (screenshots / photos of frames). */
export async function decodeImageFiles(files: FileList | File[]): Promise<{ texts: string[]; failed: string[] }> {
  const decoder = getDecoder(false);
  const texts: string[] = [];
  const failed: string[] = [];
  for (const file of Array.from(files)) {
    try {
      const bmp = await createImageBitmap(file);
      let ok = false;
      for (const max of [1000, 1600, 640]) {
        const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * scale);
        c.height = Math.round(bmp.height * scale);
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        const res = await decoder.decodeImage(ctx.getImageData(0, 0, c.width, c.height));
        if (res.ok) {
          texts.push(res.text);
          ok = true;
          break;
        }
      }
      if (!ok) failed.push(file.name);
    } catch {
      failed.push(file.name);
    }
  }
  return { texts, failed };
}

export function downloadBytes(bytes: Uint8Array, filename: string, type = 'application/octet-stream'): void {
  const blob = new Blob([bytes as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Real end-to-end self-test of the QR engine (encode → raster → decode). */
export async function qrSelfTest(): Promise<{ ok: boolean; ms: number; detail: string }> {
  const t0 = performance.now();
  try {
    const packed = await packPayload(new TextEncoder().encode(JSON.stringify({ selfTest: true, at: Date.now() })));
    const sender = await createSender(packed.envelope, PROFILE_FAST);
    const text = await sender.nextFrame();
    const m = encodeToMatrix(text, 'M');
    const res = await getDecoder(false).decodeImage(rasteriseMatrix(m, 3, 4));
    const ok = res.ok && res.text === text;
    return { ok, ms: performance.now() - t0, detail: ok ? `QR v${qrVersionOf(m)} encoded and decoded exactly` : 'decode mismatch' };
  } catch (e) {
    return { ok: false, ms: performance.now() - t0, detail: (e as Error).message };
  }
}
