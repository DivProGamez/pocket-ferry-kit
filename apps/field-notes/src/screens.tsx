/**
 * Field Notes screens (Opus, Spec 6): list + preview, editor (new/edit) with
 * draft persistence, history timeline, conflict decisions, demo pane.
 * Same shared kit and theme as Tool Library; only the domain differs.
 */

import { Fragment, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowLeft,
  Bold,
  CheckCircle2,
  ChevronRight,
  Cloud,
  FilePlus2,
  FileText,
  GitCompareArrows,
  GitMerge,
  Hash,
  History,
  Italic,
  List,
  Pencil,
  Plus,
  Save,
  Search,
  Smartphone,
  Tag,
  Trash2,
} from 'lucide-react';
import type { Conflict, Ferry, FerryEvent, VersionVector } from '@pocket-ferry/ferry-core';
import { eventKey } from '@pocket-ferry/ferry-core';
import {
  Badge,
  Callout,
  Card,
  ConflictCompare,
  EmptyState,
  Link,
  Modal,
  NotebookArt,
  formatWhen,
  navigate,
  shortId,
  useDraft,
  useReplica,
  useToast,
} from '@pocket-ferry/ferry-ui';
import type { Candidate, Tone } from '@pocket-ferry/ferry-ui';
import {
  NOTE_CATEGORIES,
  describeFieldConflict,
  diffValues,
  newNoteId,
  viewNote,
} from './domain/notes.js';
import type { NoteField, NoteRecord, NoteValues, NoteView, NotesState } from './domain/notes.js';

const EMPTY: NoteValues = { title: '', body: '', category: 'Observation', count: null, tags: '' };

// ─── Safe tiny formatter: **bold**, _italic_, "- " bullets (no HTML) ─────────

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|_[^_]+_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    out.push(t.startsWith('**') ? <strong key={i++}>{t.slice(2, -2)}</strong> : <em key={i++}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function NoteBody({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      blocks.push(
        <ul key={`l${blocks.length}`} style={{ margin: '4px 0 8px', paddingLeft: 22 }}>
          {list.map((l, i) => (
            <li key={i}>{inline(l)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  for (const line of text.split('\n')) {
    if (/^\s*[-•]\s+/.test(line)) list.push(line.replace(/^\s*[-•]\s+/, ''));
    else {
      flush();
      blocks.push(line.trim() ? <p key={`p${blocks.length}`} style={{ margin: '0 0 8px' }}>{inline(line)}</p> : <Fragment key={`b${blocks.length}`} />);
    }
  }
  flush();
  return <div style={{ lineHeight: 1.65 }}>{blocks}</div>;
}

// ─── Sharing state per note (from peers' last known vectors) ────────────────

function sharing(n: NoteRecord, peers: ReadonlyArray<{ knownVV: VersionVector }>): 'local' | 'shared' | 'partial' {
  const events: FerryEvent[] = [n.create, ...n.edits, ...n.deletes, ...n.resolutions];
  const covered = (vv: VersionVector) => events.every((e) => (vv[e.replica] ?? 0) >= e.seq);
  if (peers.some((p) => covered(p.knownVV))) return 'shared';
  if (peers.some((p) => events.some((e) => (p.knownVV[e.replica] ?? 0) >= e.seq))) return 'partial';
  return 'local';
}

function NoteBadges({ v, share, conflicted }: { v: NoteView; share: 'local' | 'shared' | 'partial'; conflicted: boolean }) {
  return (
    <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
      {conflicted ? <Badge tone="warning" icon={GitCompareArrows}>Conflict</Badge> : null}
      {v.merged ? <Badge tone="violet" icon={GitMerge}>Merged from two devices</Badge> : null}
      {share === 'shared' ? <Badge tone="success" icon={CheckCircle2}>Shared</Badge> : share === 'partial' ? <Badge tone="warning" icon={Cloud}>Changes not yet shared</Badge> : <Badge tone="info" icon={Smartphone}>Only on this device</Badge>}
    </span>
  );
}

function useNotes() {
  const r = useReplica<NotesState>();
  const conflictNotes = useMemo(() => new Set(r.conflicts.map((c) => c.entity.split('#')[0])), [r.conflicts]);
  const peers = r.ferry.peers();
  return { ...r, conflictNotes, peers };
}

// ─── List (11 / light 06) ────────────────────────────────────────────────────

export function NotesListScreen({ query }: { query: URLSearchParams }) {
  const { state, conflictNotes, peers } = useNotes();
  const [q, setQ] = useState(query.get('q') ?? '');
  const [cat, setCat] = useState<string>('All');
  const [selected, setSelected] = useState<string | null>(null);
  const notes = Object.values(state.notes)
    .map((n) => ({ n, v: viewNote(n) }))
    .filter(({ v }) => !v.deleted)
    .sort((a, b) => b.v.updatedAt.localeCompare(a.v.updatedAt));
  const shown = notes
    .filter(({ v }) => cat === 'All' || v.values.category === cat)
    .filter(({ v }) => !q.trim() || `${v.values.title} ${v.values.body} ${v.values.tags} ${v.values.category}`.toLowerCase().includes(q.trim().toLowerCase()));
  const current = shown.find((x) => x.n.id === selected) ?? shown[0];

  if (notes.length === 0) {
    return (
      <Card>
        <EmptyState
          art={<NotebookArt />}
          title="No notes yet"
          action={
            <Link to="/notes/new" className="pf-btn pf-btn-alt pf-btn-lg" data-testid="new-note-empty">
              <Plus size={20} aria-hidden /> New note
            </Link>
          }
        >
          Record your first observation. Notes are saved on this device and travel to others by QR when you sync.
        </EmptyState>
      </Card>
    );
  }

  return (
    <div>
      <div className="pf-page-head">
        <div>
          <h1>Field Notes</h1>
          <p>Observations saved on this device. Edits to different fields on two devices merge automatically; edits to the same field ask you to choose.</p>
        </div>
        <Link to="/notes/new" className="pf-btn pf-btn-alt" data-testid="new-note">
          <Plus size={18} aria-hidden /> New note
        </Link>
      </div>
      <div className="pf-split">
        <div className="pf-stack">
          <div className="pf-card pf-card-tight" style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="pf-search" style={{ flex: '1 1 240px', display: 'block' }}>
              <Search size={18} aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes…" aria-label="Search notes" style={{ paddingRight: 16 }} />
            </div>
            <select className="pf-select" style={{ width: 200 }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category filter">
              <option>All</option>
              {NOTE_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          {shown.length === 0 ? (
            <Card>
              <EmptyState title="No notes match">Try another search or category.</EmptyState>
            </Card>
          ) : (
            <ul className="pf-list" aria-label="Notes">
              {shown.map(({ n, v }) => (
                <li key={n.id}>
                  <button
                    className="pf-row"
                    aria-current={current?.n.id === n.id ? 'true' : undefined}
                    onClick={() => setSelected(n.id)}
                    onDoubleClick={() => navigate(`/notes/${n.id}`)}
                    data-testid="note-row"
                  >
                    <span className="pf-row-icon" data-tone={conflictNotes.has(n.id) ? 'warning' : 'accent'}>
                      <FileText size={20} aria-hidden />
                    </span>
                    <span className="pf-row-main">
                      <span className="pf-row-title" style={{ display: 'block' }}>{v.values.title}</span>
                      <span className="pf-row-sub" style={{ display: 'block' }}>
                        {formatWhen(v.updatedAt)} · {v.values.category}
                        {v.values.count !== null ? ` · count ${v.values.count}` : ''}
                      </span>
                    </span>
                    <span className="pf-row-end pf-hide-sm">
                      <NoteBadges v={v} share={sharing(n, peers)} conflicted={conflictNotes.has(n.id)} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {current ? (
          <Card
            title={current.v.values.title}
            icon={FileText}
            action={
              <Link to={`/notes/${current.n.id}`} className="pf-btn pf-btn-secondary pf-btn-sm" data-testid="open-note">
                Open <ChevronRight size={16} aria-hidden />
              </Link>
            }
          >
            <div className="pf-stack pf-stack-sm">
              <NoteBadges v={current.v} share={sharing(current.n, peers)} conflicted={conflictNotes.has(current.n.id)} />
              <div className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
                {current.v.values.category}
                {current.v.values.count !== null ? ` · count ${current.v.values.count}` : ''}
                {current.v.values.tags ? ` · #${current.v.values.tags.split(',').map((t) => t.trim()).filter(Boolean).join(' #')}` : ''}
              </div>
              <NoteBody text={current.v.values.body || '—'} />
              <p className="pf-subtle" style={{ fontSize: 'var(--fs-xs)' }}>
                {current.v.editCount} edit(s) · touched by {current.v.devices.length} device(s)
              </p>
            </div>
          </Card>
        ) : null}
      </div>
      <Link to="/notes/new" className="pf-btn pf-btn-alt pf-fab" aria-label="New note">
        <Plus size={20} aria-hidden />
      </Link>
    </div>
  );
}

// ─── Editor (12) ─────────────────────────────────────────────────────────────

function Editor({ initial, draftKey, submitLabel, onSubmit }: { initial: NoteValues; draftKey: string; submitLabel: string; onSubmit: (v: NoteValues) => Promise<void> }) {
  const { draft, setDraft, clear, restored } = useDraft<NoteValues>(draftKey, initial);
  const [error, setError] = useState<string | null>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  const wrap = (before: string, after = before) => {
    const el = body.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e, value } = el;
    const next = value.slice(0, s) + before + value.slice(s, e) + after + value.slice(e);
    setDraft({ ...draft, body: next });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, e + before.length);
    });
  };
  const bullet = () => {
    const el = body.current;
    if (!el) return;
    const s = el.value.lastIndexOf('\n', el.selectionStart - 1) + 1;
    setDraft({ ...draft, body: `${el.value.slice(0, s)}- ${el.value.slice(s)}` });
  };

  return (
    <form
      className="pf-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await onSubmit({ ...draft, title: draft.title.trim() });
          clear();
        } catch (err) {
          setError((err as Error).message.replace(/^Invalid note\/\w+: /, ''));
        }
      }}
    >
      {restored && dirty ? <Callout tone="info" title="Unsaved draft restored">This text was kept on this device after a reload. It is not saved as a note until you press “{submitLabel}”.</Callout> : null}
      <div className="pf-field">
        <label htmlFor="n-title">Title</label>
        <input id="n-title" className="pf-input" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600 }} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required maxLength={160} placeholder="e.g. Site observation — Zone B" data-testid="note-title" />
      </div>
      <div className="pf-form-grid">
        <div className="pf-field">
          <label htmlFor="n-cat"><Tag size={14} aria-hidden /> Category</label>
          <select id="n-cat" className="pf-select" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
            {NOTE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="pf-field">
          <label htmlFor="n-count"><Hash size={14} aria-hidden /> Count (optional)</label>
          <input id="n-count" className="pf-input" type="number" min={0} step={1} inputMode="numeric" value={draft.count ?? ''} onChange={(e) => setDraft({ ...draft, count: e.target.value === '' ? null : Math.max(0, Math.floor(Number(e.target.value))) })} />
        </div>
        <div className="pf-field pf-span-2">
          <label htmlFor="n-tags">Tags (comma separated)</label>
          <input id="n-tags" className="pf-input" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} maxLength={200} placeholder="e.g. river, pump-2" />
        </div>
      </div>
      <div className="pf-field">
        <span className="pf-label" id="n-body-label">Note</span>
        <div className="pf-card pf-card-tight" style={{ display: 'flex', gap: 'var(--sp-2)', padding: 'var(--sp-2)' }} role="toolbar" aria-label="Formatting">
          <button type="button" className="pf-icon-btn" aria-label="Bold" onClick={() => wrap('**')}><Bold size={18} /></button>
          <button type="button" className="pf-icon-btn" aria-label="Italic" onClick={() => wrap('_')}><Italic size={18} /></button>
          <button type="button" className="pf-icon-btn" aria-label="Bulleted list" onClick={bullet}><List size={18} /></button>
          <span className="pf-hint" style={{ alignSelf: 'center', marginLeft: 'auto' }}>Plain text with **bold**, _italic_ and “- ” lists</span>
        </div>
        <textarea ref={body} aria-labelledby="n-body-label" className="pf-textarea" style={{ minHeight: 240 }} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} maxLength={20000} placeholder="What did you observe?" data-testid="note-body" />
        <span className="pf-hint">{draft.body.length.toLocaleString()} / 20 000 characters · Photos are not supported: QR transfer is sized for text.</span>
      </div>
      {error ? <p className="pf-error-text" role="alert">{error}</p> : null}
      <button className="pf-btn pf-btn-primary pf-btn-lg" type="submit" disabled={!dirty && submitLabel !== 'Save note'} data-testid="save-note">
        <Save size={18} aria-hidden /> {submitLabel}
      </button>
    </form>
  );
}

export function NewNoteScreen() {
  const { ferry } = useReplica<NotesState>();
  const toast = useToast();
  return (
    <div>
      <div className="pf-page-head">
        <div style={{ display: 'flex', gap: 'var(--sp-4)', alignItems: 'center' }}>
          <button className="pf-icon-btn" aria-label="Back to notes" onClick={() => navigate('/notes')}>
            <ArrowLeft size={18} />
          </button>
          <h1>New Note</h1>
        </div>
      </div>
      <div className="pf-split">
        <Card>
          <Editor
            initial={EMPTY}
            draftKey="note-new"
            submitLabel="Save note"
            onSubmit={async (v) => {
              const noteId = newNoteId();
              await ferry.commit('note/create', { noteId, values: v });
              toast({ tone: 'success', title: 'Note saved on this device' });
              navigate(`/notes/${noteId}`);
            }}
          />
        </Card>
        <div className="pf-stack">
          <Callout tone="info" icon={FilePlus2} title="Saved locally, shared by QR">
            <p>Your note is written to this device’s storage when you save. Other devices receive it at your next QR sync — never automatically.</p>
          </Callout>
          <Callout tone="neutral" title="Not encrypted">
            <p>Anyone who can see the QR codes during a sync can read the note text.</p>
          </Callout>
        </div>
      </div>
    </div>
  );
}

// ─── Detail + edit + history ─────────────────────────────────────────────────

export function NoteDetailScreen({ id }: { id: string }) {
  const { ferry, state, conflicts, peers } = useNotes();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const n = state.notes[id];
  if (!n) {
    return (
      <Card>
        <EmptyState title="Note not found" action={<Link to="/notes" className="pf-btn pf-btn-secondary">Back to notes</Link>}>
          It may not have reached this device yet.
        </EmptyState>
      </Card>
    );
  }
  const v = viewNote(n);
  const mine = conflicts.filter((c) => c.entity.split('#')[0] === id);
  const history: Array<{ e: FerryEvent; label: string; tone: Tone }> = [
    { e: n.create, label: 'Created', tone: 'accent' as Tone },
    ...n.edits.map((e) => ({ e: e as FerryEvent, label: `Changed ${e.payload.field} → ${JSON.stringify(e.payload.value).slice(0, 80)}`, tone: 'info' as Tone })),
    ...n.deletes.map((e) => ({ e: e as FerryEvent, label: 'Deleted', tone: 'danger' as Tone })),
    ...n.resolutions.map((e) => ({ e: e as FerryEvent, label: `Decision (${e.payload.kind}): “${e.payload.note}”`, tone: 'warning' as Tone })),
  ].sort((a, b) => b.e.lam - a.e.lam || (a.e.replica < b.e.replica ? 1 : -1));

  return (
    <div className="pf-stack">
      <div className="pf-page-head">
        <div style={{ display: 'flex', gap: 'var(--sp-4)', alignItems: 'center' }}>
          <button className="pf-icon-btn" aria-label="Back to notes" onClick={() => navigate('/notes')}>
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 style={{ fontSize: 'var(--fs-2xl)' }}>{editing ? 'Edit Note' : v.values.title}</h1>
            <div style={{ marginTop: 6 }}>
              <NoteBadges v={v} share={sharing(n, peers)} conflicted={mine.length > 0} />
            </div>
          </div>
        </div>
        {!editing && !v.deleted ? (
          <div className="pf-actions">
            <button className="pf-btn pf-btn-secondary" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={18} aria-hidden /> Delete
            </button>
            <button className="pf-btn pf-btn-primary" onClick={() => setEditing(true)} data-testid="edit-note">
              <Pencil size={18} aria-hidden /> Edit
            </button>
          </div>
        ) : null}
      </div>
      {mine.length > 0 ? (
        <Callout tone="warning" title={v.deleteConflict ? 'Deleted on one device, edited on another' : `Edited on two devices: ${v.conflictedFields.join(', ')}`}>
          <p>The note shows one version for now; nothing has been discarded.</p>
          <Link to={`/conflicts/${encodeURIComponent(mine[0]!.id)}`} className="pf-btn pf-btn-primary pf-btn-sm" style={{ marginTop: 'var(--sp-2)' }}>
            Decide
          </Link>
        </Callout>
      ) : null}
      {v.deleted ? <Callout tone="danger" title="This note was deleted">Its history is kept so other devices converge.</Callout> : null}
      <div className="pf-split">
        <Card>
          {editing ? (
            <Editor
              initial={v.values}
              draftKey={`note-edit-${id}`}
              submitLabel="Save changes"
              onSubmit={async (next) => {
                const changes = diffValues(v.values, next);
                for (const c of changes) await ferry.commit('note/edit', { noteId: id, field: c.field, value: c.value });
                toast({ tone: 'success', title: changes.length ? `${changes.length} field(s) saved` : 'No changes' });
                setEditing(false);
              }}
            />
          ) : (
            <div className="pf-stack pf-stack-sm">
              <div className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
                {v.values.category}
                {v.values.count !== null ? ` · count ${v.values.count}` : ''}
                {v.values.tags ? ` · tags: ${v.values.tags}` : ''}
              </div>
              <NoteBody text={v.values.body || '—'} />
            </div>
          )}
          {editing ? (
            <button className="pf-btn pf-btn-ghost" style={{ marginTop: 'var(--sp-3)' }} onClick={() => setEditing(false)}>
              Cancel
            </button>
          ) : null}
        </Card>
        <Card title="History" icon={History}>
          <ol className="pf-timeline">
            {history.map(({ e, label, tone }) => (
              <li key={eventKey(e)}>
                <span className="pf-timeline-dot" data-tone={tone} />
                <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{label}</div>
                <div className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
                  Device {shortId(e.replica)}{e.replica === ferry.replicaId ? ' (this device)' : ''} · device clock {formatWhen(e.at)}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this note?">
        <p style={{ marginBottom: 'var(--sp-4)' }}>It disappears here now and on other devices after the next sync. If someone edits it meanwhile, you will be asked whether to keep it.</p>
        <div className="pf-actions">
          <button className="pf-btn pf-btn-secondary" onClick={() => setConfirmDelete(false)}>
            Cancel
          </button>
          <button
            className="pf-btn pf-btn-danger"
            onClick={async () => {
              await ferry.commit('note/delete', { noteId: id });
              setConfirmDelete(false);
              toast({ tone: 'success', title: 'Note deleted' });
              navigate('/notes');
            }}
          >
            <Trash2 size={18} aria-hidden /> Delete note
          </button>
        </div>
      </Modal>
    </div>
  );
}

// ─── Conflict renderer ───────────────────────────────────────────────────────

const FIELD_LABEL: Record<NoteField, string> = { title: 'Title', body: 'Note text', category: 'Category', count: 'Count', tags: 'Tags' };

export function NoteConflict({ conflict, onDone }: { conflict: Conflict; onDone: () => void }) {
  const { ferry, state } = useReplica<NotesState>();
  const noteId = conflict.entity.split('#')[0] ?? '';
  const n = state.notes[noteId];
  const title = n ? viewNote(n).values.title : 'A note';
  if (conflict.kind === 'edit-delete' || conflict.entity.endsWith('#delete')) {
    return (
      <ConflictCompare
        conflict={conflict}
        headline={`“${title}” was deleted on one device and edited on another`}
        sentence="Neither device knew about the other change."
        candidates={[
          { value: 'keep', title: 'Keep with edits', body: <span className="pf-muted">The note stays, including the edits.</span> },
          { value: 'delete', title: 'Delete', body: <span className="pf-muted">The note is removed on every device after sync.</span> },
        ]}
        onDone={onDone}
      />
    );
  }
  const d = describeFieldConflict(state, conflict);
  if (!d) return <Callout tone="warning" title="This note is not on this device" />;
  const isNumber = d.field === 'count';
  const candidates: Candidate[] = d.candidates.map((c) => ({
    value: `use:${c.key}`,
    title: c.value === null || c.value === '' ? '(empty)' : String(c.value),
    device: c.device,
    recordedAt: c.recordedAt,
    isThisDevice: c.device === ferry.replicaId,
  }));
  return (
    <ConflictCompare
      conflict={conflict}
      headline={`“${title}”: ${FIELD_LABEL[d.field].toLowerCase()} changed on two devices`}
      sentence="Other fields merged automatically. Choose this one, or write a combined value."
      candidates={candidates}
      freeValue={{
        label: 'Enter a combined value',
        render: (value, set) =>
          isNumber ? (
            <input className="pf-input" type="number" min={0} value={value} onChange={(e) => set(e.target.value)} aria-label="Combined value" onClick={(e) => e.stopPropagation()} />
          ) : (
            <textarea className="pf-textarea" style={{ minHeight: 90 }} value={value} onChange={(e) => set(e.target.value)} aria-label="Combined value" onClick={(e) => e.stopPropagation()} />
          ),
        toOutcome: (v) => `value:${JSON.stringify(isNumber ? (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v)))) : v)}`,
      }}
      onDone={onDone}
    />
  );
}

// ─── Demo pane ───────────────────────────────────────────────────────────────

export function NotesDemoPane({ ferry }: { ferry: Ferry<NotesState> }) {
  const { state, conflicts } = useReplica(ferry);
  const ents = new Set(conflicts.map((c) => c.entity.split('#')[0]));
  const notes = Object.values(state.notes).map((n) => viewNote(n)).filter((v) => !v.deleted);
  if (notes.length === 0) return <p className="pf-muted">No notes on this device. Load fixtures, or send from the other device.</p>;
  return (
    <ul className="pf-list" style={{ gap: 'var(--sp-2)' }}>
      {notes.map((v) => (
        <li key={v.id} className="pf-row" style={{ minHeight: 56 }}>
          <span className="pf-row-main">
            <span className="pf-row-title" style={{ display: 'block' }}>{v.values.title}</span>
            <span className="pf-row-sub" style={{ display: 'block' }}>
              {v.values.category}
              {v.values.count !== null ? ` · count ${v.values.count}` : ''}
            </span>
          </span>
          {ents.has(v.id) ? <Badge tone="warning">Conflict</Badge> : v.merged ? <Badge tone="violet">Merged</Badge> : null}
          <button
            className="pf-btn pf-btn-secondary pf-btn-sm"
            onClick={() => void ferry.commit('note/edit', { noteId: v.id, field: 'count', value: (v.values.count ?? 0) + 1 })}
            aria-label={`Increase count of ${v.values.title}`}
          >
            +1
          </button>
        </li>
      ))}
    </ul>
  );
}
