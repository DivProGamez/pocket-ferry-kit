import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  Fingerprint,
  Gauge,
  Layers,
  Lightbulb,
  Loader2,
  Package,
  Pause,
  Play,
  QrCode,
  ScanLine,
  Smartphone,
  Square,
  Users,
  WifiOff,
} from 'lucide-react';
import type { HelloMessage } from '@pocket-ferry/ferry-core';
import { qrSizeVerdict, QR_MAX_BYTES, QR_WARN_BYTES } from '@pocket-ferry/ferry-transport-qr';
import { TransferArt } from '../art.js';
import { Badge, Callout, Card, KeyValues, Stepper, formatBytes, formatWhen, shortId, useToast } from '../primitives.js';
import { Link, navigate, useLocation } from '../router.js';
import { useApp, useReplica } from '../context.js';
import { QRCanvas, downloadBytes, prepareOutgoing, profileOf, useIncoming, useQrPlayer } from '../transfer.js';
import type { OutgoingPackage, ProfileName } from '../transfer.js';
import { usePersistentState } from '../theme.js';
import { CameraScanner, useDescriber } from './receive.js';

type Baseline = { kind: 'hello'; hello: HelloMessage | null } | { kind: 'peer'; id: string } | { kind: 'all' };

export function SendPage() {
  const app = useApp<unknown>();
  const { ferry, state } = useReplica<unknown>();
  const { query } = useLocation();
  const toast = useToast();
  const peers = ferry.peers();
  const presetPeer = query.get('peer');
  const [step, setStep] = useState(0);
  const [baseline, setBaseline] = useState<Baseline>(() =>
    presetPeer && peers.some((p) => p.replicaId === presetPeer) ? { kind: 'peer', id: presetPeer } : peers.length ? { kind: 'peer', id: peers[0]!.replicaId } : { kind: 'all' },
  );
  const [defaultProfile] = usePersistentState<ProfileName>('pfk.profile', 'fast');
  const [profile, setProfile] = useState<ProfileName>(defaultProfile);
  const [pkg, setPkg] = useState<OutgoingPackage | null>(null);
  const [preparing, setPreparing] = useState(false);

  const target = useMemo(() => {
    if (baseline.kind === 'all') return { vv: {}, label: 'Everything on this device', hello: null as HelloMessage | null };
    if (baseline.kind === 'hello') return baseline.hello ? { vv: baseline.hello.vv, label: `Device ${shortId(baseline.hello.replicaId)} (scanned just now)`, hello: baseline.hello } : null;
    const p = peers.find((x) => x.replicaId === baseline.id);
    return p ? { vv: p.knownVV, label: `Device ${shortId(p.replicaId)} (last known ${formatWhen(p.lastSeenAt)})`, hello: null } : null;
  }, [baseline, peers]);

  const outgoing = useMemo(() => (target ? ferry.exportFor(target.vv) : null), [ferry, target, ferry.getEvents().length]);
  const descriptions = useMemo(() => (outgoing ? outgoing.events.map((e) => app.describeEvent(e, state)) : []), [outgoing, app, state]);

  const prepare = async (p: ProfileName = profile) => {
    if (!outgoing || !target) return;
    setPreparing(true);
    try {
      setPkg(await prepareOutgoing(outgoing.bytes, outgoing.events.length, target.hello, p));
      setStep(1);
    } catch (e) {
      toast({ tone: 'danger', title: 'Could not prepare the package', body: (e as Error).message });
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div>
      <div className="pf-page-head">
        <div>
          <h1>Send Data</h1>
          <p>Package the changes the other device is missing and show them as animated QR codes. The receiver needs the {app.name} app open on Receive Data.</p>
        </div>
      </div>
      <div className="pf-card pf-card-tight" style={{ marginBottom: 'var(--sp-5)' }}>
        <Stepper steps={['Select', 'Prepare', 'Show QR']} current={step} />
      </div>

      {step === 0 ? (
        <div className="pf-split">
          <Card title="Who is receiving?" icon={Users}>
            <div className="pf-stack pf-stack-sm" role="radiogroup" aria-label="Receiver">
              <label className="pf-choice">
                <input type="radio" name="baseline" checked={baseline.kind === 'hello'} onChange={() => setBaseline({ kind: 'hello', hello: null })} />
                <span>
                  <span className="pf-choice-title" style={{ display: 'block' }}>Scan their hello first (recommended)</span>
                  <span className="pf-choice-desc">Exactly what they lack, nothing more. On their device: Receive Data → Show my hello.</span>
                </span>
              </label>
              {baseline.kind === 'hello' && !baseline.hello ? <HelloScanner onHello={(h) => setBaseline({ kind: 'hello', hello: h })} /> : null}
              {baseline.kind === 'hello' && baseline.hello ? (
                <Callout tone="success" title={`Device ${shortId(baseline.hello.replicaId)} scanned`}>
                  <p>It holds {Object.values(baseline.hello.vv).reduce((a, b) => a + b, 0)} changes. <button className="pf-btn pf-btn-ghost pf-btn-sm" onClick={() => setBaseline({ kind: 'hello', hello: null })}>Scan again</button></p>
                </Callout>
              ) : null}
              {peers.map((p) => (
                <label key={p.replicaId} className="pf-choice">
                  <input type="radio" name="baseline" checked={baseline.kind === 'peer' && baseline.id === p.replicaId} onChange={() => setBaseline({ kind: 'peer', id: p.replicaId })} />
                  <span>
                    <span className="pf-choice-title" style={{ display: 'block' }}>
                      <Smartphone size={15} aria-hidden style={{ verticalAlign: '-2px' }} /> Device <span className="pf-mono">{shortId(p.replicaId)}</span>
                    </span>
                    <span className="pf-choice-desc">
                      Last met {formatWhen(p.lastSeenAt)} · {ferry.unsentTo(p.replicaId)} change(s) it has not seen from us
                    </span>
                  </span>
                </label>
              ))}
              <label className="pf-choice">
                <input type="radio" name="baseline" checked={baseline.kind === 'all'} onChange={() => setBaseline({ kind: 'all' })} />
                <span>
                  <span className="pf-choice-title" style={{ display: 'block' }}>Everything on this device</span>
                  <span className="pf-choice-desc">For a new device or when unsure. Changes it already has are skipped safely on import.</span>
                </span>
              </label>
            </div>
          </Card>

          <Card title="Package summary" icon={Package}>
            {!outgoing || !target ? (
              <p className="pf-muted">Scan the receiver’s hello to see what it needs.</p>
            ) : (
              <div className="pf-stack pf-stack-sm">
                <KeyValues
                  rows={[
                    { icon: Users, label: 'Receiver', value: target.label },
                    { icon: Layers, label: 'Changes to send', value: outgoing.events.length },
                    { icon: FileText, label: 'Uncompressed size', value: formatBytes(outgoing.bytes.length) },
                  ]}
                />
                {outgoing.events.length === 0 ? (
                  <Callout tone="success" title="Nothing to send">
                    <p>As far as this device knows, the receiver already has every change.</p>
                  </Callout>
                ) : (
                  <ul className="pf-list" style={{ gap: 4, maxHeight: 220, overflow: 'auto' }} aria-label="Included changes">
                    {descriptions.slice(0, 40).map((d, i) => (
                      <li key={i} className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
                        • {d}
                      </li>
                    ))}
                    {descriptions.length > 40 ? <li className="pf-subtle">…and {descriptions.length - 40} more</li> : null}
                  </ul>
                )}
                <p className="pf-subtle" style={{ fontSize: 'var(--fs-xs)' }}>
                  Changes travel as a causal history, so you choose the receiver rather than individual records — the kit includes exactly what it lacks.
                </p>
                <button className="pf-btn pf-btn-primary pf-btn-lg pf-btn-block" disabled={outgoing.events.length === 0 || preparing} onClick={() => void prepare()} data-testid="prepare-transfer">
                  {preparing ? <Loader2 size={18} aria-hidden /> : null} Prepare transfer <ArrowRight size={18} aria-hidden />
                </button>
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {step === 1 && pkg ? (
        <PrepareStep
          pkg={pkg}
          profile={profile}
          onProfile={(p) => {
            setProfile(p);
            void prepare(p);
          }}
          onBack={() => setStep(0)}
          onNext={() => setStep(2)}
        />
      ) : null}
      {step === 2 && pkg ? <PlayStep pkg={pkg} profile={profile} onBack={() => setStep(1)} /> : null}
    </div>
  );
}

function HelloScanner({ onHello }: { onHello: (h: HelloMessage) => void }) {
  const { ferry } = useReplica<unknown>();
  const describe = useDescriber(ferry);
  const inc = useIncoming(ferry, 'qr-camera', describe);
  useEffect(() => {
    if (inc.phase.kind === 'hello') onHello(inc.phase.hello);
  }, [inc.phase, onHello]);
  return (
    <div className="pf-stack pf-stack-sm">
      <CameraScanner onText={inc.feed} paused={inc.phase.kind === 'hello'} />
      {inc.phase.kind === 'error' ? <Callout tone="danger" title={inc.phase.message} /> : null}
      {inc.phase.kind === 'imported' ? <Callout tone="warning" title="That was a data bundle, not a hello — it was imported. Scan the receiver’s hello." /> : null}
    </div>
  );
}

function PrepareStep({ pkg, profile, onProfile, onBack, onNext }: { pkg: OutgoingPackage; profile: ProfileName; onProfile: (p: ProfileName) => void; onBack: () => void; onNext: () => void }) {
  const verdict = qrSizeVerdict(pkg.packed.envelopeBytes);
  const cycleMs = pkg.blocks * profileOf(profile).frameIntervalMs;
  return (
    <div className="pf-split">
      <Card title="Package details" icon={Package}>
        <KeyValues
          rows={[
            { icon: Layers, label: 'Changes', value: pkg.eventCount },
            { icon: FileText, label: 'Size', value: `${formatBytes(pkg.packed.originalBytes)} → ${formatBytes(pkg.packed.envelopeBytes)} (${pkg.packed.method === 'deflate-raw' ? 'compressed' : 'stored — already compact'})` },
            { icon: QrCode, label: 'QR frames per cycle', value: pkg.blocks },
            { icon: QrCode, label: 'QR version', value: `v${pkg.qrVersion} · error correction M` },
            { icon: Gauge, label: 'One full cycle', value: `${(cycleMs / 1000).toFixed(1)} s at ${Math.round(1000 / profileOf(profile).frameIntervalMs)} frames/s` },
            { icon: Fingerprint, label: 'Integrity', value: 'SHA-256 of the package, checked by the receiver' },
            { icon: WifiOff, label: 'Network', value: 'Not used' },
          ]}
        />
      </Card>
      <div className="pf-stack">
        <Card title="Transfer profile" icon={Gauge}>
          <div className="pf-stack pf-stack-sm" role="radiogroup" aria-label="Profile">
            {(['fast', 'careful'] as ProfileName[]).map((p) => (
              <label key={p} className="pf-choice">
                <input type="radio" name="profile" checked={profile === p} onChange={() => onProfile(p)} />
                <span>
                  <span className="pf-choice-title" style={{ display: 'block' }}>{p === 'fast' ? 'Fast' : 'Careful'}</span>
                  <span className="pf-choice-desc">
                    {p === 'fast' ? '200-byte blocks, 10 frames/s. Best for good light and steady hands.' : '100-byte blocks (simpler QR), 5 frames/s. For older phones, glare or distance.'}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p className="pf-subtle" style={{ fontSize: 'var(--fs-xs)', marginTop: 'var(--sp-3)' }}>Profile values are provisional until real-camera Kill Test B measurements exist.</p>
        </Card>
        {verdict === 'refuse' ? (
          <Callout tone="danger" title="Too large for QR">
            <p>Packages above {formatBytes(QR_MAX_BYTES)} are not sent over QR. Save it as a file and move it another way.</p>
          </Callout>
        ) : verdict === 'warn' ? (
          <Callout tone="warning" title="Large package">
            <p>Above {formatBytes(QR_WARN_BYTES)} the transfer may take minutes. A file may be quicker.</p>
          </Callout>
        ) : null}
        <div className="pf-actions">
          <button className="pf-btn pf-btn-secondary" onClick={onBack}>
            <ArrowLeft size={18} aria-hidden /> Back
          </button>
          <button className="pf-btn pf-btn-secondary" onClick={() => downloadBytes(pkg.packed.envelope, `pocket-ferry-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.ferry`)}>
            <Download size={18} aria-hidden /> Save as file
          </button>
          <button className="pf-btn pf-btn-primary" onClick={onNext} disabled={verdict === 'refuse'} data-testid="show-qr">
            Show QR codes <ArrowRight size={18} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

export function PlayStep({ pkg, profile, onBack, canvasRef }: { pkg: OutgoingPackage; profile: ProfileName; onBack?: () => void; canvasRef?: React.RefObject<HTMLCanvasElement> }) {
  const { ferry } = useReplica<unknown>();
  const player = useQrPlayer(pkg.packed.envelope, profile);
  const recorded = useRef(false);
  const info = useRef({ framesShown: 0, elapsed: 0, sessionId: '', blocks: 0 });
  info.current = { framesShown: player.framesShown, elapsed: player.elapsedMs(), sessionId: player.sessionId, blocks: player.blocks };

  // Record a truthful "displayed" entry when the user stops or leaves.
  const record = (status: 'displayed' | 'cancelled') => {
    if (recorded.current || info.current.framesShown === 0) return;
    recorded.current = true;
    const now = Date.now();
    void ferry.recordTransfer({
      direction: 'sent',
      status,
      transport: canvasRef ? 'qr-simulated' : 'qr-camera',
      payloadKind: 'bundle',
      startedAt: new Date(now - info.current.elapsed).toISOString(),
      endedAt: new Date(now).toISOString(),
      durationMs: Math.round(info.current.elapsed),
      peerReplica: pkg.peer?.replicaId,
      sessionId: info.current.sessionId,
      rawBytes: pkg.packed.originalBytes,
      envelopeBytes: pkg.packed.envelopeBytes,
      compression: pkg.packed.method,
      framesShown: info.current.framesShown,
      blocksNeeded: info.current.blocks,
      eventCount: pkg.eventCount,
    });
  };
  // Runs once on unmount: record what was actually displayed.
  useEffect(() => () => record('displayed'), []);

  const cycles = player.blocks > 0 ? Math.floor(player.framesShown / player.blocks) : 0;
  const frameNo = player.blocks > 0 && player.framesShown > 0 ? ((player.framesShown - 1) % player.blocks) + 1 : 0;
  return (
    <div className="pf-split">
      <Card className="pf-qr-card">
        <div style={{ display: 'grid', placeItems: 'center' }}>
          {player.ready ? (
            <QRCanvas text={player.frame} label={`Animated QR code, frame ${frameNo} of ${player.blocks}`} canvasRef={canvasRef} />
          ) : (
            <Loader2 aria-label="Preparing frames" />
          )}
        </div>
        <p className="pf-muted" style={{ textAlign: 'center', marginTop: 'var(--sp-3)' }}>
          Scan with another device running Pocket Ferry Kit ({profile === 'fast' ? 'Fast' : 'Careful'} profile)
        </p>
        <div className="pf-actions" style={{ justifyContent: 'center', marginTop: 'var(--sp-4)' }}>
          {!player.playing ? (
            <button className="pf-btn pf-btn-primary pf-btn-lg" onClick={player.play} disabled={!player.ready} data-testid="start-transfer">
              <Play size={18} aria-hidden /> {player.framesShown ? 'Resume' : player.isStatic ? 'Show code' : 'Start transfer'}
            </button>
          ) : (
            <button className="pf-btn pf-btn-secondary pf-btn-lg" onClick={player.pause}>
              <Pause size={18} aria-hidden /> Pause
            </button>
          )}
          {onBack ? (
            <button
              className="pf-btn pf-btn-secondary pf-btn-lg"
              onClick={() => {
                player.pause();
                record('displayed');
                onBack();
              }}
            >
              <Square size={16} aria-hidden /> Stop
            </button>
          ) : null}
        </div>
      </Card>
      <div className="pf-stack">
        <Card title="Live transfer" icon={QrCode} action={<Badge tone={player.playing ? 'accent' : 'neutral'}>{player.playing ? 'Showing frames' : player.framesShown ? 'Paused' : 'Not started'}</Badge>}>
          <KeyValues
            rows={[
              { label: 'Frame', value: player.framesShown ? `${frameNo} of ${player.blocks}` : `— of ${player.blocks}` },
              { label: 'Frames shown', value: player.framesShown },
              { label: 'Full cycles', value: cycles },
              { label: 'Changes', value: pkg.eventCount },
              { label: 'Size', value: formatBytes(pkg.packed.envelopeBytes) },
              { label: 'Session', value: <span className="pf-mono">{player.sessionId}</span> },
            ]}
          />
          <p className="pf-muted" style={{ fontSize: 'var(--fs-sm)', marginTop: 'var(--sp-3)' }}>
            The sender cannot see the receiver. Keep showing frames until the receiver says “Applied”; frames loop so missed ones come round again.
          </p>
        </Card>
        <Callout tone="info" icon={Lightbulb} title="For a quick, reliable scan">
          <p>Turn screen brightness up, hold the phone 20–40 cm away so the code fills its frame, and avoid reflections. If progress stalls, go back and pick Careful.</p>
        </Callout>
        {cycles >= 1 ? (
          <Callout tone="success" icon={CheckCircle2} title="Every frame has been shown at least once">
            <p>This only means the frames were displayed — not that they were received. Watch the receiver.</p>
          </Callout>
        ) : null}
      </div>
    </div>
  );
}

export function TransferLanding() {
  const app = useApp<unknown>();
  return (
    <div className="pf-stack">
      <div className="pf-hero" style={{ gridTemplateColumns: '1fr', minHeight: 0 }}>
        <div className="pf-hero-copy" style={{ background: 'none', alignItems: 'center', textAlign: 'center' }}>
          <TransferArt />
          <h1 style={{ fontSize: 'var(--fs-3xl)' }}>QR Transfer</h1>
          <p className="pf-hero-sub">Offline, device to device, face to face</p>
        </div>
      </div>
      <div className="pf-grid pf-grid-2">
        <Card title="How it works" icon={ScanLine}>
          <ul className="pf-milestones">
            {[
              'No internet or pairing — data travels as QR codes on screen',
              `Moves ${app.name} changes, not arbitrary files`,
              'Every package is checked with SHA-256 before anything is saved',
              'Not encrypted: anyone who can see the screen can read it — share in person',
              'Works across phones, tablets and laptops with a camera',
            ].map((t) => (
              <li key={t} className="pf-milestone" data-state="done">
                <CheckCircle2 size={18} aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Get started" icon={Play}>
          <div className="pf-stack pf-stack-sm">
            <Link to="/send" className="pf-btn pf-btn-primary pf-btn-lg">
              <QrCode size={18} aria-hidden /> I’ll show first (send)
            </Link>
            <Link to="/receive" className="pf-btn pf-btn-secondary pf-btn-lg">
              <Camera size={18} aria-hidden /> I’ll scan first (receive)
            </Link>
            <Link to="/receive" className="pf-btn pf-btn-ghost">
              <FileText size={18} aria-hidden /> Use a file instead
            </Link>
          </div>
        </Card>
      </div>
      <button className="pf-btn pf-btn-ghost" onClick={() => navigate('/')} style={{ alignSelf: 'flex-start' }}>
        <ArrowLeft size={18} aria-hidden /> Home
      </button>
    </div>
  );
}
