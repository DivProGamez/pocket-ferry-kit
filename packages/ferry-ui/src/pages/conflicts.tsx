import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { CheckCircle2, ChevronRight, GitCompareArrows, Info, Smartphone } from 'lucide-react';
import type { Conflict } from '@pocket-ferry/ferry-core';
import { ConflictArt } from '../art.js';
import { Badge, Callout, Card, EmptyState, formatWhen, shortId, useToast } from '../primitives.js';
import { Link, navigate } from '../router.js';
import { useApp, useReplica } from '../context.js';

export function ConflictsPage({ id }: { id?: string | undefined }) {
  const app = useApp<unknown>();
  const { state, conflicts } = useReplica<unknown>();
  const selected = id ? conflicts.find((c) => encodeURIComponent(c.id) === encodeURIComponent(id)) : conflicts[0];
  return (
    <div>
      <div className="pf-page-head">
        <div>
          <h1>Resolve Conflicts</h1>
          <p>Conflicts appear when two devices changed the same thing while apart. Nothing is decided for you: compare the evidence, choose, and add a short note. The decision is shared at the next sync.</p>
        </div>
      </div>
      {conflicts.length === 0 ? (
        <Card>
          <EmptyState art={<CheckCircle2 size={64} style={{ color: 'var(--success)' }} aria-hidden />} title="No conflicts" action={<Link to="/" className="pf-btn pf-btn-secondary">Back home</Link>}>
            Every device you have synced with agrees on what this device knows.
          </EmptyState>
        </Card>
      ) : (
        <div className="pf-split" style={{ gridTemplateColumns: 'minmax(260px, 0.7fr) minmax(0, 2fr)' }}>
          <Card title={`${conflicts.length} open`} icon={GitCompareArrows} tight>
            <ul className="pf-list">
              {conflicts.map((c) => (
                <li key={c.id}>
                  <button className="pf-row" aria-current={selected?.id === c.id ? 'true' : undefined} onClick={() => navigate(`/conflicts/${encodeURIComponent(c.id)}`)}>
                    <span className="pf-row-icon" data-tone="warning">
                      <GitCompareArrows size={18} aria-hidden />
                    </span>
                    <span className="pf-row-main">
                      <span className="pf-row-title" style={{ display: 'block' }}>{app.conflictTitle(c, state)}</span>
                      <span className="pf-row-sub" style={{ display: 'block' }}>{kindLabel(c.kind)} · {c.eventKeys.length} versions</span>
                    </span>
                    <ChevronRight size={18} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          {selected ? <div key={selected.id}>{app.renderConflict(selected, () => navigate('/conflicts'))}</div> : null}
        </div>
      )}
    </div>
  );
}

export function kindLabel(kind: string): string {
  return (
    {
      'double-lend': 'Lent twice',
      'same-field': 'Same field edited',
      'edit-delete': 'Edited and deleted',
      'competing-resolutions': 'Two different decisions',
    } as Record<string, string>
  )[kind] ?? kind;
}

export interface Candidate {
  value: string; // outcome string recorded in the resolution event
  title: ReactNode;
  body?: ReactNode;
  device?: string | undefined;
  recordedAt?: string | undefined;
  isThisDevice?: boolean;
}

/**
 * Shared conflict decision UI. The app supplies domain-phrased candidates
 * ("Sam has it", "use this value"); there is no default selection.
 */
export function ConflictCompare({
  conflict,
  headline,
  sentence,
  candidates,
  extra,
  freeValue,
  onDone,
}: {
  conflict: Conflict;
  headline: string;
  sentence: string;
  candidates: Candidate[];
  extra?: ReactNode;
  /** Optional "enter a combined value" choice. Returns the outcome string. */
  freeValue?: { label: string; render: (value: string, set: (v: string) => void) => ReactNode; toOutcome: (v: string) => string };
  onDone: () => void;
}) {
  const { ferry } = useReplica<unknown>();
  const toast = useToast();
  const name = useId();
  const [choice, setChoice] = useState<string | null>(null);
  const [free, setFree] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const outcome = choice === '__free__' && freeValue ? freeValue.toOutcome(free) : choice;

  return (
    <Card>
      <div style={{ display: 'flex', gap: 'var(--sp-5)', alignItems: 'center', marginBottom: 'var(--sp-5)', flexWrap: 'wrap' }}>
        <ConflictArt />
        <div style={{ flex: 1, minWidth: 220 }}>
          <Badge tone="warning" icon={GitCompareArrows}>{kindLabel(conflict.kind)}</Badge>
          <h2 style={{ fontSize: 'var(--fs-2xl)', marginTop: 'var(--sp-2)' }}>{headline}</h2>
          <p className="pf-muted">{sentence}</p>
        </div>
      </div>
      {extra}
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="pf-label" style={{ marginBottom: 'var(--sp-3)' }}>
          Choose what is true
        </legend>
        <div className="pf-compare">
          {candidates.map((c) => (
            <label key={c.value} className="pf-candidate">
              <input type="radio" name={name} checked={choice === c.value} onChange={() => setChoice(c.value)} />
              <span className="pf-candidate-value">{c.title}</span>
              {c.body ? <span>{c.body}</span> : null}
              {c.device ? (
                <span className="pf-candidate-meta">
                  <Smartphone size={14} aria-hidden style={{ verticalAlign: '-2px' }} /> Recorded on device <span className="pf-mono">{shortId(c.device)}</span>
                  {c.isThisDevice ? ' (this device)' : ''}
                  {c.recordedAt ? ` · device clock said ${formatWhen(c.recordedAt)}` : ''}
                </span>
              ) : null}
            </label>
          ))}
          {freeValue ? (
            <label className="pf-candidate">
              <input type="radio" name={name} checked={choice === '__free__'} onChange={() => setChoice('__free__')} />
              <span className="pf-candidate-value">{freeValue.label}</span>
              {choice === '__free__' ? freeValue.render(free, setFree) : <span className="pf-candidate-meta">Write a value that combines both.</span>}
            </label>
          ) : null}
        </div>
      </fieldset>
      <div className="pf-field" style={{ marginTop: 'var(--sp-5)' }}>
        <label htmlFor={`${name}-note`}>Note (required)</label>
        <textarea id={`${name}-note`} className="pf-textarea" style={{ minHeight: 88 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why is this the right outcome? e.g. “Checked the shed — Priya has it.”" aria-invalid={!!error && !note.trim()} />
        <span className="pf-hint">Device clocks are hints only; they never decide anything.</span>
      </div>
      {error ? <p className="pf-error-text" role="alert" style={{ marginTop: 'var(--sp-3)' }}>{error}</p> : null}
      <div className="pf-actions" style={{ marginTop: 'var(--sp-5)' }}>
        <button
          className="pf-btn pf-btn-primary pf-btn-lg"
          disabled={busy}
          data-testid="resolve-conflict"
          onClick={async () => {
            setError(null);
            if (!outcome || (choice === '__free__' && !free.trim())) return setError('Choose one of the options first.');
            if (!note.trim()) return setError('Add a short note so the other devices know why.');
            setBusy(true);
            try {
              await ferry.resolve(conflict.id, outcome, note);
              toast({ tone: 'success', title: 'Decision recorded', body: 'It will be shared at your next sync.' });
              onDone();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <CheckCircle2 size={18} aria-hidden /> Record decision
        </button>
        <span className="pf-muted" style={{ fontSize: 'var(--fs-sm)', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <Info size={14} aria-hidden /> Other devices keep showing this conflict until they receive the decision.
        </span>
      </div>
      {conflict.kind === 'competing-resolutions' ? (
        <div style={{ marginTop: 'var(--sp-4)' }}>
          <Callout tone="warning" title="Two devices decided differently">
            <p>Pick the final outcome; your decision covers both earlier ones.</p>
          </Callout>
        </div>
      ) : null}
    </Card>
  );
}
