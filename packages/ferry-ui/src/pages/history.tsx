import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  FileText,
  Fingerprint,
  Layers,
  QrCode,
  Send,
  ShieldCheck,
  Smartphone,
  Timer,
  XCircle,
} from 'lucide-react';
import type { TransferRecord } from '@pocket-ferry/ferry-core';
import { Badge, Callout, Card, EmptyState, KeyValues, formatBytes, formatDuration, formatWhen, shortId } from '../primitives.js';
import type { Tone } from '../primitives.js';
import { Link, navigate } from '../router.js';
import { useReplica } from '../context.js';

const TRANSPORT: Record<TransferRecord['transport'], string> = {
  'qr-camera': 'QR · camera',
  'qr-simulated': 'QR · simulated camera (demo)',
  'qr-image': 'QR · from images',
  file: 'File',
  'manual-text': 'Pasted frame text',
};

export function statusBadge(r: TransferRecord): { tone: Tone; label: string } {
  switch (r.status) {
    case 'completed':
      return { tone: 'success', label: r.direction === 'received' ? 'Applied' : 'Completed' };
    case 'displayed':
      return { tone: 'info', label: 'Shown · receipt unconfirmed' };
    case 'partial':
      return { tone: 'warning', label: `Partial (${r.report?.pending ?? 0} waiting)` };
    case 'rejected':
      return { tone: 'danger', label: 'Refused' };
    case 'failed':
      return { tone: 'danger', label: 'Failed' };
    case 'cancelled':
      return { tone: 'neutral', label: 'Cancelled' };
  }
}

function titleOf(r: TransferRecord): string {
  const what = r.payloadKind === 'hello' ? 'Device hello' : `${r.eventCount ?? 0} change${r.eventCount === 1 ? '' : 's'}`;
  return `${r.direction === 'sent' ? 'Send' : 'Receive'} — ${what}`;
}

export function TransferRow({ record: r }: { record: TransferRecord }) {
  const b = statusBadge(r);
  const issue = r.status === 'partial' || r.status === 'failed' || r.status === 'rejected' || (r.report?.newConflicts ?? 0) > 0;
  const tone: Tone = issue ? 'warning' : r.direction === 'sent' ? 'accent' : 'success';
  const Icon = issue ? AlertTriangle : r.direction === 'sent' ? Send : ArrowDownToLine;
  return (
    <Link to={`/history/${r.id}`} className="pf-row" data-tone={tone}>
      <span className="pf-row-icon" data-tone={tone}>
        <Icon size={20} aria-hidden />
      </span>
      <span className="pf-row-main">
        <span className="pf-row-title" style={{ display: 'block' }}>
          {titleOf(r)}
        </span>
        <span className="pf-row-sub" style={{ display: 'block' }}>
          {formatWhen(r.endedAt)} · {formatBytes(r.envelopeBytes)}
          {r.framesShown ? ` · ${r.framesShown} QR frames shown` : r.framesDecoded ? ` · ${r.framesDecoded} QR frames read` : ''}
          {r.report?.newConflicts ? ` · ${r.report.newConflicts} conflict` : ''}
        </span>
      </span>
      <span className="pf-row-end">
        <Badge tone={b.tone}>{b.label}</Badge>
        <ChevronRight size={18} aria-hidden className="pf-muted" />
      </span>
    </Link>
  );
}

type Filter = 'all' | 'sent' | 'received' | 'issues';

export function HistoryPage() {
  const { ferry } = useReplica<unknown>();
  const [filter, setFilter] = useState<Filter>('all');
  const all = ferry.history();
  const shown = all.filter((r) =>
    filter === 'all'
      ? true
      : filter === 'issues'
        ? r.status === 'failed' || r.status === 'rejected' || r.status === 'partial' || (r.report?.newConflicts ?? 0) > 0
        : r.direction === filter,
  );
  return (
    <div>
      <div className="pf-page-head">
        <div>
          <h1>Sync History</h1>
          <p>Every transfer made on this device, with measured sizes, frames, timings and outcomes. A send can only be shown as “receipt unconfirmed”: QR is a one-way channel.</p>
        </div>
      </div>
      <div className="pf-filters" role="group" aria-label="Filter transfers" style={{ marginBottom: 'var(--sp-5)' }}>
        {(['all', 'sent', 'received', 'issues'] as Filter[]).map((f) => (
          <button key={f} className="pf-filter" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'sent' ? 'Sent' : f === 'received' ? 'Received' : 'Issues'}
            <span className="pf-sr-only"> transfers</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <Card>
          <EmptyState title={all.length === 0 ? 'No transfers yet' : 'Nothing matches this filter'} action={all.length === 0 ? <Link to="/transfer" className="pf-btn pf-btn-primary">Start a transfer</Link> : undefined}>
            {all.length === 0 ? 'When you send or receive, the real outcome is recorded here.' : 'Try another filter.'}
          </EmptyState>
        </Card>
      ) : (
        <ul className="pf-list" aria-label="Transfers">
          {shown.map((r) => (
            <li key={r.id}>
              <TransferRow record={r} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TransferDetailPage({ id }: { id: string }) {
  const { ferry } = useReplica<unknown>();
  const r = ferry.history().find((x) => x.id === id);
  if (!r) {
    return (
      <Card>
        <EmptyState title="Transfer not found" action={<Link to="/history" className="pf-btn pf-btn-secondary">Back to history</Link>}>
          It may have been removed when the history limit (200) was reached.
        </EmptyState>
      </Card>
    );
  }
  const b = statusBadge(r);
  const Icon = r.direction === 'sent' ? Send : ArrowDownToLine;
  const rate = r.envelopeBytes && r.durationMs ? (r.envelopeBytes / (r.durationMs / 1000)).toFixed(0) : null;
  return (
    <div className="pf-stack">
      <div className="pf-page-head">
        <div style={{ display: 'flex', gap: 'var(--sp-4)', alignItems: 'center' }}>
          <button className="pf-icon-btn" aria-label="Back to history" onClick={() => navigate('/history')}>
            <ArrowLeft size={18} />
          </button>
          <span className="pf-ring" data-tone={b.tone} style={{ width: 64, height: 64, borderWidth: 3 }} aria-hidden>
            <Icon size={28} />
          </span>
          <div>
            <h1 style={{ fontSize: 'var(--fs-2xl)' }}>Transfer Details</h1>
            <p style={{ marginTop: 4 }}>
              {titleOf(r)} · <Badge tone={b.tone}>{b.label}</Badge>
            </p>
          </div>
        </div>
      </div>
      <div className="pf-split">
        <Card title="Evidence" icon={FileText}>
          <KeyValues
            rows={[
              { icon: Layers, label: 'Changes in bundle', value: r.eventCount ?? '—' },
              { icon: FileText, label: 'Data size', value: `${formatBytes(r.rawBytes)} → ${formatBytes(r.envelopeBytes)} ${r.compression ? `(${r.compression})` : r.rawBytes && r.envelopeBytes && r.envelopeBytes < r.rawBytes ? '(compressed)' : ''}` },
              { icon: Smartphone, label: r.direction === 'sent' ? 'To device' : 'From device', value: r.peerReplica ? <span className="pf-mono">{shortId(r.peerReplica, 12)}</span> : r.direction === 'sent' ? 'Any device (no hello scanned)' : '—' },
              { icon: CalendarClock, label: 'Started', value: new Date(r.startedAt).toLocaleString() },
              { icon: Timer, label: 'Duration', value: formatDuration(r.durationMs) },
              rate ? { icon: Clock, label: 'Effective rate', value: `${rate} B/s` } : null,
              { icon: QrCode, label: 'Transport', value: TRANSPORT[r.transport] },
              r.framesShown ? { icon: QrCode, label: 'QR frames shown', value: r.framesShown } : null,
              r.framesDecoded ? { icon: QrCode, label: 'QR frames read', value: r.framesDecoded } : null,
              r.blocksNeeded ? { icon: Cpu, label: 'Blocks needed', value: r.blocksNeeded } : null,
              r.sessionId ? { icon: Fingerprint, label: 'Session (SHA-256 prefix)', value: <span className="pf-mono">{r.sessionId}</span> } : null,
              { icon: ShieldCheck, label: 'Integrity', value: r.direction === 'received' && r.status !== 'failed' ? 'SHA-256 verified' : r.direction === 'sent' ? 'Hash embedded in every frame' : 'Not verified' },
              { icon: ShieldCheck, label: 'Encryption', value: 'None — readable by anyone who sees the screen' },
            ]}
          />
        </Card>
        <div className="pf-stack">
          {r.report ? (
            <Card title="Import result" icon={CheckCircle2}>
              <KeyValues
                rows={[
                  { label: 'New changes applied', value: r.report.applied },
                  { label: 'Already on this device', value: r.report.duplicate },
                  { label: 'Waiting for earlier changes', value: r.report.pending },
                  { label: 'Quarantined (forks)', value: r.report.forks },
                  { label: 'New conflicts', value: r.report.newConflicts },
                ]}
              />
              {r.report.newConflicts > 0 ? (
                <div style={{ marginTop: 'var(--sp-4)' }}>
                  <Link to="/conflicts" className="pf-btn pf-btn-primary">
                    Review conflicts
                  </Link>
                </div>
              ) : null}
            </Card>
          ) : null}
          {r.error ? (
            <Callout tone="danger" title="What went wrong">
              {r.error}
            </Callout>
          ) : null}
          {r.direction === 'sent' ? (
            <Callout tone="info" title="Why “receipt unconfirmed”?">
              Animated QR has no return channel. To confirm, let the other device show its hello QR afterwards — this device then knows exactly what it holds.
            </Callout>
          ) : null}
          {r.summary && r.summary.length > 0 ? (
            <Card title="What was in it" icon={Layers}>
              <ul className="pf-list" style={{ gap: 6 }}>
                {r.summary.map((s, i) => (
                  <li key={i} className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
                    • {s}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {r.status === 'failed' || r.status === 'rejected' ? (
            <Link to="/receive" className="pf-btn pf-btn-secondary">
              <XCircle size={18} aria-hidden /> Try receiving again
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
