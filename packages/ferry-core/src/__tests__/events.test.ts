import { describe, it, expect } from 'vitest';
import { eventKey, parseEventKey, makeEvent, canonicalOrder, sortEvents } from '../events.js';
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Opus: lint hygiene on Kiro test code; logic unchanged
import { empty, set } from '../version-vector.js';
import type { ReplicaId } from '../types.js';

const A = 'aaaa0000aaaa0000aaaa0000aaaa0000' as ReplicaId;
const B = 'bbbb0000bbbb0000bbbb0000bbbb0000' as ReplicaId;

describe('eventKey', () => {
  it('formats as replica:seq', () => {
    expect(eventKey({ replica: A, seq: 3 })).toBe(`${A}:3`);
  });

  it('two events with same replica+seq produce the same key', () => {
    expect(eventKey({ replica: A, seq: 1 })).toBe(eventKey({ replica: A, seq: 1 }));
  });

  it('different replicas produce different keys', () => {
    expect(eventKey({ replica: A, seq: 1 })).not.toBe(eventKey({ replica: B, seq: 1 }));
  });

  it('same replica different seq produce different keys', () => {
    expect(eventKey({ replica: A, seq: 1 })).not.toBe(eventKey({ replica: A, seq: 2 }));
  });
});

describe('parseEventKey', () => {
  it('round-trips through eventKey', () => {
    const key = eventKey({ replica: A, seq: 7 });
    const parsed = parseEventKey(key);
    expect(parsed.replica).toBe(A);
    expect(parsed.seq).toBe(7);
  });

  it('throws on invalid format', () => {
    expect(() => parseEventKey('invalid' as never)).toThrow();
  });
});

describe('makeEvent', () => {
  it('increments the replica entry in vv', () => {
    const event = makeEvent({
      replica: A,
      seq: 1,
      currentVV: empty(),
      maxLamSeen: 0,
      type: 'test/created',
      payload: { x: 1 },
      v: 1,
    });
    expect(event.vv[A]).toBe(1);
  });

  it('sets lam to maxLamSeen + 1', () => {
    const event = makeEvent({
      replica: A,
      seq: 1,
      currentVV: empty(),
      maxLamSeen: 5,
      type: 'test/created',
      payload: {},
      v: 1,
    });
    expect(event.lam).toBe(6);
  });

  it('at is an ISO-8601 string', () => {
    const event = makeEvent({
      replica: A,
      seq: 1,
      currentVV: empty(),
      maxLamSeen: 0,
      type: 'test/created',
      payload: {},
      v: 1,
    });
    expect(new Date(event.at).toISOString()).toBe(event.at);
  });
});

describe('canonicalOrder', () => {
  it('sorts by lam first', () => {
    const a = makeEvent({ replica: B, seq: 1, currentVV: empty(), maxLamSeen: 5, type: 't', payload: {}, v: 1 });
    const b = makeEvent({ replica: A, seq: 1, currentVV: empty(), maxLamSeen: 1, type: 't', payload: {}, v: 1 });
    expect(canonicalOrder(b, a)).toBeLessThan(0); // b.lam=2 < a.lam=6
  });

  it('sorts by replica string when lam is equal', () => {
    const aEvent = { replica: A, seq: 1, lam: 1, vv: empty(), type: 't', payload: {}, v: 1, at: '' };
    const bEvent = { replica: B, seq: 1, lam: 1, vv: empty(), type: 't', payload: {}, v: 1, at: '' };
    // A < B lexicographically
    expect(canonicalOrder(aEvent, bEvent)).toBeLessThan(0);
  });

  it('sorts by seq when replica and lam are equal', () => {
    const e1 = { replica: A, seq: 1, lam: 1, vv: empty(), type: 't', payload: {}, v: 1, at: '' };
    const e2 = { replica: A, seq: 2, lam: 1, vv: empty(), type: 't', payload: {}, v: 1, at: '' };
    expect(canonicalOrder(e1, e2)).toBeLessThan(0);
  });
});

describe('sortEvents', () => {
  it('is deterministic regardless of input order', () => {
    const events = [
      { replica: B, seq: 1, lam: 2, vv: empty(), type: 't', payload: {}, v: 1, at: '' },
      { replica: A, seq: 2, lam: 1, vv: empty(), type: 't', payload: {}, v: 1, at: '' },
      { replica: A, seq: 1, lam: 1, vv: empty(), type: 't', payload: {}, v: 1, at: '' },
    ];
    const sorted1 = sortEvents(events);
    const sorted2 = sortEvents([...events].reverse());
    expect(sorted1.map((e) => `${e.replica}:${e.seq}`)).toEqual(
      sorted2.map((e) => `${e.replica}:${e.seq}`),
    );
  });

  it('does not mutate the input array', () => {
    const events = [
      { replica: B, seq: 1, lam: 2, vv: empty(), type: 't', payload: {}, v: 1, at: '' },
      { replica: A, seq: 1, lam: 1, vv: empty(), type: 't', payload: {}, v: 1, at: '' },
    ];
    const original = events.map((e) => `${e.replica}:${e.seq}`);
    sortEvents(events);
    expect(events.map((e) => `${e.replica}:${e.seq}`)).toEqual(original);
  });
});
