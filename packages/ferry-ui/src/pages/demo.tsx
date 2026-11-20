/**
 * Judge-friendly two-replica demo (UX-DESIGN.md). Two replicas, each with its
 * own IndexedDB database. The ONLY path between them is the sender canvas's
 * pixels: canvas.captureStream() → <video> → the same scanner/decoder code
 * used for a real camera. A loss slider drops decoded frames on purpose.
 */

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, FlaskConical, GitCompareArrows, Info, Loader2, RotateCcw, Send, Square } from 'lucide-react';
import { createFerry, IndexedDBStorage, MemoryStorage, databaseName } from '@pocket-ferry/ferry-core';
import type { Ferry } from '@pocket-ferry/ferry-core';
import { Badge, Callout, Card, shortId, useToast } from '../primitives.js';
import { FerryProvider, useApp, useReplica } from '../context.js';
import { prepareOutgoing, useIncoming } from '../transfer.js';
import type { OutgoingPackage } from '../transfer.js';
import { CameraScanner, IncomingStatus, useDescriber } from './receive.js';
import { PlayStep } from './send.js';

type Pane = 'A' | 'B';

async function openDemoReplica<S>(appConfig: Parameters<typeof createFerry<S>>[0], ns: string): Promise<Ferry<S>> {
  try {
    return await createFerry(appConfig, await IndexedDBStorage.open(databaseName(appConfig.appId, ns)), { channelName: `${appConfig.appId}:${ns}` });
  } catch {
    return createFerry(appConfig, new MemoryStorage());
  }
}

export function DemoPage() {
  const app = useApp<unknown>();
  const toast = useToast();
  const [reps, setReps] = useState<{ A: Ferry<unknown>; B: Ferry<unknown> } | null>(null);
  const [transfer, setTransfer] = useState<{ from: Pane; pkg: OutgoingPackage } | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [loss, setLoss] = useState(0);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let live = true;
    let opened: Array<Ferry<unknown>> = [];
    void Promise.all([openDemoReplica(app.config, 'demo-a'), openDemoReplica(app.config, 'demo-b')]).then(([A, B]) => {
      opened = [A, B];
      if (live) setReps({ A, B });
      else opened.forEach((f) => f.close());
    });
    return () => {
      live = false;
      opened.forEach((f) => f.close());
    };
  }, [app.config]);

  // Feed the sender canvas into a MediaStream once it exists.
  useEffect(() => {
    if (!transfer) {
      setStream(null);
      return;
    }
    let tries = 0;
    const iv = setInterval(() => {
      const c = canvasRef.current as (HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }) | null;
      if (c?.captureStream && c.width > 0) {
        setStream(c.captureStream(20));
        clearInterval(iv);
      } else if (++tries > 50) clearInterval(iv);
    }, 100);
    return () => clearInterval(iv);
  }, [transfer]);

  if (!reps) {
    return (
      <div className="pf-empty">
        <Loader2 aria-hidden />
        <p>Opening two independent replicas…</p>
      </div>
    );
  }

  const start = async (from: Pane) => {
    const src = reps[from];
    const dst = reps[from === 'A' ? 'B' : 'A'];
    setBusy(true);
    try {
      // The sender uses only what IT knows about the receiver (its own peer record).
      const known = src.peers().find((p) => p.replicaId === dst.replicaId);
      const out = src.exportFor(known?.knownVV ?? null);
      if (out.events.length === 0) {
        toast({ tone: 'info', title: `Device ${from} has nothing new for the other device`, body: 'As far as it knows.' });
        return;
      }
      setTransfer({ from, pkg: await prepareOutgoing(out.bytes, out.events.length, null, 'fast') });
    } finally {
      setBusy(false);
    }
  };

  const receiverPane: Pane | null = transfer ? (transfer.from === 'A' ? 'B' : 'A') : null;

  return (
    <div className="pf-stack">
      <div className="pf-page-head">
        <div>
          <h1>Two-device demo</h1>
          <p>Two replicas of {app.name} side by side for presenting on one screen.</p>
        </div>
        <div className="pf-actions">
          <button
            className="pf-btn pf-btn-secondary"
            onClick={async () => {
              const label = await app.demo.createConflict(reps.A, reps.B);
              toast({ tone: 'warning', title: 'Conflict staged on both devices', body: label });
            }}
            data-testid="demo-create-conflict"
          >
            <GitCompareArrows size={18} aria-hidden /> Create the conflict for me
          </button>
        </div>
      </div>
      <div className="pf-banner" role="note">
        <Info size={18} aria-hidden />
        Simulated camera. Real QR encoding and decoding. No network. Each pane has its own database — the only path between them is the pixels of the QR canvas.
      </div>

      <div className="pf-demo-panes">
        {(['A', 'B'] as Pane[]).map((p) => (
          <FerryProvider key={p} ferry={reps[p]} app={app}>
            <Card
              className="pf-demo-pane"
              title={
                <span>
                  Device {p} <span className="pf-mono pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>{shortId(reps[p].replicaId)}</span>
                </span>
              }
              action={
                <div className="pf-actions">
                  <button className="pf-btn pf-btn-ghost pf-btn-sm" onClick={async () => { await app.demo.seed(reps[p]); toast({ tone: 'info', title: `Fixtures loaded into device ${p}`, body: app.demo.fixtureLabel }); }}>
                    <FlaskConical size={16} aria-hidden /> Load fixtures
                  </button>
                  <button className="pf-btn pf-btn-primary pf-btn-sm" disabled={busy || !!transfer} onClick={() => void start(p)} data-testid={`demo-send-${p}`}>
                    <Send size={16} aria-hidden /> Send to {p === 'A' ? 'B' : 'A'} <ArrowRight size={16} aria-hidden />
                  </button>
                </div>
              }
            >
              {transfer?.from === p ? (
                <div className="pf-stack pf-stack-sm">
                  <PlayStep pkg={transfer.pkg} profile="fast" canvasRef={canvasRef} />
                  <button className="pf-btn pf-btn-secondary" onClick={() => setTransfer(null)}>
                    <Square size={16} aria-hidden /> Stop showing frames
                  </button>
                </div>
              ) : receiverPane === p ? (
                <DemoReceiver stream={stream} loss={loss} setLoss={setLoss} onDone={() => undefined} />
              ) : (
                <DemoPaneBody ferry={reps[p]} />
              )}
            </Card>
          </FerryProvider>
        ))}
      </div>
      <Callout tone="info" title="Fixtures are labelled">
        <p>“Load fixtures” inserts the deterministic sample data “{app.demo.fixtureLabel}”. It is ordinary local data on that demo device, not a recorded transfer.</p>
      </Callout>
    </div>
  );
}

function DemoPaneBody({ ferry }: { ferry: Ferry<unknown> }) {
  const app = useApp<unknown>();
  const { conflicts, status } = useReplica(ferry);
  return (
    <div className="pf-stack pf-stack-sm">
      <div className="pf-actions">
        <Badge tone="neutral">{status.eventCount} changes</Badge>
        <Badge tone={conflicts.length ? 'warning' : 'success'}>{conflicts.length ? `${conflicts.length} conflict(s)` : 'No conflicts'}</Badge>
        {status.peers[0] ? <Badge tone="info">{status.peers[0].unsent} not yet shared</Badge> : null}
      </div>
      {app.renderDemoPane(ferry)}
    </div>
  );
}

function DemoReceiver({ stream, loss, setLoss, onDone }: { stream: MediaStream | null; loss: number; setLoss: (n: number) => void; onDone: () => void }) {
  const { ferry } = useReplica<unknown>();
  const describe = useDescriber(ferry);
  const inc = useIncoming(ferry, 'qr-simulated', describe);
  useEffect(() => {
    if (inc.phase.kind === 'imported') onDone();
  }, [inc.phase.kind, onDone]);
  return (
    <div className="pf-stack pf-stack-sm">
      <CameraScanner onText={inc.feed} paused={['verifying', 'applying', 'imported', 'hello', 'error'].includes(inc.phase.kind)} externalStream={stream} dropRate={loss} />
      <div className="pf-field">
        <label htmlFor="pf-loss">Simulated frame loss: {Math.round(loss * 100)}%</label>
        <input id="pf-loss" type="range" className="pf-range" min={0} max={0.8} step={0.05} value={loss} onChange={(e) => setLoss(Number(e.target.value))} />
      </div>
      <IncomingStatus phase={inc.phase} stats={inc.stats} onReset={inc.reset} compact />
      {inc.phase.kind === 'imported' ? (
        <p className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
          <RotateCcw size={14} aria-hidden style={{ verticalAlign: '-2px' }} /> Stop the sender to see this device’s data.
        </p>
      ) : null}
    </div>
  );
}
