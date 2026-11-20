/**
 * Field Notes domain + kit integration tests (Opus). Same shared kit as Tool Library.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createFerry, MemoryStorage, createMemoryBacking, statesEqual, eventKey } from '@pocket-ferry/ferry-core';
import type { Ferry, MemoryBacking } from '@pocket-ferry/ferry-core';
import { fieldNotesConfig, viewNote, describeFieldConflict, diffValues, NOTE_FIELDS } from '../notes.js';
import type { NotesState, NoteValues } from '../notes.js';

type R = Ferry<NotesState>;
const open = (bk?: MemoryBacking) => createFerry(fieldNotesConfig, new MemoryStorage(bk));
const sync = (from: R, to: R) => to.import(from.exportFor(to.hello()).bytes);
const base: NoteValues = { title: 'Heron at the weir', body: 'Two adults fishing', category: 'Wildlife', count: 2, tags: 'river' };
const view = (r: R, id = 'note-1') => viewNote(r.getState().notes[id]!);

async function twoDevices() {
  const a = await open();
  const b = await open();
  await a.commit('note/create', { noteId: 'note-1', values: base });
  await sync(a, b);
  return { a, b };
}

describe('Field Notes: create, edit, history', () => {
  it('creates and edits individual fields, keeping full history', async () => {
    const a = await open();
    await a.commit('note/create', { noteId: 'note-1', values: base });
    for (const d of diffValues(base, { ...base, count: 3 })) await a.commit('note/edit', { noteId: 'note-1', ...d });
    const v = view(a);
    expect(v.values.count).toBe(3);
    expect(v.editCount).toBe(1);
    expect(v.conflictedFields).toEqual([]);
  });

  it('only changed fields produce events', () => {
    expect(diffValues(base, { ...base, title: 'Grey heron', tags: 'river,bird' }).map((d) => d.field)).toEqual(['title', 'tags']);
  });

  it('validates input (title required, count whole number)', async () => {
    const a = await open();
    await expect(a.commit('note/create', { noteId: 'note-2', values: { ...base, title: ' ' } })).rejects.toThrow(/title/);
    await expect(a.commit('note/create', { noteId: 'note-2', values: { ...base, count: 1.5 } })).rejects.toThrow(/whole/);
  });
});

describe('Field Notes: cross-device merges and conflicts', () => {
  it('concurrent edits to different fields merge automatically with a badge', async () => {
    const { a, b } = await twoDevices();
    await a.commit('note/edit', { noteId: 'note-1', field: 'count', value: 3 });
    await b.commit('note/edit', { noteId: 'note-1', field: 'body', value: 'Two adults, one juvenile' });
    await sync(a, b);
    await sync(b, a);
    for (const r of [a, b]) {
      const v = view(r);
      expect(v.values.count).toBe(3);
      expect(v.values.body).toBe('Two adults, one juvenile');
      expect(v.merged).toBe(true);
      expect(r.getConflicts()).toHaveLength(0);
    }
  });

  it('concurrent edits to the same field conflict and show both candidates', async () => {
    const { a, b } = await twoDevices();
    await a.commit('note/edit', { noteId: 'note-1', field: 'count', value: 3 });
    await b.commit('note/edit', { noteId: 'note-1', field: 'count', value: 4 });
    await sync(a, b);
    await sync(b, a);
    expect(a.getConflicts()).toHaveLength(1);
    expect(b.getConflicts()[0]!.id).toBe(a.getConflicts()[0]!.id);
    const d = describeFieldConflict(a.getState(), a.getConflicts()[0]!)!;
    expect(d.field).toBe('count');
    expect(d.candidates.map((c) => c.value).sort()).toEqual([3, 4]);
    expect(view(a).conflictedFields).toEqual(['count']);
  });

  it('"use this" and "enter a combined value" resolutions converge', async () => {
    const { a, b } = await twoDevices();
    await a.commit('note/edit', { noteId: 'note-1', field: 'title', value: 'Grey heron' });
    await b.commit('note/edit', { noteId: 'note-1', field: 'title', value: 'Heron (juvenile?)' });
    await sync(a, b);
    await sync(b, a);
    const c = a.getConflicts()[0]!;
    await a.resolve(c.id, `value:${JSON.stringify('Grey heron (juvenile?)')}`, 'Merged both observations');
    expect(view(a).values.title).toBe('Grey heron (juvenile?)');
    expect(a.getConflicts()).toHaveLength(0);
    await sync(a, b);
    expect(view(b).values.title).toBe('Grey heron (juvenile?)');
    expect(b.getConflicts()).toHaveLength(0);

    // A later edit simply supersedes the resolution.
    await b.commit('note/edit', { noteId: 'note-1', field: 'title', value: 'Grey heron' });
    await sync(b, a);
    expect(view(a).values.title).toBe('Grey heron');
    expect(a.getConflicts()).toHaveLength(0);
  });

  it('edit vs delete asks "keep with edits" or "delete"', async () => {
    const { a, b } = await twoDevices();
    await a.commit('note/delete', { noteId: 'note-1' });
    await b.commit('note/edit', { noteId: 'note-1', field: 'count', value: 5 });
    await sync(a, b);
    await sync(b, a);
    expect(a.getConflicts().map((c) => c.kind)).toEqual(['edit-delete']);
    expect(view(a).deleteConflict).toBe(true);
    await a.resolve(a.getConflicts()[0]!.id, 'keep', 'Still relevant');
    expect(view(a).deleted).toBe(false);
    expect(view(a).values.count).toBe(5);
    // Deleting again later is a plain delete, not a new conflict.
    await a.commit('note/delete', { noteId: 'note-1' });
    expect(view(a).deleted).toBe(true);
    expect(a.getConflicts()).toHaveLength(0);
  });

  it('concurrent "keep" and "delete" decisions reopen the question instead of silently deleting', async () => {
    const { a, b } = await twoDevices();
    await a.commit('note/delete', { noteId: 'note-1' });
    await b.commit('note/edit', { noteId: 'note-1', field: 'body', value: 'more' });
    await sync(a, b);
    await sync(b, a);
    const c = a.getConflicts()[0]!;
    await a.resolve(c.id, 'delete', 'a: remove it');
    await b.resolve(c.id, 'keep', 'b: keep it');
    await sync(a, b);
    await sync(b, a);
    expect(a.getConflicts().map((x) => x.kind)).toEqual(['edit-delete']);
    expect(view(a).deleted).toBe(false);
    await a.resolve(a.getConflicts()[0]!.id, 'keep', 'Agreed to keep');
    await sync(a, b);
    expect(b.getConflicts()).toHaveLength(0);
    expect(view(b).deleted).toBe(false);
  });

  it('a delete with no concurrent edit just deletes', async () => {
    const { a, b } = await twoDevices();
    await a.commit('note/delete', { noteId: 'note-1' });
    await sync(a, b);
    expect(view(b).deleted).toBe(true);
    expect(b.getConflicts()).toHaveLength(0);
  });
});

describe('Field Notes: randomised 3-replica convergence (property)', () => {
  it('random concurrent edits/deletes/syncs/restarts converge to identical state and conflicts', async () => {
    const opArb = fc.oneof(
      fc.record({ t: fc.constant('edit' as const), r: fc.nat(2), f: fc.nat(NOTE_FIELDS.length - 1), v: fc.nat(3) }),
      fc.record({ t: fc.constant('delete' as const), r: fc.nat(2) }),
      fc.record({ t: fc.constant('sync' as const), from: fc.nat(2), to: fc.nat(2) }),
      fc.record({ t: fc.constant('reopen' as const), r: fc.nat(2) }),
    );
    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 4, maxLength: 30 }), async (ops) => {
        const bks = [createMemoryBacking(), createMemoryBacking(), createMemoryBacking()];
        const reps: R[] = [];
        for (const b of bks) reps.push(await open(b));
        await reps[0]!.commit('note/create', { noteId: 'note-1', values: base });
        await sync(reps[0]!, reps[1]!);
        await sync(reps[0]!, reps[2]!);
        for (const op of ops) {
          if (op.t === 'edit') {
            const r = reps[op.r]!;
            if (view(r).deleted) continue; // the UI cannot edit a deleted note
            const field = NOTE_FIELDS[op.f]!;
            const value = field === 'count' ? op.v : `${field}-${op.v}`;
            await r.commit('note/edit', { noteId: 'note-1', field, value });
          } else if (op.t === 'delete') {
            const r = reps[op.r]!;
            if (!view(r).deleted) await r.commit('note/delete', { noteId: 'note-1' });
          } else if (op.t === 'sync' && op.from !== op.to) {
            await sync(reps[op.from]!, reps[op.to]!);
          } else if (op.t === 'reopen') {
            reps[op.r]!.close();
            reps[op.r] = await open(bks[op.r]);
          }
        }
        for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) await sync(reps[i]!, reps[j]!);
        const [x, y, z] = reps as [R, R, R];
        expect(y.getEvents().map(eventKey).sort()).toEqual(x.getEvents().map(eventKey).sort());
        expect(statesEqual(y.getState(), x.getState())).toBe(true);
        expect(statesEqual(z.getState(), x.getState())).toBe(true);
        expect(view(y)).toEqual(view(x));
        expect(y.getConflicts().map((c) => c.id).sort()).toEqual(x.getConflicts().map((c) => c.id).sort());
        expect(z.getConflicts().map((c) => c.id).sort()).toEqual(x.getConflicts().map((c) => c.id).sort());
      }),
      { numRuns: 40 },
    );
  }, 120_000);
});
