/**
 * createFerry API tests (Opus, Spec 2). Uses a tiny "notes counter" domain so
 * the kit is tested independently of either sample app.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  createFerry,
  MemoryStorage,
  IndexedDBStorage,
  createMemoryBacking,
  decodeHello,
  encodeBundle,
  decodeBundle,
  eventKey,
  RESOLVE_EVENT_TYPE,
} from '../index.js';
import type { FerryConfig, FerryEvent, Conflict } from '../index.js';

interface S {
  items: Record<string, string[]>; // item → values set by "set" events
  sets: FerryEvent[];
}

const config: FerryConfig<S> = {
  appId: 'test.kit',
  schemaVersion: 2,
  initialState: { items: {}, sets: [] },
  reducer: (s, e) =>
    e.type === 'set'
      ? {
          items: { ...s.items, [(e.payload as { k: string }).k]: [...(s.items[(e.payload as { k: string }).k] ?? []), (e.payload as { v: string }).v] },
          sets: [...s.sets, e],
        }
      : s,
  validate: (e) => (e.type === 'set' || e.type === RESOLVE_EVENT_TYPE ? null : `unknown type ${e.type}`),
  conflictRules: [
    {
      // Two concurrent "set" events on the same key conflict.
      name: 'concurrent-set',
      detect: (_events, s): Conflict[] => {
        const out: Conflict[] = [];
        const byKey = new Map<string, FerryEvent[]>();
        for (const e of s.sets) {
          const k = (e.payload as { k: string }).k;
          byKey.set(k, [...(byKey.get(k) ?? []), e]);
        }
        for (const [k, es] of byKey) {
          const heads = es.filter((a) => !es.some((b) => b !== a && b.vv[a.replica] !== undefined && (b.vv[a.replica] ?? 0) >= a.seq && b !== a));
          if (heads.length > 1) {
            const keys = heads.map(eventKey).sort();
            out.push({ id: `set:${k}:${keys.join(',')}`, kind: 'concurrent-set', entity: k, eventKeys: keys });
          }
        }
        return out;
      },
    },
  ],
};

async function sync(from: Awaited<ReturnType<typeof createFerry<S>>>, to: Awaited<ReturnType<typeof createFerry<S>>>) {
  const { bytes } = from.exportFor(to.hello());
  return to.import(bytes);
}

describe('createFerry: local commits, hello, export/import', () => {
  it('commits persist and are visible in state, vector and hello', async () => {
    const a = await createFerry(config, new MemoryStorage());
    await a.commit('set', { k: 'x', v: '1' });
    await a.commit('set', { k: 'y', v: '2' });
    expect(a.getState().items).toEqual({ x: ['1'], y: ['2'] });
    const hello = decodeHello(a.hello());
    expect(hello.replicaId).toBe(a.replicaId);
    expect(hello.vv[a.replicaId]).toBe(2);
  });

  it('exportFor(hello) sends exactly the events the peer lacks', async () => {
    const a = await createFerry(config, new MemoryStorage());
    const b = await createFerry(config, new MemoryStorage());
    await a.commit('set', { k: 'x', v: '1' });
    expect((await sync(a, b)).applied).toBe(1);
    await a.commit('set', { k: 'x', v: '2' });
    const { events } = a.exportFor(b.hello());
    expect(events).toHaveLength(1);
    expect(events[0]!.seq).toBe(2);
  });

  it('import is idempotent (C1) and reports duplicates', async () => {
    const a = await createFerry(config, new MemoryStorage());
    const b = await createFerry(config, new MemoryStorage());
    await a.commit('set', { k: 'x', v: '1' });
    const { bytes } = a.exportFor(null);
    const r1 = await b.import(bytes);
    const r2 = await b.import(bytes);
    expect(r1.applied).toBe(1);
    expect(r2.applied).toBe(0);
    expect(r2.duplicate).toBe(1);
    expect(b.getState()).toEqual(a.getState());
  });

  it('records the peer and counts unsent changes from its known vector', async () => {
    const a = await createFerry(config, new MemoryStorage());
    const b = await createFerry(config, new MemoryStorage());
    await a.commit('set', { k: 'x', v: '1' });
    await sync(a, b);
    await sync(b, a); // a learns b's vector
    expect(a.unsentTo(b.replicaId)).toBe(0);
    await a.commit('set', { k: 'x', v: '2' });
    expect(a.unsentTo(b.replicaId)).toBe(1);
    expect(a.status().peers[0]!.unsent).toBe(1);
  });
});

describe('createFerry: untrusted bundles are refused whole', () => {
  it('refuses a bundle for another app, a newer schema, or malformed events — nothing stored', async () => {
    const a = await createFerry(config, new MemoryStorage());
    const b = await createFerry(config, new MemoryStorage());
    await a.commit('set', { k: 'x', v: '1' });
    const good = decodeBundle(a.exportFor(null).bytes);

    const other = await b.import(encodeBundle({ ...good, appId: 'someone.else' }));
    expect(other.refusedReason).toMatch(/belongs to/);
    const newer = await b.import(encodeBundle({ ...good, schemaVersion: 99 }));
    expect(newer.refusedReason).toMatch(/newer/);
    const badType = await b.import(encodeBundle({ ...good, events: [{ ...good.events[0]!, type: 'evil' }] }));
    expect(badType.refusedReason).toMatch(/unknown type/);
    const badVV = await b.import(encodeBundle({ ...good, events: [{ ...good.events[0]!, vv: { nope: 1 } as never }] }));
    expect(badVV.refusedReason).toBeDefined();
    const garbage = await b.import(new TextEncoder().encode('{"not":"a bundle"}'));
    expect(garbage.refusedReason).toBeDefined();
    expect(b.getEvents()).toHaveLength(0);
  });

  it('a failed storage write leaves both memory and disk unchanged (atomic import)', async () => {
    const backing = createMemoryBacking();
    const storage = new MemoryStorage(backing);
    const a = await createFerry(config, new MemoryStorage());
    const b = await createFerry(config, storage);
    await a.commit('set', { k: 'x', v: '1' });
    await a.commit('set', { k: 'y', v: '2' });
    storage.failNextWrite = true;
    await expect(b.import(a.exportFor(null).bytes)).rejects.toThrow(/Injected/);
    expect(b.getEvents()).toHaveLength(0);
    expect(backing.events.size).toBe(0);
    // Retry succeeds.
    expect((await b.import(a.exportFor(null).bytes)).applied).toBe(2);
  });

  it('detects a fork (same id, different content) and quarantines it durably (C8)', async () => {
    const backing = createMemoryBacking();
    const a = await createFerry(config, new MemoryStorage());
    const b = await createFerry(config, new MemoryStorage(backing));
    await a.commit('set', { k: 'x', v: '1' });
    const bundle = decodeBundle(a.exportFor(null).bytes);
    await b.import(encodeBundle(bundle));
    const forged = { ...bundle, events: [{ ...bundle.events[0]!, payload: { k: 'x', v: 'FORGED' } }] };
    const r = await b.import(encodeBundle(forged));
    expect(r.forks).toBe(1);
    expect(b.getState().items['x']).toEqual(['1']);
    const reopened = await createFerry(config, new MemoryStorage(backing));
    expect(reopened.getForks()).toHaveLength(1);
  });
});

describe('createFerry: gaps, pending and persistence (C4, C7)', () => {
  it('holds an out-of-order event as pending and drains it when the gap fills', async () => {
    const a = await createFerry(config, new MemoryStorage());
    const b = await createFerry(config, new MemoryStorage());
    await a.commit('set', { k: 'x', v: '1' });
    await a.commit('set', { k: 'x', v: '2' });
    const all = decodeBundle(a.exportFor(null).bytes);
    const onlySecond = { ...all, events: [all.events[1]!] };
    const r1 = await b.import(encodeBundle(onlySecond));
    expect(r1.applied).toBe(0);
    expect(r1.pending).toBe(1);
    expect(b.getVV()[a.replicaId] ?? 0).toBe(0); // vector never skips the gap
    const r2 = await b.import(encodeBundle({ ...all, events: [all.events[0]!] }));
    expect(r2.applied).toBe(2);
    expect(r2.pending).toBe(0);
  });

  it('reopening storage restores replica id, events, pending, peers and history', async () => {
    const backing = createMemoryBacking();
    const a = await createFerry(config, new MemoryStorage(backing));
    const b = await createFerry(config, new MemoryStorage());
    await b.commit('set', { k: 'q', v: '9' });
    await a.import(b.exportFor(null).bytes);
    await a.commit('set', { k: 'x', v: '1' });
    await a.recordTransfer({
      direction: 'received', status: 'completed', transport: 'file', payloadKind: 'bundle',
      startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), durationMs: 5,
    });
    const id = a.replicaId;
    const state = a.getState();
    a.close();
    const again = await createFerry(config, new MemoryStorage(backing));
    expect(again.replicaId).toBe(id);
    expect(again.getState()).toEqual(state);
    expect(again.peers().map((p) => p.replicaId)).toEqual([b.replicaId]);
    expect(again.history()).toHaveLength(1);
  });

  it('works on IndexedDB (fake-indexeddb) with the same results across reopen', async () => {
    const factory = new IDBFactory();
    const s1 = await IndexedDBStorage.open('pfk-test', factory);
    const a = await createFerry(config, s1);
    await a.commit('set', { k: 'x', v: '1' });
    await a.commit('set', { k: 'x', v: '2' });
    const id = a.replicaId;
    a.close();
    const s2 = await IndexedDBStorage.open('pfk-test', factory);
    const again = await createFerry(config, s2);
    expect(again.replicaId).toBe(id);
    expect(again.getState().items['x']).toEqual(['1', '2']);
    // A colliding seq (another tab wrote first) is detected by the IDB `add`.
    const other = await createFerry(config, await IndexedDBStorage.open('pfk-test', factory));
    await other.commit('set', { k: 'x', v: '3' });
    const ev = await again.commit('set', { k: 'x', v: '4' }); // retries after reloading
    expect(ev.seq).toBe(4);
    expect(again.getState().items['x']).toEqual(['1', '2', '3', '4']);
  });
});

describe('createFerry: conflicts and explicit resolution (C6 mechanics)', () => {
  let a: Awaited<ReturnType<typeof createFerry<S>>>;
  let b: Awaited<ReturnType<typeof createFerry<S>>>;
  beforeEach(async () => {
    a = await createFerry(config, new MemoryStorage());
    b = await createFerry(config, new MemoryStorage());
    await a.commit('set', { k: 'x', v: 'from-a' });
    await b.commit('set', { k: 'x', v: 'from-b' });
    await sync(a, b);
    await sync(b, a);
  });

  it('the conflict is open on both replicas with the same id', () => {
    expect(a.getConflicts()).toHaveLength(1);
    expect(b.getConflicts().map((c) => c.id)).toEqual(a.getConflicts().map((c) => c.id));
  });

  it('requires a note, closes only after a covering resolution, and the decision travels', async () => {
    const c = a.getConflicts()[0]!;
    await expect(a.resolve(c.id, 'from-a', '  ')).rejects.toThrow(/note/);
    await a.resolve(c.id, 'from-a', 'checked with the team');
    expect(a.getConflicts()).toHaveLength(0);
    expect(b.getConflicts()).toHaveLength(1);
    await sync(a, b);
    expect(b.getConflicts()).toHaveLength(0);
  });

  it('two concurrent resolutions with different outcomes are themselves a conflict', async () => {
    const c = a.getConflicts()[0]!;
    await a.resolve(c.id, 'from-a', 'a decided');
    await b.resolve(c.id, 'from-b', 'b decided');
    await sync(a, b);
    await sync(b, a);
    expect(a.getConflicts().map((x) => x.kind)).toEqual(['competing-resolutions']);
    expect(b.getConflicts().map((x) => x.id)).toEqual(a.getConflicts().map((x) => x.id));
  });
});
