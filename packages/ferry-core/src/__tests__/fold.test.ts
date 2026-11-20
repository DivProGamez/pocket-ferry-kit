import { describe, it, expect } from 'vitest';
import { foldEvents, statesEqual } from '../fold.js';
import { empty, set } from '../version-vector.js';
import type { FerryEvent, ReplicaId } from '../types.js';

const A = 'aaaa0000aaaa0000aaaa0000aaaa0000' as ReplicaId;
const B = 'bbbb0000bbbb0000bbbb0000bbbb0000' as ReplicaId;

function mkEvent(replica: ReplicaId, seq: number, lam: number, payload: unknown): FerryEvent {
  return {
    replica,
    seq,
    lam,
    vv: set(empty(), replica, seq),
    type: 'test/item',
    payload,
    v: 1,
    at: '2026-11-20T00:00:00.000Z',
  };
}

/** Simple reducer: appends event keys to a list in order. */
type TestState = { order: string[] };
const testReducer = (state: TestState, event: FerryEvent): TestState => ({
  order: [...state.order, `${event.replica.slice(0, 2)}:${event.seq}`],
});
const initial: TestState = { order: [] };

describe('foldEvents', () => {
  it('returns initial state for empty event set', () => {
    expect(foldEvents([], testReducer, initial)).toEqual(initial);
  });

  it('applies events in canonical order regardless of input order', () => {
    const events: FerryEvent[] = [
      mkEvent(B, 1, 2, {}),   // lam=2
      mkEvent(A, 1, 1, {}),   // lam=1
    ];
    const reversed = [...events].reverse();

    const r1 = foldEvents(events, testReducer, initial);
    const r2 = foldEvents(reversed, testReducer, initial);

    // Both should produce the same order: A:1 (lam=1) then B:1 (lam=2)
    expect(r1.order).toEqual(['aa:1', 'bb:1']);
    expect(r2.order).toEqual(r1.order);
  });

  it('breaks lam ties by replica string', () => {
    // Both lam=1, A < B lexicographically
    const events: FerryEvent[] = [
      mkEvent(B, 1, 1, {}),
      mkEvent(A, 1, 1, {}),
    ];
    const result = foldEvents(events, testReducer, initial);
    expect(result.order[0]).toBe('aa:1');
    expect(result.order[1]).toBe('bb:1');
  });

  it('breaks replica ties by seq', () => {
    const events: FerryEvent[] = [
      mkEvent(A, 2, 1, {}),
      mkEvent(A, 1, 1, {}),
    ];
    const result = foldEvents(events, testReducer, initial);
    expect(result.order).toEqual(['aa:1', 'aa:2']);
  });

  it('does not mutate the input array', () => {
    const events: FerryEvent[] = [mkEvent(A, 1, 1, {}), mkEvent(B, 1, 2, {})];
    const copy = events.map((e) => `${e.replica}:${e.seq}`);
    foldEvents(events, testReducer, initial);
    expect(events.map((e) => `${e.replica}:${e.seq}`)).toEqual(copy);
  });
});

describe('statesEqual', () => {
  it('equal states', () => {
    expect(statesEqual({ a: 1 }, { a: 1 })).toBe(true);
  });

  it('different states', () => {
    expect(statesEqual({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('order of keys does not matter', () => {
    expect(statesEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
  });
});
