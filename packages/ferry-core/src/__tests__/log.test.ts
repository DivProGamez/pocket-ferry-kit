import { describe, it, expect } from 'vitest';
import { MemoryLog } from '../log.js';
import { empty, set } from '../version-vector.js';
import type { FerryEvent, ReplicaId, VersionVector } from '../types.js';

const R1 = 'r1r1r1r1r1r1r1r1r1r1r1r1r1r1r1r1' as ReplicaId;
const R2 = 'r2r2r2r2r2r2r2r2r2r2r2r2r2r2r2r2' as ReplicaId;

function makeEvent(
  replica: ReplicaId,
  seq: number,
  vv: VersionVector,
  lam = seq,
): FerryEvent {
  return {
    replica,
    seq,
    vv,
    lam,
    type: 'test/event',
    payload: { seq },
    v: 1,
    at: '2026-11-20T00:00:00.000Z',
  };
}

describe('MemoryLog: applyEvent', () => {
  it('applies the first event from a new replica', () => {
    const log = new MemoryLog();
    const e = makeEvent(R1, 1, set(empty(), R1, 1));
    expect(log.applyEvent(e)).toBe('applied');
    expect(log.getVV()[R1]).toBe(1);
  });

  it('applies sequential events', () => {
    const log = new MemoryLog();
    log.applyEvent(makeEvent(R1, 1, set(empty(), R1, 1)));
    const result = log.applyEvent(makeEvent(R1, 2, set(empty(), R1, 2)));
    expect(result).toBe('applied');
    expect(log.getVV()[R1]).toBe(2);
  });

  it('returns pending for a gap in seq', () => {
    const log = new MemoryLog();
    // skip seq 1 → seq 2 is pending
    const e = makeEvent(R1, 2, set(empty(), R1, 2));
    expect(log.applyEvent(e)).toBe('pending');
    expect(log.getVV()[R1]).toBeUndefined();
  });

  it('returns pending when dependencies are not covered', () => {
    const log = new MemoryLog();
    // Event from R1 seq 1 that claims to know R2 up to seq 3, but we have nothing from R2
    const vv = set(set(empty(), R1, 1), R2, 3);
    const e = makeEvent(R1, 1, vv);
    expect(log.applyEvent(e)).toBe('pending');
  });

  it('returns duplicate for same key same content', () => {
    const log = new MemoryLog();
    const e = makeEvent(R1, 1, set(empty(), R1, 1));
    log.applyEvent(e);
    expect(log.applyEvent(e)).toBe('duplicate');
    // VV not changed
    expect(log.getVV()[R1]).toBe(1);
  });

  it('returns fork for same key different content', () => {
    const log = new MemoryLog();
    const e1 = makeEvent(R1, 1, set(empty(), R1, 1));
    const e2 = { ...e1, payload: { seq: 999 } };
    log.applyEvent(e1);
    expect(log.applyEvent(e2)).toBe('fork');
    // Fork is recorded
    expect((log as MemoryLog).getForks()).toHaveLength(1);
  });

  it('does not advance VV on fork', () => {
    const log = new MemoryLog();
    const e1 = makeEvent(R1, 1, set(empty(), R1, 1));
    const e2 = { ...e1, payload: { seq: 999 } };
    log.applyEvent(e1);
    log.applyEvent(e2);
    expect(log.getVV()[R1]).toBe(1); // unchanged
  });
});

describe('MemoryLog: getEvents / getEvent', () => {
  it('returns all applied events', () => {
    const log = new MemoryLog();
    log.applyEvent(makeEvent(R1, 1, set(empty(), R1, 1)));
    log.applyEvent(makeEvent(R1, 2, set(empty(), R1, 2)));
    expect(log.getEvents()).toHaveLength(2);
  });

  it('getEvent returns undefined for unknown key', () => {
    const log = new MemoryLog();
    expect(log.getEvent(`${R1}:1` as never)).toBeUndefined();
  });
});

describe('MemoryLog: eventsFor', () => {
  it('returns events missing from peer VV', () => {
    const log = new MemoryLog();
    log.applyEvent(makeEvent(R1, 1, set(empty(), R1, 1)));
    log.applyEvent(makeEvent(R1, 2, set(empty(), R1, 2)));
    // Peer has R1 up to 1
    const peerVV = set(empty(), R1, 1);
    const missing = (log as MemoryLog).eventsFor(peerVV);
    expect(missing).toHaveLength(1);
    expect(missing[0]!.seq).toBe(2);
  });

  it('returns nothing if peer is up to date', () => {
    const log = new MemoryLog();
    log.applyEvent(makeEvent(R1, 1, set(empty(), R1, 1)));
    const missing = (log as MemoryLog).eventsFor(set(empty(), R1, 1));
    expect(missing).toHaveLength(0);
  });
});

describe('MemoryLog: contiguous prefix invariant', () => {
  it('VV advances only on contiguous applies', () => {
    const log = new MemoryLog();
    // Apply 1, skip 2, apply 3 → VV stays at 1
    log.applyEvent(makeEvent(R1, 1, set(empty(), R1, 1)));
    log.applyEvent(makeEvent(R1, 3, set(empty(), R1, 3))); // pending
    expect(log.getVV()[R1]).toBe(1);
  });
});
