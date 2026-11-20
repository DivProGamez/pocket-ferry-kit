import { describe, it, expect } from 'vitest';
import {
  get,
  set,
  increment,
  merge,
  compare,
  coveredBy,
  happenedBefore,
  concurrent,
  isApplicable,
  empty,
} from '../version-vector.js';
import type { ReplicaId, VersionVector } from '../types.js';

const A = 'aaaa0000aaaa0000aaaa0000aaaa0000' as ReplicaId;
const B = 'bbbb0000bbbb0000bbbb0000bbbb0000' as ReplicaId;
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Opus: lint hygiene on Kiro test code; logic unchanged
const C = 'cccc0000cccc0000cccc0000cccc0000' as ReplicaId;

describe('version-vector: get', () => {
  it('returns 0 for absent replica', () => {
    expect(get(empty(), A)).toBe(0);
  });

  it('returns the stored value', () => {
    const vv = set(empty(), A, 3);
    expect(get(vv, A)).toBe(3);
  });
});

describe('version-vector: increment', () => {
  it('increments from 0 to 1', () => {
    expect(get(increment(empty(), A), A)).toBe(1);
  });

  it('increments existing entry', () => {
    const vv = set(empty(), A, 5);
    expect(get(increment(vv, A), A)).toBe(6);
  });

  it('does not mutate the input', () => {
    const vv = set(empty(), A, 2);
    increment(vv, A);
    expect(get(vv, A)).toBe(2);
  });
});

describe('version-vector: merge', () => {
  it('component-wise max', () => {
    const a = set(set(empty(), A, 3), B, 1);
    const b = set(set(empty(), A, 1), B, 5);
    const m = merge(a, b);
    expect(get(m, A)).toBe(3);
    expect(get(m, B)).toBe(5);
  });

  it('includes entries only in one side', () => {
    const a = set(empty(), A, 3);
    const b = set(empty(), B, 2);
    const m = merge(a, b);
    expect(get(m, A)).toBe(3);
    expect(get(m, B)).toBe(2);
  });

  it('is commutative', () => {
    const a = set(set(empty(), A, 3), B, 1);
    const b = set(set(empty(), A, 1), B, 5);
    const m1 = merge(a, b);
    const m2 = merge(b, a);
    expect(JSON.stringify(m1)).toBe(JSON.stringify(m2));
  });
});

describe('version-vector: compare', () => {
  it('equal', () => {
    const vv = set(set(empty(), A, 2), B, 3);
    expect(compare(vv, vv)).toBe('equal');
  });

  it('before', () => {
    const a = set(empty(), A, 1);
    const b = set(empty(), A, 2);
    expect(compare(a, b)).toBe('before');
  });

  it('after', () => {
    const a = set(empty(), A, 2);
    const b = set(empty(), A, 1);
    expect(compare(a, b)).toBe('after');
  });

  it('concurrent', () => {
    const a = set(set(empty(), A, 2), B, 1);
    const b = set(set(empty(), A, 1), B, 2);
    expect(compare(a, b)).toBe('concurrent');
  });
});

describe('version-vector: coveredBy', () => {
  it('empty VV is covered by anything', () => {
    expect(coveredBy(empty(), set(empty(), A, 1))).toBe(true);
  });

  it('covered when all entries are <=', () => {
    const a = set(empty(), A, 2);
    const b = set(empty(), A, 3);
    expect(coveredBy(a, b)).toBe(true);
  });

  it('not covered when an entry exceeds', () => {
    const a = set(empty(), A, 3);
    const b = set(empty(), A, 2);
    expect(coveredBy(a, b)).toBe(false);
  });
});

describe('version-vector: happenedBefore', () => {
  it('same replica, lower seq → happened before', () => {
    const vv: VersionVector = set(empty(), A, 5);
    expect(happenedBefore({ replica: A, seq: 2 }, { vv, replica: A, seq: 5 })).toBe(true);
  });

  it('same replica, same seq → not happened before', () => {
    const vv: VersionVector = set(empty(), A, 3);
    expect(happenedBefore({ replica: A, seq: 3 }, { vv, replica: A, seq: 3 })).toBe(false);
  });

  it('different replica, covered → happened before', () => {
    const vv: VersionVector = set(empty(), A, 4);
    // B knows A up to seq 4, so A's event at seq 2 happened before
    expect(happenedBefore({ replica: A, seq: 2 }, { vv, replica: B, seq: 1 })).toBe(true);
  });

  it('different replica, not covered → did not happen before', () => {
    const vv: VersionVector = set(empty(), A, 1);
    expect(happenedBefore({ replica: A, seq: 3 }, { vv, replica: B, seq: 1 })).toBe(false);
  });
});

describe('version-vector: concurrent', () => {
  it('neither happened before the other → concurrent', () => {
    const aVV = set(empty(), A, 1);
    const bVV = set(empty(), B, 1);
    expect(concurrent(
      { replica: A, seq: 1, vv: aVV },
      { replica: B, seq: 1, vv: bVV },
    )).toBe(true);
  });

  it('a happened before b → not concurrent', () => {
    const aVV = set(empty(), A, 1);
    const bVV = set(set(empty(), A, 1), B, 1);
    expect(concurrent(
      { replica: A, seq: 1, vv: aVV },
      { replica: B, seq: 1, vv: bVV },
    )).toBe(false);
  });
});

describe('version-vector: isApplicable', () => {
  it('first event from new replica is applicable', () => {
    const event = { replica: A, seq: 1, vv: set(empty(), A, 1) };
    expect(isApplicable(event, empty())).toBe(true);
  });

  it('next event in sequence is applicable', () => {
    const localVV = set(empty(), A, 2);
    const event = { replica: A, seq: 3, vv: set(empty(), A, 3) };
    expect(isApplicable(event, localVV)).toBe(true);
  });

  it('wrong seq (gap) is not applicable', () => {
    const localVV = set(empty(), A, 1);
    const event = { replica: A, seq: 3, vv: set(empty(), A, 3) };
    expect(isApplicable(event, localVV)).toBe(false);
  });

  it('correct seq but uncovered dependency is not applicable', () => {
    // Event says "I had seen B up to seq 2" but localVV has B at 1
    const localVV = set(set(empty(), A, 2), B, 1);
    const eventVV = set(set(empty(), A, 3), B, 2);
    const event = { replica: A, seq: 3, vv: eventVV };
    expect(isApplicable(event, localVV)).toBe(false);
  });
});
