import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  CircleDashed,
  ClipboardPaste,
  FileUp,
  GitCompareArrows,
  Image as ImageIcon,
  Loader2,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import type { Ferry, TransferRecord } from '@pocket-ferry/ferry-core';
import { createSender, packPayload, PROFILE_FAST } from '@pocket-ferry/ferry-transport-qr';
import { Badge, Callout, Card, KeyValues, Progress, formatBytes, formatDuration, shortId, useToast } from '../primitives.js';
import { Link, navigate } from '../router.js';
import { useApp, useReplica } from '../context.js';
import { QRCanvas, decodeImageFiles, useCamera, useIncoming, useScanLoop } from '../transfer.js';
import type { IncomingPhase, IncomingStats } from '../transfer.js';
import { usePersistentState } from '../theme.js';

/** Turns bundle bytes into short human labels using the app's describer. */
export function useDescriber<S>(ferry: Ferry<S>) {
  const app = useApp<S>();
  return useMemo(
    () => (bytes: Uint8Array) => {
      const ins = ferry.inspect(bytes);
      if (ins.kind !== 'bundle') return [];
      return ins.bundle.events.map((e) => app.describeEvent(e, ferry.getState()));
    },
    [ferry, app],
  );
}

type Tab = 'camera' | 'images' | 'file' | 'text';

export function ReceivePage() {
  const { ferry } = useReplica<unknown>();
  const [tab, setTab] = useState<Tab>('camera');
  const transport: TransferRecord['transport'] = tab === 'camera' ? 'qr-camera' : tab === 'images' ? 'qr-image' : tab === 'file' ? 'file' : 'manual-text';
  const describe = useDescriber(ferry);
  const incoming = useIncoming(ferry, transport, describe);
  const [showHello, setShowHello] = useState(false);

  return (
    <div>
      <div className="pf-page-head">
        <div>
          <h1>Receive Data</h1>
          <p>Point this device at the sender’s animated QR. Progress counts real decoded blocks — it can pause, but it never moves on a timer.</p>
        </div>
        <div className="pf-actions">
          <button className="pf-btn pf-btn-secondary" onClick={() => setShowHello((s) => !s)} aria-expanded={showHello}>
            <QrCode size={18} aria-hidden /> {showHello ? 'Hide my hello' : 'Show my hello first'}
          </button>
        </div>
      </div>
      {showHello ? <HelloCard /> : null}
      <div className="pf-split" style={{ marginTop: showHello ? 'var(--sp-5)' : 0 }}>
        <div className="pf-stack">
          <div className="pf-filters" role="tablist" aria-label="Receive from">
            {(
              [
                ['camera', 'From camera', Camera],
                ['images', 'From images', ImageIcon],
                ['file', 'From file', FileUp],
                ['text', 'Paste frame text', ClipboardPaste],
              ] as const
            ).map(([k, label, Icon]) => (
              <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} className="pf-filter" onClick={() => setTab(k)}>
                <Icon size={16} aria-hidden style={{ verticalAlign: '-3px', marginRight: 6 }} />
                {label}
              </button>
            ))}
          </div>
          {tab === 'camera' ? <CameraScanner onText={incoming.feed} paused={incoming.phase.kind !== 'idle' && incoming.phase.kind !== 'receiving'} /> : null}
          {tab === 'images' ? <ImageImport onText={incoming.feed} /> : null}
          {tab === 'file' ? <FileImport onFile={incoming.importFile} /> : null}
          {tab === 'text' ? <TextImport onText={incoming.feed} /> : null}
        </div>
        <IncomingStatus phase={incoming.phase} stats={incoming.stats} onReset={incoming.reset} />
      </div>
    </div>
  );
}

export function HelloCard() {
  const { ferry, status } = useReplica<unknown>();
  const [text, setText] = useState('');
  useEffect(() => {
    let live = true;
    void (async () => {
      const packed = await packPayload(ferry.hello());
      const s = await createSender(packed.envelope, PROFILE_FAST);
      const t = await s.nextFrame();
      if (live) setText(t);
    })();
    return () => {
      live = false;
    };
  }, [ferry, status.eventCount]);
  return (
    <Card title="This device’s hello" icon={QrCode}>
      <div className="pf-split pf-split-even" style={{ alignItems: 'center' }}>
        {text ? <QRCanvas text={text} label="Hello QR code describing what this device already has" maxPx={300} /> : <Loader2 className="pf-muted" />}
        <div className="pf-stack pf-stack-sm">
          <p>
            Let the sender scan this first. It lists what this device already has (device <span className="pf-mono">{shortId(ferry.replicaId)}</span>, {status.eventCount} changes), so the sender only shows what is missing.
          </p>
          <p className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>Contains only ids and counters — no tool or note content.</p>
        </div>
      </div>
    </Card>
  );
}

export function CameraScanner({
  onText,
  paused,
  externalStream,
  dropRate = 0,
}: {
  onText: (t: string) => unknown;
  paused: boolean;
  externalStream?: MediaStream | null;
  dropRate?: number;
}) {
  const [facing] = usePersistentState<'environment' | 'user'>('pfk.camera', 'environment');
  const [preferNative] = usePersistentState<boolean>('pfk.nativeDecoder', false);
  const cam = useCamera(facing);
  const video = useRef<HTMLVideoElement>(null);
  const stream = externalStream ?? (cam.state.kind === 'on' ? cam.state.stream : null);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (stream && v.srcObject !== stream) {
      v.srcObject = stream;
      void v.play().catch(() => undefined);
    }
    if (!stream) v.srcObject = null;
  }, [stream]);

  const decodes = useScanLoop(video, !!stream && !paused, (t) => void onText(t), { dropRate, preferNative });

  return (
    <div className="pf-stack pf-stack-sm">
      <div className="pf-scanner" data-testid="scanner">
        <video ref={video} muted playsInline aria-label={externalStream ? 'Simulated camera view' : 'Camera view'} />
        {stream ? (
          <div className="pf-scanner-guide" aria-hidden>
            <div className="pf-qr-frame">
              <span className="pf-qr-corners" />
            </div>
            {!paused ? <div className="pf-scanline" /> : null}
          </div>
        ) : (
          <div className="pf-scanner-placeholder">
            <div className="pf-stack pf-stack-sm" style={{ alignItems: 'center', maxWidth: 360 }}>
              {cam.state.kind === 'error' ? <CameraOff size={40} aria-hidden /> : <Camera size={40} aria-hidden />}
              {cam.state.kind === 'error' ? (
                <p role="alert">{cam.state.message}</p>
              ) : cam.state.kind === 'starting' ? (
                <p>Waiting for camera permission…</p>
              ) : (
                <p>The camera stays off until you start it. Nothing is recorded or uploaded; frames are decoded on this device.</p>
              )}
              {!externalStream ? (
                <button className="pf-btn pf-btn-primary" onClick={() => void cam.start()} disabled={cam.state.kind === 'starting'} data-testid="start-camera">
                  <Camera size={18} aria-hidden /> {cam.state.kind === 'error' ? 'Try again' : 'Start camera'}
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>
      <div className="pf-scanner-toolbar">
        {cam.state.kind === 'on' && !externalStream ? (
          <button className="pf-btn pf-btn-secondary pf-btn-sm" onClick={cam.stop}>
            <CameraOff size={16} aria-hidden /> Stop camera
          </button>
        ) : null}
        {stream ? (
          <span className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
            Decoder: {decodes.decoder} · {decodes.attempts} frames analysed · {decodes.hits} QR reads
            {dropRate > 0 ? ` · ${decodes.dropped} dropped by the loss slider` : ''}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function ImageImport({ onText }: { onText: (t: string) => Promise<boolean> }) {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card title="Import QR images" icon={ImageIcon}>
      <p className="pf-muted" style={{ marginBottom: 'var(--sp-4)' }}>
        Choose screenshots or photos of the sender’s QR frames. Each image is decoded on this device. You need every distinct frame (the sender shows the count).
      </p>
      <input
        type="file"
        accept="image/*"
        multiple
        className="pf-input"
        aria-label="QR images"
        onChange={async (e) => {
          const files = e.target.files;
          if (!files?.length) return;
          setMsg('Decoding…');
          const { texts, failed } = await decodeImageFiles(files);
          for (const t of texts) await onText(t);
          setMsg(`${texts.length} image(s) decoded${failed.length ? ` · no QR found in: ${failed.join(', ')}` : ''}`);
        }}
      />
      {msg ? <p style={{ marginTop: 'var(--sp-3)' }} role="status">{msg}</p> : null}
    </Card>
  );
}

function FileImport({ onFile }: { onFile: (f: File) => Promise<void> }) {
  return (
    <Card title="Import a .ferry file" icon={FileUp}>
      <p className="pf-muted" style={{ marginBottom: 'var(--sp-4)' }}>
        The fallback when QR is impractical (large first sync). Files are checked exactly like QR transfers; anything malformed is refused whole.
      </p>
      <input type="file" accept=".ferry,application/octet-stream,application/json" className="pf-input" aria-label="Ferry file" onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} />
    </Card>
  );
}

function TextImport({ onText }: { onText: (t: string) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const toast = useToast();
  return (
    <Card title="Paste frame text" icon={ClipboardPaste}>
      <p className="pf-muted" style={{ marginBottom: 'var(--sp-3)' }}>
        For testing and accessibility: paste the decoded text of one or more frames, one per line (for example from another QR reader app).
      </p>
      <textarea className="pf-textarea pf-mono" value={text} onChange={(e) => setText(e.target.value)} aria-label="Frame text, one per line" />
      <div style={{ marginTop: 'var(--sp-3)' }}>
        <button
          className="pf-btn pf-btn-secondary"
          disabled={!text.trim()}
          onClick={async () => {
            let n = 0;
            for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) if (await onText(line)) n++;
            toast({ tone: n ? 'success' : 'warning', title: n ? `${n} new block(s) accepted` : 'No new blocks', body: n ? undefined : 'Lines were duplicates or not valid frames.' });
            setText('');
          }}
        >
          Add frames
        </button>
      </div>
    </Card>
  );
}

export function IncomingStatus({
  phase,
  stats,
  onReset,
  compact,
}: {
  phase: IncomingPhase;
  stats: IncomingStats;
  onReset: () => void;
  compact?: boolean;
}) {
  const app = useApp<unknown>();
  const [, tick] = useState(0);
  useEffect(() => {
    if (phase.kind !== 'receiving') return;
    const iv = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(iv);
  }, [phase.kind]);
  const stalledFor = phase.kind === 'receiving' && stats.lastNewBlockAt ? (performance.now() - stats.lastNewBlockAt) / 1000 : 0;

  const step = (done: boolean, active: boolean, failed = false) => (failed ? 'failed' : done ? 'done' : active ? 'active' : 'todo');
  const received = ['verifying', 'applying', 'hello', 'imported'].includes(phase.kind);
  const verified = ['applying', 'hello', 'imported'].includes(phase.kind);
  const applied = phase.kind === 'imported' && !phase.report.refusedReason;
  const failed = phase.kind === 'error' || (phase.kind === 'imported' && !!phase.report.refusedReason);

  return (
    <div className="pf-stack" aria-live="polite">
      <Card title="Transfer progress" icon={ShieldCheck} action={phase.kind !== 'idle' ? <button className="pf-btn pf-btn-ghost pf-btn-sm" onClick={onReset}><RotateCcw size={16} aria-hidden /> Start over</button> : undefined}>
        {phase.kind === 'receiving' ? (
          <div className="pf-stack pf-stack-sm" style={{ marginBottom: 'var(--sp-4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 650 }}>
              <span>
                {phase.blocksUnique} of {phase.blocksNeeded} blocks
              </span>
              <span className="pf-muted">{phase.framesTotal} frames read</span>
            </div>
            <Progress value={phase.blocksUnique} max={phase.blocksNeeded} label="Unique blocks decoded" />
            <span className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
              Session <span className="pf-mono">{phase.sessionId}</span>
              {stats.framesRejected ? ` · ${stats.framesRejected} unreadable/foreign frames ignored` : ''}
            </span>
          </div>
        ) : null}
        <ol className="pf-milestones">
          <li className="pf-milestone" data-state={step(received, phase.kind === 'receiving', phase.kind === 'error' && !received)}>
            {received ? <CheckCircle2 size={18} aria-hidden /> : phase.kind === 'receiving' ? <Loader2 size={18} aria-hidden /> : <CircleDashed size={18} aria-hidden />}
            Received all blocks
          </li>
          <li className="pf-milestone" data-state={step(verified, phase.kind === 'verifying', phase.kind === 'error')}>
            {verified ? <CheckCircle2 size={18} aria-hidden /> : phase.kind === 'error' ? <XCircle size={18} aria-hidden /> : <CircleDashed size={18} aria-hidden />}
            Integrity check (SHA-256)
          </li>
          <li className="pf-milestone" data-state={step(applied || phase.kind === 'hello', phase.kind === 'applying', failed)}>
            {applied || phase.kind === 'hello' ? <CheckCircle2 size={18} aria-hidden /> : failed ? <XCircle size={18} aria-hidden /> : <CircleDashed size={18} aria-hidden />}
            {phase.kind === 'hello' ? 'Device hello recorded' : 'Applied to this device'}
          </li>
        </ol>
        {phase.kind === 'idle' ? (
          <p className="pf-muted" style={{ marginTop: 'var(--sp-4)', fontSize: 'var(--fs-sm)' }}>
            Waiting for the first QR frame.
          </p>
        ) : null}
        {stats.framesNewerProtocol > 0 ? (
          <div style={{ marginTop: 'var(--sp-4)' }}>
            <Callout tone="warning" title="These QR codes come from a newer Pocket Ferry Kit">
              <p>
                {stats.framesNewerProtocol} frame{stats.framesNewerProtocol === 1 ? '' : 's'} use frame protocol v{stats.newestProtocol}; this device reads v1–v2. Update this device
                (reload the app while online), then scan again. Nothing was imported from those frames.
              </p>
            </Callout>
          </div>
        ) : null}
        {stats.framesLegacyV1 > 0 ? (
          <p className="pf-muted" style={{ marginTop: 'var(--sp-3)', fontSize: 'var(--fs-sm)' }}>
            {stats.framesLegacyV1} frame{stats.framesLegacyV1 === 1 ? '' : 's'} came from an older Pocket Ferry Kit (frame protocol v1) — still supported.
          </p>
        ) : null}
        {stalledFor > 5 ? (
          <div style={{ marginTop: 'var(--sp-4)' }}>
            <Callout tone="warning" title={`No new blocks for ${Math.floor(stalledFor)} s`}>
              <p>Move closer so the code fills the frame, raise the sender’s screen brightness, tilt to remove glare, or ask the sender to switch to the Careful profile.</p>
            </Callout>
          </div>
        ) : null}
      </Card>

      {phase.kind === 'error' ? (
        <Callout tone="danger" title={phase.message}>
          {phase.detail ? <p className="pf-mono">{phase.detail}</p> : null}
          <p>Nothing was imported. Start over and scan again.</p>
        </Callout>
      ) : null}

      {phase.kind === 'hello' ? (
        <Card title="Device ready" icon={Smartphone}>
          <p style={{ marginBottom: 'var(--sp-3)' }}>
            Device <span className="pf-mono">{shortId(phase.hello.replicaId, 8)}</span> told us what it has. It is missing <strong>{phase.unsent}</strong> change{phase.unsent === 1 ? '' : 's'} from this device.
          </p>
          {!compact ? (
            <button className="pf-btn pf-btn-primary" onClick={() => navigate(`/send?peer=${phase.hello.replicaId}`)} disabled={phase.unsent === 0}>
              Send them now <ArrowRight size={18} aria-hidden />
            </button>
          ) : null}
        </Card>
      ) : null}

      {phase.kind === 'imported' ? <ImportResult phase={phase} compact={compact} appName={app.name} /> : null}
    </div>
  );
}

function ImportResult({ phase, compact, appName }: { phase: Extract<IncomingPhase, { kind: 'imported' }>; compact?: boolean | undefined; appName: string }) {
  const { report, record, summary } = phase;
  if (report.refusedReason) {
    return (
      <Callout tone="danger" title="Bundle refused — nothing was stored">
        <p>{report.refusedReason}</p>
      </Callout>
    );
  }
  return (
    <Card className="pf-result" title={report.applied > 0 ? 'Data received and applied' : 'Already up to date'} icon={CheckCircle2}>
      <p style={{ marginBottom: 'var(--sp-4)' }} data-testid="import-summary">
        {report.applied} new change{report.applied === 1 ? '' : 's'} · {report.duplicate} already here · {report.newConflicts.length} conflict{report.newConflicts.length === 1 ? '' : 's'} need{report.newConflicts.length === 1 ? 's' : ''} a decision · {report.pending} waiting for earlier changes
      </p>
      {!compact ? (
        <KeyValues
          rows={[
            { label: 'From device', value: <span className="pf-mono">{shortId(report.fromReplica, 10)}</span> },
            { label: 'Data size', value: `${formatBytes(record.rawBytes)} (${formatBytes(record.envelopeBytes)} on the wire)` },
            { label: 'Time', value: formatDuration(record.durationMs) },
            report.forks ? { label: 'Quarantined', value: <Badge tone="danger">{report.forks} forked event(s)</Badge> } : null,
          ]}
        />
      ) : null}
      {!compact && summary.length > 0 ? (
        <ul className="pf-list" style={{ gap: 4, marginTop: 'var(--sp-4)' }}>
          {summary.slice(0, 6).map((s, i) => (
            <li key={i} className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
              • {s}
            </li>
          ))}
          {summary.length > 6 ? <li className="pf-subtle" style={{ fontSize: 'var(--fs-sm)' }}>…and {summary.length - 6} more</li> : null}
        </ul>
      ) : null}
      {!compact ? (
        <div className="pf-actions" style={{ marginTop: 'var(--sp-5)' }}>
          {report.newConflicts.length > 0 ? (
            <Link to="/conflicts" className="pf-btn pf-btn-primary">
              <GitCompareArrows size={18} aria-hidden /> Review conflicts
            </Link>
          ) : null}
          <Link to={`/history/${record.id}`} className="pf-btn pf-btn-secondary">
            Transfer details
          </Link>
          <Link to="/send" className="pf-btn pf-btn-secondary">
            Send back (swap roles)
          </Link>
          <span className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
            Open {appName} to see the merged data.
          </span>
        </div>
      ) : null}
    </Card>
  );
}
