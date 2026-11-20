/**
 * Tool Library screens (Opus, Spec 5): inventory, empty state, detail with
 * checkout / return, add tool & borrower, conflict decision, demo pane.
 * All data comes from the replica; all rules from ./domain/tools.ts.
 */

import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Drill,
  GitCompareArrows,
  Hammer,
  Leaf,
  MapPin,
  Package,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  Undo2,
  User,
  UserPlus,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Conflict, Ferry, FerryEvent } from '@pocket-ferry/ferry-core';
import { eventKey } from '@pocket-ferry/ferry-core';
import {
  Badge,
  Callout,
  Card,
  ConflictCompare,
  Drawer,
  EmptyState,
  KeyValues,
  Link,
  ToolboxArt,
  formatWhen,
  navigate,
  shortId,
  useDraft,
  useReplica,
  useToast,
} from '@pocket-ferry/ferry-ui';
import type { Candidate, Tone } from '@pocket-ferry/ferry-ui';
import {
  DomainError,
  TOOL_CATEGORIES,
  checkCanLend,
  checkCanReturn,
  describeDoubleLend,
  loanStatus,
  newId,
} from './domain/tools.js';
import type { LendPayload, LoanStatus, ToolCategory, ToolFields, ToolRecord, ToolState } from './domain/tools.js';

export const CATEGORY_ICON: Record<ToolCategory, LucideIcon> = {
  Power: Drill,
  Hand: Hammer,
  Measuring: Ruler,
  Garden: Leaf,
  Safety: ShieldCheck,
  Other: Wrench,
};

const STATUS_TONE: Record<LoanStatus['kind'], Tone> = { available: 'success', 'on-loan': 'danger', conflict: 'warning' };

function useTools() {
  const r = useReplica<ToolState>();
  const conflictEntities = useMemo(() => new Set(r.conflicts.map((c) => c.entity)), [r.conflicts]);
  return { ...r, conflictEntities };
}

export function StatusLabel({ tool, state, conflictEntities }: { tool: ToolRecord; state: ToolState; conflictEntities: ReadonlySet<string> }) {
  const s = loanStatus(tool, conflictEntities);
  if (s.kind === 'available') return <Badge tone="success" icon={CheckCircle2}>Available</Badge>;
  if (s.kind === 'on-loan') return <Badge tone="danger" icon={User}>On loan to {state.borrowers[s.lend.payload.borrowerId]?.name ?? 'unknown'}</Badge>;
  return <Badge tone="warning" icon={GitCompareArrows}>Conflict — lent twice</Badge>;
}

// ─── Inventory (08) / empty (09) ─────────────────────────────────────────────

type StatusFilter = 'all' | 'available' | 'on-loan' | 'conflict';

export function InventoryScreen({ query }: { query: URLSearchParams }) {
  const { state, conflictEntities } = useTools();
  const [q, setQ] = useState(query.get('q') ?? '');
  const [cat, setCat] = useState<'All' | ToolCategory>('All');
  const [statusF, setStatusF] = useState<StatusFilter>('all');
  const [adding, setAdding] = useState(query.get('new') === '1');
  const [addingBorrower, setAddingBorrower] = useState(false);

  const tools = Object.values(state.tools).filter((t) => !t.retired);
  const counts = { available: 0, 'on-loan': 0, conflict: 0 } as Record<LoanStatus['kind'], number>;
  for (const t of tools) counts[loanStatus(t, conflictEntities).kind]++;
  const shown = tools
    .filter((t) => cat === 'All' || t.category === cat)
    .filter((t) => statusF === 'all' || loanStatus(t, conflictEntities).kind === statusF)
    .filter((t) => !q.trim() || `${t.name} ${t.serial} ${t.location} ${t.notes}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (tools.length === 0) {
    return (
      <>
        <Card className="pf-empty-card">
          <EmptyState
            art={<ToolboxArt />}
            title="No tools yet"
            action={
              <button className="pf-btn pf-btn-primary pf-btn-lg" onClick={() => setAdding(true)} data-testid="add-first-tool">
                <Plus size={20} aria-hidden /> Add tool
              </button>
            }
          >
            Your tool library is empty. Add your first tool to start lending — or receive a library from another device.
          </EmptyState>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <Link to="/receive" className="pf-btn pf-btn-ghost">Receive from another device</Link>
          </div>
        </Card>
        <AddToolDrawer open={adding} onClose={() => setAdding(false)} />
      </>
    );
  }

  return (
    <div>
      <div className="pf-page-head">
        <div>
          <h1>Tool Library</h1>
          <p>Shared workshop inventory. Lending a tool that is already out is blocked on this device; lends made on two devices while apart become a conflict you decide.</p>
        </div>
        <div className="pf-actions">
          <button className="pf-btn pf-btn-secondary" onClick={() => setAddingBorrower(true)}>
            <UserPlus size={18} aria-hidden /> Add borrower
          </button>
          <button className="pf-btn pf-btn-primary" onClick={() => setAdding(true)} data-testid="add-tool">
            <Plus size={18} aria-hidden /> Add tool
          </button>
        </div>
      </div>
      <div className="pf-split">
        <div className="pf-stack">
          <div className="pf-card pf-card-tight" style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="pf-search" style={{ flex: '1 1 260px', display: 'block' }}>
              <Search size={18} aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools…" aria-label="Search tools" style={{ paddingRight: 16 }} />
            </div>
            <div className="pf-filters" role="group" aria-label="Category">
              {(['All', ...TOOL_CATEGORIES] as const).map((c) => (
                <button key={c} className="pf-filter" aria-pressed={cat === c} onClick={() => setCat(c)}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <Card>
              <EmptyState title="No tools match">Try another search or filter.</EmptyState>
            </Card>
          ) : (
            <ul className="pf-grid-auto" style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label="Tools">
              {shown.map((t) => (
                <li key={t.id}>
                  <ToolCard tool={t} state={state} conflictEntities={conflictEntities} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="pf-stack">
          <Card title="Inventory" icon={Package}>
            <div className="pf-filters" role="group" aria-label="Status" style={{ marginBottom: 'var(--sp-4)' }}>
              {(
                [
                  ['all', `All ${tools.length}`],
                  ['available', `Available ${counts.available}`],
                  ['on-loan', `On loan ${counts['on-loan']}`],
                  ['conflict', `Conflict ${counts.conflict}`],
                ] as Array<[StatusFilter, string]>
              ).map(([k, l]) => (
                <button key={k} className="pf-filter" aria-pressed={statusF === k} onClick={() => setStatusF(k)}>
                  {l}
                </button>
              ))}
            </div>
            {counts.conflict > 0 ? (
              <Callout tone="warning" title={`${counts.conflict} tool${counts.conflict === 1 ? ' was' : 's were'} lent twice while devices were apart`}>
                <p>
                  <Link to="/conflicts">Decide who actually has {counts.conflict === 1 ? 'it' : 'them'}</Link>
                </p>
              </Callout>
            ) : null}
          </Card>
          <Card title="Borrowers" icon={User} action={<button className="pf-btn pf-btn-ghost pf-btn-sm" onClick={() => setAddingBorrower(true)}><UserPlus size={16} aria-hidden /> Add</button>}>
            {Object.keys(state.borrowers).length === 0 ? (
              <p className="pf-muted">No borrowers yet. Add the people who borrow tools.</p>
            ) : (
              <ul className="pf-list" style={{ gap: 'var(--sp-2)' }}>
                {Object.values(state.borrowers)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((b) => {
                    const holding = tools.filter((t) => {
                      const s = loanStatus(t, conflictEntities);
                      return s.kind === 'on-loan' && s.lend.payload.borrowerId === b.id;
                    });
                    return (
                      <li key={b.id} className="pf-row" style={{ minHeight: 52 }}>
                        <span className="pf-row-icon" data-tone="violet"><User size={18} aria-hidden /></span>
                        <span className="pf-row-main">
                          <span className="pf-row-title" style={{ display: 'block' }}>{b.name}</span>
                          <span className="pf-row-sub" style={{ display: 'block' }}>{b.contact || 'No contact'} · {holding.length ? `has ${holding.map((t) => t.name).join(', ')}` : 'nothing borrowed'}</span>
                        </span>
                      </li>
                    );
                  })}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <button className="pf-btn pf-btn-primary pf-fab" onClick={() => setAdding(true)} aria-label="Add tool">
        <Plus size={20} aria-hidden />
      </button>
      <AddToolDrawer open={adding} onClose={() => setAdding(false)} />
      <AddBorrowerDrawer open={addingBorrower} onClose={() => setAddingBorrower(false)} />
    </div>
  );
}

function ToolCard({ tool, state, conflictEntities }: { tool: ToolRecord; state: ToolState; conflictEntities: ReadonlySet<string> }) {
  const Icon = CATEGORY_ICON[tool.category] ?? Wrench;
  const s = loanStatus(tool, conflictEntities);
  return (
    <Link to={`/tools/${tool.id}`} className="pf-row" style={{ minHeight: 108, padding: 'var(--sp-4)' }} data-testid="tool-card">
      <span className="pf-thumb" data-tone={STATUS_TONE[s.kind] === 'danger' ? 'violet' : 'accent'}>
        <Icon size={28} aria-hidden />
      </span>
      <span className="pf-row-main">
        <span className="pf-row-title" style={{ display: 'block', fontSize: 'var(--fs-lg)' }}>{tool.name}</span>
        <span className="pf-row-sub" style={{ display: 'block', marginBottom: 6 }}>
          {tool.category}
          {tool.serial ? ` · ${tool.serial}` : ''}
          {tool.location ? ` · ${tool.location}` : ''}
        </span>
        <StatusLabel tool={tool} state={state} conflictEntities={conflictEntities} />
      </span>
      <ChevronRight size={20} aria-hidden className="pf-muted" />
    </Link>
  );
}

const EMPTY_TOOL: ToolFields = { name: '', category: 'Power', serial: '', location: '', notes: '' };

function AddToolDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ferry } = useReplica<ToolState>();
  const toast = useToast();
  const { draft, setDraft, clear, restored } = useDraft<ToolFields>('tool-new', EMPTY_TOOL);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof ToolFields, v: string) => setDraft({ ...draft, [k]: v });
  return (
    <Drawer open={open} onClose={onClose} title="Add a tool">
      <form
        className="pf-stack pf-stack-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            const toolId = newId('tool');
            await ferry.commit('tool/add', { toolId, fields: { ...draft, name: draft.name.trim() } });
            clear();
            setDraft(EMPTY_TOOL);
            toast({ tone: 'success', title: `${draft.name.trim()} added`, body: 'Saved on this device.' });
            onClose();
            navigate(`/tools/${toolId}`);
          } catch (err) {
            setError((err as Error).message.replace(/^Invalid tool\/add: /, ''));
          }
        }}
      >
        {restored && draft.name ? <Callout tone="info" title="Unsaved draft restored" /> : null}
        <div className="pf-field">
          <label htmlFor="t-name">Name</label>
          <input id="t-name" className="pf-input" value={draft.name} onChange={(e) => set('name', e.target.value)} required maxLength={120} placeholder="e.g. Cordless drill XR-18" aria-invalid={!!error} />
        </div>
        <div className="pf-form-grid">
          <div className="pf-field">
            <label htmlFor="t-cat">Category</label>
            <select id="t-cat" className="pf-select" value={draft.category} onChange={(e) => set('category', e.target.value)}>
              {TOOL_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="pf-field">
            <label htmlFor="t-serial">Serial / model</label>
            <input id="t-serial" className="pf-input" value={draft.serial} onChange={(e) => set('serial', e.target.value)} maxLength={80} />
          </div>
          <div className="pf-field pf-span-2">
            <label htmlFor="t-loc"><MapPin size={14} aria-hidden /> Usual location</label>
            <input id="t-loc" className="pf-input" value={draft.location} onChange={(e) => set('location', e.target.value)} maxLength={120} placeholder="e.g. Shed, shelf 2" />
          </div>
          <div className="pf-field pf-span-2">
            <label htmlFor="t-notes">Notes</label>
            <textarea id="t-notes" className="pf-textarea" style={{ minHeight: 90 }} value={draft.notes} onChange={(e) => set('notes', e.target.value)} maxLength={1000} />
          </div>
        </div>
        {error ? <p className="pf-error-text" role="alert">{error}</p> : null}
        <button className="pf-btn pf-btn-primary pf-btn-lg" type="submit" data-testid="save-tool">
          <Plus size={18} aria-hidden /> Save tool
        </button>
      </form>
    </Drawer>
  );
}

function AddBorrowerDrawer({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded?: (id: string) => void }) {
  const { ferry } = useReplica<ToolState>();
  const toast = useToast();
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Drawer open={open} onClose={onClose} title="Add a borrower">
      <form
        className="pf-stack pf-stack-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const borrowerId = newId('bor');
            await ferry.commit('borrower/add', { borrowerId, name: name.trim(), contact: contact.trim() });
            toast({ tone: 'success', title: `${name.trim()} added` });
            setName('');
            setContact('');
            onAdded?.(borrowerId);
            onClose();
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <div className="pf-field">
          <label htmlFor="b-name">Name</label>
          <input id="b-name" className="pf-input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        </div>
        <div className="pf-field">
          <label htmlFor="b-contact">Contact (optional)</label>
          <input id="b-contact" className="pf-input" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} placeholder="Phone, flat number…" />
          <span className="pf-hint">Shared with every device you sync with. Do not store sensitive details.</span>
        </div>
        {error ? <p className="pf-error-text" role="alert">{error}</p> : null}
        <button className="pf-btn pf-btn-primary" type="submit" data-testid="save-borrower">
          <UserPlus size={18} aria-hidden /> Save borrower
        </button>
      </form>
    </Drawer>
  );
}

// ─── Detail + checkout (10) ──────────────────────────────────────────────────

function inDays(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export function ToolDetailScreen({ id }: { id: string }) {
  const { ferry, state, conflicts, conflictEntities } = useTools();
  const toast = useToast();
  const tool = state.tools[id];
  const { draft, setDraft, clear } = useDraft(`checkout-${id}`, { borrowerId: '', due: inDays(7), purpose: '' });
  const [ret, setRet] = useState({ condition: 'Good', note: '' });
  const [error, setError] = useState<string | null>(null);
  const [addingBorrower, setAddingBorrower] = useState(false);
  const [editing, setEditing] = useState(false);

  if (!tool) {
    return (
      <Card>
        <EmptyState title="Tool not found" action={<Link to="/tools" className="pf-btn pf-btn-secondary">Back to inventory</Link>}>
          It may not have reached this device yet.
        </EmptyState>
      </Card>
    );
  }
  const s = loanStatus(tool, conflictEntities);
  const Icon = CATEGORY_ICON[tool.category] ?? Wrench;
  const conflict = conflicts.find((c) => c.entity === tool.id);
  const borrowers = Object.values(state.borrowers).sort((a, b) => a.name.localeCompare(b.name));
  const timeline: Array<{ e: FerryEvent; label: string; tone: Tone; icon: LucideIcon }> = [
    ...tool.lends.map((l) => ({ e: l as FerryEvent, label: `Lent to ${state.borrowers[l.payload.borrowerId]?.name ?? 'unknown'}${l.payload.due ? ` · due ${l.payload.due}` : ''}${l.payload.purpose ? ` · ${l.payload.purpose}` : ''}`, tone: 'violet' as Tone, icon: User })),
    ...tool.returns.map((r) => ({ e: r as FerryEvent, label: `Returned · ${r.payload.condition}${r.payload.note ? ` · ${r.payload.note}` : ''}`, tone: 'success' as Tone, icon: Undo2 })),
    ...tool.resolutions.map((x) => ({ e: x as FerryEvent, label: `Decision: ${x.payload.outcome === 'shelf' ? 'on the shelf' : `${state.borrowers[tool.lends.find((l) => `keep:${eventKey(l)}` === x.payload.outcome)?.payload.borrowerId ?? '']?.name ?? 'kept one loan'} has it`} — “${x.payload.note}”`, tone: 'warning' as Tone, icon: GitCompareArrows })),
  ].sort((a, b) => b.e.lam - a.e.lam || (a.e.replica < b.e.replica ? 1 : -1));

  return (
    <div className="pf-stack">
      <div className="pf-page-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-4)' }}>
          <button className="pf-icon-btn" aria-label="Back to inventory" onClick={() => navigate('/tools')}>
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 style={{ fontSize: 'var(--fs-2xl)' }}>{s.kind === 'available' ? 'Check out tool' : s.kind === 'on-loan' ? 'Record return' : 'Tool in conflict'}</h1>
            <p style={{ marginTop: 2 }}>{tool.name}</p>
          </div>
        </div>
      </div>
      <div className="pf-split">
        <div className="pf-stack">
          <Card>
            <div style={{ display: 'flex', gap: 'var(--sp-5)', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="pf-thumb" style={{ width: 96, height: 96 }} data-tone="accent">
                <Icon size={48} aria-hidden />
              </span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <h2 style={{ fontSize: 'var(--fs-2xl)' }}>{tool.name}</h2>
                <p className="pf-muted" style={{ margin: '4px 0 10px' }}>
                  {tool.category}
                  {tool.serial ? ` · ${tool.serial}` : ''}
                </p>
                <StatusLabel tool={tool} state={state} conflictEntities={conflictEntities} />
              </div>
              <button className="pf-btn pf-btn-secondary pf-btn-sm" onClick={() => setEditing(true)}>Edit details</button>
            </div>
            <div style={{ marginTop: 'var(--sp-5)' }}>
              <KeyValues
                rows={[
                  { icon: MapPin, label: 'Usual location', value: tool.location || '—' },
                  { icon: ClipboardList, label: 'Notes', value: tool.notes || '—' },
                  { icon: CalendarDays, label: 'Added', value: `${formatWhen(tool.createdAt)} on device ${shortId(tool.createdBy)}` },
                ]}
              />
            </div>
          </Card>
          <Card title="Loan history" icon={ClipboardList}>
            {timeline.length === 0 ? (
              <p className="pf-muted">Never lent.</p>
            ) : (
              <ol className="pf-timeline">
                {timeline.map(({ e, label, tone, icon: I }) => (
                  <li key={eventKey(e)} data-tone={tone}>
                    <span className="pf-timeline-dot" data-tone={tone}>
                      <I size={12} aria-hidden />
                    </span>
                    <div style={{ fontWeight: 600 }}>{label}</div>
                    <div className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
                      Device {shortId(e.replica)}{e.replica === ferry.replicaId ? ' (this device)' : ''} · device clock {formatWhen(e.at)}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="pf-stack">
          {s.kind === 'available' ? (
            <Card title="Check out" icon={User}>
              <form
                className="pf-stack pf-stack-sm"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  try {
                    if (!draft.borrowerId) throw new DomainError('Choose a borrower.');
                    checkCanLend(state, tool.id, conflictEntities);
                    await ferry.commit<LendPayload>('loan/lend', { toolId: tool.id, borrowerId: draft.borrowerId, loanId: newId('loan'), due: draft.due, purpose: draft.purpose.trim() });
                    clear();
                    setDraft({ borrowerId: '', due: inDays(7), purpose: '' });
                    toast({ tone: 'success', title: `${tool.name} checked out`, body: `To ${state.borrowers[draft.borrowerId]?.name}. Saved on this device.` });
                  } catch (err) {
                    setError((err as Error).message);
                  }
                }}
              >
                <div className="pf-field">
                  <label htmlFor="c-borrower"><User size={16} aria-hidden /> Borrower</label>
                  <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
                    <select id="c-borrower" className="pf-select" value={draft.borrowerId} onChange={(e) => setDraft({ ...draft, borrowerId: e.target.value })} required data-testid="checkout-borrower">
                      <option value="">Choose…</option>
                      {borrowers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="pf-icon-btn" style={{ width: 44, height: 44 }} aria-label="Add borrower" onClick={() => setAddingBorrower(true)}>
                      <UserPlus size={18} />
                    </button>
                  </div>
                </div>
                <div className="pf-field">
                  <label htmlFor="c-due"><CalendarDays size={16} aria-hidden /> Due date</label>
                  <input id="c-due" type="date" className="pf-input" value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} />
                </div>
                <div className="pf-field">
                  <label htmlFor="c-purpose"><ClipboardList size={16} aria-hidden /> Purpose</label>
                  <textarea id="c-purpose" className="pf-textarea" style={{ minHeight: 110 }} value={draft.purpose} onChange={(e) => setDraft({ ...draft, purpose: e.target.value })} maxLength={500} placeholder="e.g. Fence repair, plot 4" />
                </div>
                {error ? <p className="pf-error-text" role="alert">{error}</p> : null}
                <button className="pf-btn pf-btn-primary pf-btn-lg" type="submit" data-testid="checkout-submit">
                  Check out tool
                </button>
              </form>
            </Card>
          ) : null}

          {s.kind === 'on-loan' ? (
            <Card title={`With ${state.borrowers[s.lend.payload.borrowerId]?.name ?? 'unknown'}`} icon={Undo2}>
              <KeyValues
                rows={[
                  { label: 'Since', value: formatWhen(s.lend.at) },
                  { label: 'Due', value: s.lend.payload.due || '—' },
                  { label: 'Purpose', value: s.lend.payload.purpose || '—' },
                ]}
              />
              <form
                className="pf-stack pf-stack-sm"
                style={{ marginTop: 'var(--sp-4)' }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  try {
                    const lend = checkCanReturn(state, tool.id, conflictEntities);
                    await ferry.commit('loan/return', { toolId: tool.id, loanId: lend.payload.loanId, condition: ret.condition, note: ret.note.trim() });
                    setRet({ condition: 'Good', note: '' });
                    toast({ tone: 'success', title: `${tool.name} is back on the shelf` });
                  } catch (err) {
                    setError((err as Error).message);
                  }
                }}
              >
                <div className="pf-field">
                  <label htmlFor="r-cond">Condition</label>
                  <select id="r-cond" className="pf-select" value={ret.condition} onChange={(e) => setRet({ ...ret, condition: e.target.value })}>
                    {['Good', 'Needs cleaning', 'Damaged', 'Missing parts'].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="pf-field">
                  <label htmlFor="r-note">Note</label>
                  <input id="r-note" className="pf-input" value={ret.note} onChange={(e) => setRet({ ...ret, note: e.target.value })} maxLength={500} />
                </div>
                {error ? <p className="pf-error-text" role="alert">{error}</p> : null}
                <button className="pf-btn pf-btn-primary pf-btn-lg" type="submit" data-testid="return-submit">
                  <Undo2 size={18} aria-hidden /> Record return
                </button>
              </form>
            </Card>
          ) : null}

          {s.kind === 'conflict' ? (
            <Callout tone="warning" title="This tool was lent twice while devices were apart">
              <p>Lending and returning are paused until someone decides who actually has it.</p>
              {conflict ? (
                <Link to={`/conflicts/${encodeURIComponent(conflict.id)}`} className="pf-btn pf-btn-primary" style={{ marginTop: 'var(--sp-3)' }}>
                  <GitCompareArrows size={18} aria-hidden /> Resolve conflict
                </Link>
              ) : null}
            </Callout>
          ) : null}
        </div>
      </div>
      <AddBorrowerDrawer open={addingBorrower} onClose={() => setAddingBorrower(false)} onAdded={(bid) => setDraft({ ...draft, borrowerId: bid })} />
      <EditToolDrawer open={editing} onClose={() => setEditing(false)} tool={tool} />
    </div>
  );
}

function EditToolDrawer({ open, onClose, tool }: { open: boolean; onClose: () => void; tool: ToolRecord }) {
  const { ferry } = useReplica<ToolState>();
  const toast = useToast();
  const [f, setF] = useState<ToolFields>({ name: tool.name, category: tool.category, serial: tool.serial, location: tool.location, notes: tool.notes });
  return (
    <Drawer open={open} onClose={onClose} title="Edit tool">
      <form
        className="pf-stack pf-stack-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          const changed: Partial<ToolFields> = {};
          (Object.keys(f) as Array<keyof ToolFields>).forEach((k) => {
            if (f[k] !== tool[k]) (changed as Record<string, string>)[k] = f[k];
          });
          if (Object.keys(changed).length) await ferry.commit('tool/edit', { toolId: tool.id, fields: changed });
          toast({ tone: 'success', title: 'Tool updated' });
          onClose();
        }}
      >
        <div className="pf-field">
          <label htmlFor="e-name">Name</label>
          <input id="e-name" className="pf-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={120} />
        </div>
        <div className="pf-field">
          <label htmlFor="e-cat">Category</label>
          <select id="e-cat" className="pf-select" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ToolCategory })}>
            {TOOL_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="pf-field">
          <label htmlFor="e-loc">Location</label>
          <input id="e-loc" className="pf-input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} maxLength={120} />
        </div>
        <div className="pf-field">
          <label htmlFor="e-notes">Notes</label>
          <textarea id="e-notes" className="pf-textarea" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={1000} />
        </div>
        <Callout tone="info">
          <p>Detail edits made on two devices at once are merged field by field; the later one in the shared order is shown.</p>
        </Callout>
        <button className="pf-btn pf-btn-primary" type="submit">
          Save changes
        </button>
      </form>
    </Drawer>
  );
}

// ─── Conflict renderer (15, Tool Library) ────────────────────────────────────

export function ToolConflict({ conflict, onDone }: { conflict: Conflict; onDone: () => void }) {
  const { ferry, state } = useReplica<ToolState>();
  const d = describeDoubleLend(state, conflict);
  const name = d.tool?.name ?? 'This tool';
  const candidates: Candidate[] = [
    ...d.candidates.map((c) => ({
      value: `keep:${c.key}`,
      title: `${c.borrower} has it`,
      body: (
        <span className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {c.due ? `Due ${c.due}` : 'No due date'}
          {c.purpose ? ` · “${c.purpose}”` : ''}
        </span>
      ),
      device: c.device,
      recordedAt: c.recordedAt,
      isThisDevice: c.device === ferry.replicaId,
    })),
    { value: 'shelf', title: 'Neither — it’s on the shelf', body: <span className="pf-muted" style={{ fontSize: 'var(--fs-sm)' }}>Both loans end; the tool shows as available.</span> },
  ];
  return (
    <ConflictCompare
      conflict={conflict}
      headline={`${name} was lent ${d.candidates.length > 1 ? 'twice' : 'again'} while devices were apart`}
      sentence="Each device recorded a loan without knowing about the other. Only you know who actually has it."
      candidates={candidates}
      extra={
        d.priorDecisions.length > 0 ? (
          <div style={{ marginBottom: 'var(--sp-4)' }}>
            <Callout tone="info" title="Earlier decisions that did not know about every loan">
              {d.priorDecisions.map((p) => (
                <p key={p.key}>
                  Device {shortId(p.device)}: {p.outcome === 'shelf' ? 'on the shelf' : 'kept a loan'} — “{p.note}”
                </p>
              ))}
            </Callout>
          </div>
        ) : null
      }
      onDone={onDone}
    />
  );
}

// ─── Demo pane ───────────────────────────────────────────────────────────────

export function ToolDemoPane({ ferry }: { ferry: Ferry<ToolState> }) {
  const { state, conflicts } = useReplica(ferry);
  const toast = useToast();
  const ents = new Set(conflicts.map((c) => c.entity));
  const tools = Object.values(state.tools).sort((a, b) => a.name.localeCompare(b.name));
  const borrowers = Object.values(state.borrowers);
  if (tools.length === 0) return <p className="pf-muted">No tools on this device. Load fixtures, or send from the other device.</p>;
  return (
    <ul className="pf-list" style={{ gap: 'var(--sp-2)' }}>
      {tools.map((t) => {
        const s = loanStatus(t, ents);
        return (
          <li key={t.id} className="pf-row" style={{ minHeight: 56 }}>
            <span className="pf-row-main">
              <span className="pf-row-title" style={{ display: 'block' }}>{t.name}</span>
              <StatusLabel tool={t} state={state} conflictEntities={ents} />
            </span>
            {s.kind === 'available' && borrowers.length ? (
              <select
                className="pf-select"
                style={{ width: 150, minHeight: 36 }}
                aria-label={`Lend ${t.name}`}
                value=""
                onChange={async (e) => {
                  try {
                    checkCanLend(state, t.id, ents);
                    await ferry.commit('loan/lend', { toolId: t.id, borrowerId: e.target.value, loanId: newId('loan'), due: inDays(7), purpose: 'Demo' });
                  } catch (err) {
                    toast({ tone: 'danger', title: (err as Error).message });
                  }
                }}
              >
                <option value="">Lend to…</option>
                {borrowers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : s.kind === 'on-loan' ? (
              <button className="pf-btn pf-btn-secondary pf-btn-sm" onClick={() => void ferry.commit('loan/return', { toolId: t.id, loanId: s.lend.payload.loanId, condition: 'Good', note: '' })}>
                Return
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
