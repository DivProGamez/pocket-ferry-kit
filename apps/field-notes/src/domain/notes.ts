/**
 * Field Notes domain (Opus, Spec 6). Pure, theme-independent, unit-tested.
 *
 * Each note field is a multi-value register over causal history:
 *   writes(note, field) = the create event + edits of that field + resolutions of that field
 *   heads = writes not in the causal past of another write
 *   1 head (or all heads equal) → that value; >1 differing heads → same-field conflict.
 * Concurrent edits to *different* fields merge automatically (badge shown).
 * A delete concurrent with an edit is an edit/delete conflict.
 */

import type { Conflict, ConflictRule, EventKey, FerryConfig, FerryEvent } from '@pocket-ferry/ferry-core';
import { concurrent, eventKey, happenedBefore, RESOLVE_EVENT_TYPE } from '@pocket-ferry/ferry-core';

export const NOTES_APP_ID = 'pocket-ferry.field-notes';
export const NOTES_SCHEMA_VERSION = 1;

export const NOTE_FIELDS = ['title', 'body', 'category', 'count', 'tags'] as const;
export type NoteField = (typeof NOTE_FIELDS)[number];
export const NOTE_CATEGORIES = ['Observation', 'Wildlife', 'Plant', 'Weather', 'Site check', 'Handover'] as const;

export type NoteValues = { title: string; body: string; category: string; count: number | null; tags: string };

export interface CreatePayload {
  noteId: string;
  values: NoteValues;
}
export interface EditPayload {
  noteId: string;
  field: NoteField;
  value: string | number | null;
}
export interface DeletePayload {
  noteId: string;
}
export interface ResolvePayload {
  conflictId: string;
  outcome: string;
  note: string;
  kind: string;
  entity: string;
  eventKeys: EventKey[];
}

export interface NoteRecord {
  id: string;
  createdAt: string;
  createdBy: string;
  create: FerryEvent<CreatePayload>;
  edits: FerryEvent<EditPayload>[];
  deletes: FerryEvent<DeletePayload>[];
  resolutions: FerryEvent<ResolvePayload>[];
}

export interface NotesState {
  notes: Record<string, NoteRecord>;
  anomalies: string[];
}

export const initialNotesState: NotesState = { notes: {}, anomalies: [] };

export function notesReducer(state: NotesState, e: FerryEvent): NotesState {
  const p = e.payload as Record<string, unknown>;
  const noteId = String(p?.['noteId'] ?? '');
  switch (e.type) {
    case 'note/create': {
      if (state.notes[noteId]) return state;
      return {
        ...state,
        notes: {
          ...state.notes,
          [noteId]: {
            id: noteId,
            createdAt: e.at,
            createdBy: e.replica,
            create: e as FerryEvent<CreatePayload>,
            edits: [],
            deletes: [],
            resolutions: [],
          },
        },
      };
    }
    case 'note/edit':
    case 'note/delete': {
      const n = state.notes[noteId];
      if (!n) return { ...state, anomalies: [...state.anomalies, `${e.type} for unknown note ${noteId}`] };
      const next =
        e.type === 'note/edit'
          ? { ...n, edits: [...n.edits, e as FerryEvent<EditPayload>] }
          : { ...n, deletes: [...n.deletes, e as FerryEvent<DeletePayload>] };
      return { ...state, notes: { ...state.notes, [noteId]: next } };
    }
    case RESOLVE_EVENT_TYPE: {
      const r = e as FerryEvent<ResolvePayload>;
      const target = r.payload.entity.split('#')[0] ?? '';
      const n = state.notes[target];
      if (!n) return state;
      return { ...state, notes: { ...state.notes, [target]: { ...n, resolutions: [...n.resolutions, r] } } };
    }
    default:
      return state;
  }
}

// ─── Field registers ─────────────────────────────────────────────────────────

interface Write {
  event: FerryEvent;
  value: string | number | null;
}

function resolutionValue(n: NoteRecord, r: FerryEvent<ResolvePayload>): string | number | null | undefined {
  const o = r.payload.outcome;
  if (o.startsWith('value:')) {
    try {
      return JSON.parse(o.slice(6)) as string | number | null;
    } catch {
      return undefined;
    }
  }
  if (o.startsWith('use:')) {
    const key = o.slice(4);
    const field = r.payload.entity.split('#')[1] as NoteField;
    const ed = n.edits.find((x) => eventKey(x) === key);
    if (ed) return ed.payload.value;
    if (eventKey(n.create) === key) return n.create.payload.values[field];
  }
  return undefined;
}

export function fieldWrites(n: NoteRecord, field: NoteField): Write[] {
  const writes: Write[] = [{ event: n.create, value: n.create.payload.values[field] }];
  for (const ed of n.edits) if (ed.payload.field === field) writes.push({ event: ed, value: ed.payload.value });
  for (const r of n.resolutions) {
    if (r.payload.kind === 'same-field' && r.payload.entity === `${n.id}#${field}`) {
      const v = resolutionValue(n, r);
      if (v !== undefined) writes.push({ event: r, value: v });
    }
  }
  return writes;
}

export function fieldHeads(n: NoteRecord, field: NoteField): Write[] {
  const ws = fieldWrites(n, field);
  return ws.filter((a) => !ws.some((b) => b !== a && happenedBefore(a.event, b.event)));
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface NoteView {
  id: string;
  values: NoteValues;
  conflictedFields: NoteField[];
  /** Concurrent edits from different devices were merged on different fields. */
  merged: boolean;
  deleted: boolean;
  deleteConflict: boolean;
  updatedAt: string;
  editCount: number;
  devices: string[];
}

export function viewNote(n: NoteRecord): NoteView {
  const values = { ...n.create.payload.values };
  const conflictedFields: NoteField[] = [];
  for (const f of NOTE_FIELDS) {
    const heads = fieldHeads(n, f);
    const distinct = heads.filter((h, i) => heads.findIndex((x) => same(x.value, h.value)) === i);
    // Display the head with the highest canonical position; flagged if conflicting.
    const shown = [...heads].sort((a, b) => a.event.lam - b.event.lam || (a.event.replica < b.event.replica ? -1 : 1)).pop();
    (values as Record<string, unknown>)[f] = shown?.value ?? null;
    if (distinct.length > 1) conflictedFields.push(f);
  }
  const editsBy = new Set(n.edits.map((e) => e.replica));
  const merged =
    editsBy.size > 1 &&
    n.edits.some((a) => n.edits.some((b) => a.replica !== b.replica && a.payload.field !== b.payload.field && concurrent(a, b)));
  const del = deleteState(n);
  const all = [n.create, ...n.edits, ...n.deletes, ...n.resolutions];
  return {
    id: n.id,
    values,
    conflictedFields,
    merged,
    deleted: del.deleted,
    deleteConflict: del.conflict,
    updatedAt: all.map((e) => e.at).sort().pop() ?? n.createdAt,
    editCount: n.edits.length,
    devices: [...new Set(all.map((e) => e.replica))],
  };
}

/**
 * Delete semantics:
 *  - "live" deletes are those no edit/delete resolution has seen yet.
 *  - A live delete concurrent with an edit → conflict (keep with edits / delete).
 *  - A live delete with no concurrent edit → deleted.
 *  - Otherwise the latest resolution decides (keep → visible, delete → gone).
 */
function deleteState(n: NoteRecord): { deleted: boolean; conflict: boolean; editKeys: string[]; deleteKeys: string[] } {
  const resolutions = n.resolutions.filter((r) => r.payload.kind === 'edit-delete');
  const live = n.deletes.filter((d) => !resolutions.some((r) => happenedBefore(d, r)));
  if (live.length > 0) {
    const concurrentEdits = n.edits.filter((ed) => live.some((d) => concurrent(ed, d)));
    if (concurrentEdits.length > 0) {
      return { deleted: false, conflict: true, editKeys: concurrentEdits.map(eventKey), deleteKeys: live.map(eventKey) };
    }
    return { deleted: true, conflict: false, editKeys: [], deleteKeys: [] };
  }
  if (resolutions.length === 0) return { deleted: false, conflict: false, editKeys: [], deleteKeys: [] };
  const latest = resolutions.filter((a) => !resolutions.some((b) => b !== a && happenedBefore(a, b)));
  if (new Set(latest.map((r) => r.payload.outcome)).size > 1) {
    // Two devices decided differently at the same time: ask again.
    return { deleted: false, conflict: true, editKeys: [], deleteKeys: latest.map(eventKey) };
  }
  return { deleted: !latest.every((r) => r.payload.outcome === 'keep'), conflict: false, editKeys: [], deleteKeys: [] };
}

export const sameFieldRule: ConflictRule<NotesState> = {
  name: 'same-field',
  detect(_events, state) {
    const out: Conflict[] = [];
    for (const n of Object.values(state.notes)) {
      for (const f of NOTE_FIELDS) {
        const heads = fieldHeads(n, f);
        const distinct = new Set(heads.map((h) => JSON.stringify(h.value)));
        if (heads.length > 1 && distinct.size > 1) {
          const keys = heads.map((h) => eventKey(h.event)).sort();
          out.push({ id: `same-field:${n.id}#${f}:${keys.join(',')}`, kind: 'same-field', entity: `${n.id}#${f}`, eventKeys: keys });
        }
      }
    }
    return out;
  },
};

export const editDeleteRule: ConflictRule<NotesState> = {
  name: 'edit-delete',
  detect(_events, state) {
    const out: Conflict[] = [];
    for (const n of Object.values(state.notes)) {
      const d = deleteState(n);
      if (d.conflict) {
        const keys = [...d.editKeys, ...d.deleteKeys].sort() as EventKey[];
        out.push({ id: `edit-delete:${n.id}:${keys.join(',')}`, kind: 'edit-delete', entity: `${n.id}#delete`, eventKeys: keys });
      }
    }
    return out;
  },
};

const str = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
const okId = (v: unknown) => typeof v === 'string' && /^[a-z0-9-]{4,64}$/i.test(v);

export function validateNoteValue(field: NoteField, value: unknown): string | null {
  switch (field) {
    case 'title':
      return str(value, 160) ? null : 'title too long (max 160)';
    case 'body':
      return str(value, 20000) ? null : 'note text too long (max 20 000 characters)';
    case 'category':
      return str(value, 40) ? null : 'category too long';
    case 'tags':
      return str(value, 200) ? null : 'tags too long';
    case 'count':
      return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1e6)
        ? null
        : 'count must be a whole number';
  }
}

export function validateNoteEvent(e: FerryEvent<unknown>): string | null {
  const p = e.payload as Record<string, unknown> | null;
  if (!p || typeof p !== 'object') return 'payload must be an object';
  switch (e.type) {
    case 'note/create': {
      if (!okId(p['noteId'])) return 'bad note id';
      const v = p['values'] as Record<string, unknown> | undefined;
      if (!v) return 'missing values';
      if (typeof v['title'] !== 'string' || v['title'].trim() === '') return 'a title is required';
      for (const f of NOTE_FIELDS) {
        const err = validateNoteValue(f, v[f]);
        if (err) return err;
      }
      return null;
    }
    case 'note/edit':
      if (!okId(p['noteId']) || !NOTE_FIELDS.includes(p['field'] as NoteField)) return 'note/edit malformed';
      return validateNoteValue(p['field'] as NoteField, p['value']);
    case 'note/delete':
      return okId(p['noteId']) ? null : 'note/delete malformed';
    case RESOLVE_EVENT_TYPE:
      return str(p['conflictId'], 4000) && str(p['outcome'], 21000) && str(p['note'], 500) ? null : 'resolution malformed';
    default:
      return `unknown event type ${e.type}`;
  }
}

export const fieldNotesConfig: FerryConfig<NotesState> = {
  appId: NOTES_APP_ID,
  schemaVersion: NOTES_SCHEMA_VERSION,
  reducer: notesReducer,
  validate: validateNoteEvent,
  conflictRules: [sameFieldRule, editDeleteRule],
  initialState: initialNotesState,
};

export function newNoteId(): string {
  const b = new Uint8Array(6);
  globalThis.crypto.getRandomValues(b);
  return `note-${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Candidates for a same-field conflict, for the side-by-side compare view. */
export function describeFieldConflict(state: NotesState, conflict: Conflict) {
  const [noteId = '', field = 'title'] = conflict.entity.split('#');
  const n = state.notes[noteId];
  if (!n) return null;
  const heads = fieldHeads(n, field as NoteField);
  return {
    note: n,
    field: field as NoteField,
    candidates: heads.map((h) => ({ key: eventKey(h.event), value: h.value, device: h.event.replica, recordedAt: h.event.at })),
  };
}

/** Edits that differ from the stored value — only changed fields become events. */
export function diffValues(before: NoteValues, after: NoteValues): Array<{ field: NoteField; value: string | number | null }> {
  return NOTE_FIELDS.filter((f) => !same(before[f], after[f])).map((f) => ({ field: f, value: after[f] }));
}
