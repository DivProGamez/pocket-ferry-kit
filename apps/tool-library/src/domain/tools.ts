/**
 * Tool Library domain (Opus, Spec 5). Pure, theme-independent, unit-tested.
 *
 * Loan status is derived from causal history, never from wall-clock time:
 *   a lend L is *superseded* when
 *     - a return R of the same loan has L in its causal past, or
 *     - a resolution X has L in its causal past and did not choose to keep L.
 *   active lends = lends that are not superseded.
 *   0 active → on the shelf · 1 → on loan · >1 → double-lend conflict.
 * Lending locally is blocked while a tool is on loan, so >1 active lends can
 * only arise from devices acting while apart. The reducer never picks a winner.
 */

import type { Conflict, ConflictRule, EventKey, FerryConfig, FerryEvent } from '@pocket-ferry/ferry-core';
import { concurrent, eventKey, happenedBefore, RESOLVE_EVENT_TYPE } from '@pocket-ferry/ferry-core';

export const TOOL_APP_ID = 'pocket-ferry.tool-library';
export const TOOL_SCHEMA_VERSION = 1;

export const TOOL_CATEGORIES = ['Power', 'Hand', 'Measuring', 'Garden', 'Safety', 'Other'] as const;
export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export interface ToolFields {
  name: string;
  category: ToolCategory;
  serial: string;
  location: string;
  notes: string;
}

export type ToolPayload =
  | { toolId: string; fields: ToolFields } // tool/add
  | { toolId: string; fields: Partial<ToolFields> } // tool/edit
  | { toolId: string } // tool/retire
  | { borrowerId: string; name: string; contact: string } // borrower/add
  | { toolId: string; borrowerId: string; loanId: string; due: string; purpose: string } // loan/lend
  | { toolId: string; loanId: string; condition: string; note: string }; // loan/return

export interface LendPayload {
  toolId: string;
  borrowerId: string;
  loanId: string;
  due: string;
  purpose: string;
}
export interface ReturnPayload {
  toolId: string;
  loanId: string;
  condition: string;
  note: string;
}
export interface ResolvePayload {
  conflictId: string;
  outcome: string;
  note: string;
  kind: string;
  entity: string;
  eventKeys: EventKey[];
}

export interface ToolRecord extends ToolFields {
  id: string;
  createdAt: string;
  createdBy: string;
  retired: boolean;
  lends: FerryEvent<LendPayload>[];
  returns: FerryEvent<ReturnPayload>[];
  resolutions: FerryEvent<ResolvePayload>[];
}

export interface Borrower {
  id: string;
  name: string;
  contact: string;
}

export interface ToolState {
  tools: Record<string, ToolRecord>;
  borrowers: Record<string, Borrower>;
  /** Events referring to unknown tools/borrowers — kept, flagged, never rejected. */
  anomalies: string[];
}

export const initialToolState: ToolState = { tools: {}, borrowers: {}, anomalies: [] };

// ─── Reducer (pure, total) ───────────────────────────────────────────────────

export function toolReducer(state: ToolState, e: FerryEvent): ToolState {
  const p = e.payload as Record<string, unknown>;
  switch (e.type) {
    case 'tool/add': {
      const id = String(p['toolId']);
      if (state.tools[id]) return state;
      const f = p['fields'] as ToolFields;
      return {
        ...state,
        tools: {
          ...state.tools,
          [id]: {
            ...f,
            id,
            createdAt: e.at,
            createdBy: e.replica,
            retired: false,
            lends: [],
            returns: [],
            resolutions: [],
          },
        },
      };
    }
    case 'tool/edit': {
      const id = String(p['toolId']);
      const t = state.tools[id];
      if (!t) return { ...state, anomalies: [...state.anomalies, `edit for unknown tool ${id}`] };
      return { ...state, tools: { ...state.tools, [id]: { ...t, ...(p['fields'] as Partial<ToolFields>) } } };
    }
    case 'tool/retire': {
      const id = String(p['toolId']);
      const t = state.tools[id];
      if (!t) return state;
      return { ...state, tools: { ...state.tools, [id]: { ...t, retired: true } } };
    }
    case 'borrower/add': {
      const id = String(p['borrowerId']);
      if (state.borrowers[id]) return state;
      return {
        ...state,
        borrowers: { ...state.borrowers, [id]: { id, name: String(p['name']), contact: String(p['contact'] ?? '') } },
      };
    }
    case 'loan/lend':
    case 'loan/return': {
      const id = String(p['toolId']);
      const t = state.tools[id];
      if (!t) return { ...state, anomalies: [...state.anomalies, `${e.type} for unknown tool ${id}`] };
      const next =
        e.type === 'loan/lend'
          ? { ...t, lends: [...t.lends, e as FerryEvent<LendPayload>] }
          : { ...t, returns: [...t.returns, e as FerryEvent<ReturnPayload>] };
      return { ...state, tools: { ...state.tools, [id]: next } };
    }
    case RESOLVE_EVENT_TYPE: {
      const r = e as FerryEvent<ResolvePayload>;
      if (r.payload.kind !== 'double-lend') return state;
      const t = state.tools[r.payload.entity];
      if (!t) return state;
      return { ...state, tools: { ...state.tools, [t.id]: { ...t, resolutions: [...t.resolutions, r] } } };
    }
    default:
      return state;
  }
}

// ─── Causal loan status ──────────────────────────────────────────────────────

function latest<E extends FerryEvent>(es: E[]): E[] {
  return es.filter((a) => !es.some((b) => b !== a && happenedBefore(a, b)));
}

export function activeLends(tool: ToolRecord): FerryEvent<LendPayload>[] {
  return tool.lends.filter((l) => {
    const returned = tool.returns.some((r) => r.payload.loanId === l.payload.loanId && happenedBefore(l, r));
    if (returned) return false;
    // A lend's fate is decided by the causally-latest decisions that saw it.
    const sawIt = latest(tool.resolutions.filter((x) => happenedBefore(l, x)));
    const overruled = sawIt.some((x) => x.payload.outcome !== `keep:${eventKey(l)}`);
    return !overruled;
  });
}

/**
 * Competing claims about who holds a tool: every active lend, plus every
 * latest resolution that was made without seeing one of those lends. A
 * decision ("it's on the shelf") concurrent with a new lend is a fresh
 * conflict — the earlier decision must not silently win or lose (C6 reopen).
 */
export function holderClaims(tool: ToolRecord): { active: FerryEvent<LendPayload>[]; decisions: FerryEvent<ResolvePayload>[] } {
  const active = activeLends(tool);
  const heads = latest(tool.resolutions);
  // Two concurrent decisions that disagree are competing claims themselves.
  const competing = heads.length > 1 && new Set(heads.map((x) => x.payload.outcome)).size > 1;
  const decisions = competing ? heads : heads.filter((x) => active.some((l) => concurrent(l, x)));
  return { active, decisions };
}

export type LoanStatus =
  | { kind: 'available' }
  | { kind: 'on-loan'; lend: FerryEvent<LendPayload> }
  | { kind: 'conflict'; lends: FerryEvent<LendPayload>[] };

export function loanStatus(tool: ToolRecord, openConflictEntities?: ReadonlySet<string>): LoanStatus {
  const { active, decisions } = holderClaims(tool);
  if (active.length + decisions.length > 1 || openConflictEntities?.has(tool.id)) {
    return { kind: 'conflict', lends: active.length > 0 ? active : tool.lends.slice(-2) };
  }
  if (active.length === 1) return { kind: 'on-loan', lend: active[0]! };
  return { kind: 'available' };
}

export const doubleLendRule: ConflictRule<ToolState> = {
  name: 'double-lend',
  detect(_events, state): ReadonlyArray<Conflict> {
    const out: Conflict[] = [];
    for (const tool of Object.values(state.tools)) {
      const { active, decisions } = holderClaims(tool);
      if (active.length + decisions.length > 1) {
        const keys = [...active, ...decisions].map(eventKey).sort();
        out.push({ id: `double-lend:${tool.id}:${keys.join(',')}`, kind: 'double-lend', entity: tool.id, eventKeys: keys });
      }
    }
    return out;
  },
};

// ─── Validation (structural, per event) ──────────────────────────────────────

const str = (v: unknown, max = 500) => typeof v === 'string' && v.length <= max;
const id = (v: unknown) => typeof v === 'string' && /^[a-z0-9-]{4,64}$/i.test(v);

export function validateToolEvent(e: FerryEvent<unknown>): string | null {
  const p = e.payload as Record<string, unknown> | null;
  if (!p || typeof p !== 'object') return 'payload must be an object';
  switch (e.type) {
    case 'tool/add': {
      const f = p['fields'] as Record<string, unknown> | undefined;
      if (!id(p['toolId']) || !f) return 'tool/add needs toolId and fields';
      if (!str(f['name'], 120) || String(f['name']).trim() === '') return 'tool name is required (max 120)';
      if (!TOOL_CATEGORIES.includes(f['category'] as ToolCategory)) return 'unknown category';
      if (!str(f['serial'], 80) || !str(f['location'], 120) || !str(f['notes'], 1000)) return 'field too long';
      return null;
    }
    case 'tool/edit':
      return id(p['toolId']) && p['fields'] && typeof p['fields'] === 'object' ? null : 'tool/edit malformed';
    case 'tool/retire':
      return id(p['toolId']) ? null : 'tool/retire malformed';
    case 'borrower/add':
      return id(p['borrowerId']) && str(p['name'], 120) && String(p['name']).trim() !== '' && str(p['contact'], 120)
        ? null
        : 'borrower/add needs a name (max 120)';
    case 'loan/lend':
      return id(p['toolId']) && id(p['borrowerId']) && id(p['loanId']) && str(p['due'], 40) && str(p['purpose'], 500)
        ? null
        : 'loan/lend malformed';
    case 'loan/return':
      return id(p['toolId']) && id(p['loanId']) && str(p['condition'], 40) && str(p['note'], 500) ? null : 'loan/return malformed';
    case RESOLVE_EVENT_TYPE:
      return str(p['conflictId'], 4000) && str(p['outcome'], 200) && str(p['note'], 500) ? null : 'resolution malformed';
    default:
      return `unknown event type ${e.type}`;
  }
}

export const toolLibraryConfig: FerryConfig<ToolState> = {
  appId: TOOL_APP_ID,
  schemaVersion: TOOL_SCHEMA_VERSION,
  reducer: toolReducer,
  validate: validateToolEvent,
  conflictRules: [doubleLendRule],
  initialState: initialToolState,
};

// ─── Commands (domain checks before committing) ──────────────────────────────

export function newId(prefix: string): string {
  const b = new Uint8Array(6);
  globalThis.crypto.getRandomValues(b);
  return `${prefix}-${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export class DomainError extends Error {}

export function checkCanLend(state: ToolState, toolId: string, openConflictEntities: ReadonlySet<string>): void {
  const tool = state.tools[toolId];
  if (!tool) throw new DomainError('That tool does not exist on this device.');
  if (tool.retired) throw new DomainError('This tool is retired.');
  const s = loanStatus(tool, openConflictEntities);
  if (s.kind === 'on-loan') {
    const who = state.borrowers[s.lend.payload.borrowerId]?.name ?? 'someone';
    throw new DomainError(`Already on loan to ${who}. Record the return first.`);
  }
  if (s.kind === 'conflict') throw new DomainError('This tool has an open conflict. Resolve it before lending again.');
}

export function checkCanReturn(state: ToolState, toolId: string, openConflictEntities: ReadonlySet<string>): FerryEvent<LendPayload> {
  const tool = state.tools[toolId];
  if (!tool) throw new DomainError('That tool does not exist on this device.');
  const s = loanStatus(tool, openConflictEntities);
  if (s.kind === 'conflict') throw new DomainError('Resolve the conflict first — it decides who actually has this tool.');
  if (s.kind !== 'on-loan') throw new DomainError('This tool is already on the shelf.');
  return s.lend;
}

/** Human summary for the conflict screen: "lent twice while devices were apart". */
export function describeDoubleLend(state: ToolState, conflict: Conflict) {
  const tool = state.tools[conflict.entity];
  const candidates = (tool?.lends ?? [])
    .filter((l) => conflict.eventKeys.includes(eventKey(l)))
    .map((l) => ({
      key: eventKey(l),
      borrower: state.borrowers[l.payload.borrowerId]?.name ?? 'Unknown borrower',
      due: l.payload.due,
      purpose: l.payload.purpose,
      recordedAt: l.at,
      device: l.replica,
      seq: l.seq,
    }));
  const priorDecisions = (tool?.resolutions ?? [])
    .filter((x) => conflict.eventKeys.includes(eventKey(x)))
    .map((x) => ({ key: eventKey(x), outcome: x.payload.outcome, note: x.payload.note, recordedAt: x.at, device: x.replica }));
  return { tool, candidates, priorDecisions };
}
