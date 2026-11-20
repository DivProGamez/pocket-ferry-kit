/**
 * Version vector operations.
 *
 * A version vector maps each ReplicaId to the highest contiguous seq that
 * replica has applied locally. The contiguous prefix invariant is maintained
 * by the log and pending store; these functions treat the values as given.
 *
 * Causality: a happened-before b iff b.vv[a.replica] >= a.seq.
 * Two events are concurrent iff neither happened before the other.
 */

import type { ReplicaId, VersionVector, MutableVersionVector } from './types.js';

// ─── Basic operations ────────────────────────────────────────────────────────

/**
 * Returns the seq entry for a replica, defaulting to 0 if absent.
 */
export function get(vv: VersionVector, replica: ReplicaId): number {
  return (vv as Record<string, number>)[replica] ?? 0;
}

/**
 * Returns a new version vector with the given replica's entry set to seq.
 * Does not mutate the input.
 */
export function set(
  vv: VersionVector,
  replica: ReplicaId,
  seq: number,
): VersionVector {
  return { ...(vv as Record<string, number>), [replica]: seq } as VersionVector;
}

/**
 * Returns a new version vector with the given replica's entry incremented by 1.
 */
export function increment(vv: VersionVector, replica: ReplicaId): VersionVector {
  return set(vv, replica, get(vv, replica) + 1);
}

/**
 * Returns a new version vector that is the component-wise maximum of a and b.
 * This is the standard VV merge operation.
 */
export function merge(a: VersionVector, b: VersionVector): VersionVector {
  const result: MutableVersionVector = { ...(a as Record<string, number>) } as MutableVersionVector;
  for (const [replica, seq] of Object.entries(b as Record<string, number>)) {
    const r = replica as ReplicaId;
    result[r] = Math.max(get(result as VersionVector, r), seq);
  }
  return result as VersionVector;
}

/**
 * Returns the set of all replica IDs present in either vector.
 */
export function replicas(vv: VersionVector): ReadonlyArray<ReplicaId> {
  return Object.keys(vv) as ReplicaId[];
}

// ─── Comparison ──────────────────────────────────────────────────────────────

type VVOrder = 'equal' | 'before' | 'after' | 'concurrent';

/**
 * Compares two version vectors.
 *
 * - 'equal':      a and b have the same entries.
 * - 'before':     a ≤ b component-wise (a is strictly dominated).
 * - 'after':      a ≥ b component-wise (a dominates b strictly).
 * - 'concurrent': neither dominates the other.
 */
export function compare(a: VersionVector, b: VersionVector): VVOrder {
  const allReplicas = new Set([
    ...Object.keys(a as Record<string, number>),
    ...Object.keys(b as Record<string, number>),
  ]) as Set<ReplicaId>;

  let aHigher = false;
  let bHigher = false;

  for (const r of allReplicas) {
    const aVal = get(a, r);
    const bVal = get(b, r);
    if (aVal > bVal) aHigher = true;
    if (bVal > aVal) bHigher = true;
  }

  if (aHigher && bHigher) return 'concurrent';
  if (aHigher) return 'after';
  if (bHigher) return 'before';
  return 'equal';
}

/**
 * Returns true if vv a ≤ vv b component-wise (a is covered by b).
 * i.e. every replica in a has a[r] <= b[r].
 */
export function coveredBy(a: VersionVector, b: VersionVector): boolean {
  for (const [r, seq] of Object.entries(a as Record<string, number>)) {
    if (get(b, r as ReplicaId) < seq) return false;
  }
  return true;
}

// ─── Causal predicates ───────────────────────────────────────────────────────

/**
 * Returns true if event a happened before event b.
 *
 * Definition (architecture doc):
 *   a happened-before b  iff  b.vv[a.replica] >= a.seq
 *   OR  (a.replica === b.replica && a.seq < b.seq)
 */
export function happenedBefore(
  a: { replica: ReplicaId; seq: number },
  b: { vv: VersionVector; replica: ReplicaId; seq: number },
): boolean {
  if (a.replica === b.replica) {
    return a.seq < b.seq;
  }
  return get(b.vv, a.replica) >= a.seq;
}

/**
 * Returns true if events a and b are concurrent:
 * neither happened before the other.
 */
export function concurrent(
  a: { replica: ReplicaId; seq: number; vv: VersionVector },
  b: { replica: ReplicaId; seq: number; vv: VersionVector },
): boolean {
  return !happenedBefore(a, b) && !happenedBefore(b, a);
}

// ─── Dependency check ────────────────────────────────────────────────────────

/**
 * Returns true if the local version vector satisfies all causal dependencies
 * declared by the event's vv.
 *
 * An event's vv says "I had seen at least seq X from replica R when I wrote
 * this." If the local VV doesn't cover that, the event cannot be applied yet.
 */
export function dependenciesCovered(
  eventVV: VersionVector,
  localVV: VersionVector,
): boolean {
  return coveredBy(eventVV, localVV);
}

/**
 * Returns true if an event is ready to be applied:
 * - It is the author's next expected seq (seq === localVV[replica] + 1).
 * - All its declared dependencies (excluding the event's own replica entry)
 *   are covered locally.
 *
 * The event's own vv entry includes itself (vv[replica] = seq), which
 * would never be covered by the local VV before application. We exclude
 * the author's own entry when checking dependencies.
 */
export function isApplicable(
  event: { replica: ReplicaId; seq: number; vv: VersionVector },
  localVV: VersionVector,
): boolean {
  const expected = get(localVV, event.replica) + 1;
  if (event.seq !== expected) return false;
  // Check dependencies: exclude the event's own replica entry
  for (const [r, seq] of Object.entries(event.vv as Record<string, number>)) {
    if (r === event.replica) continue; // skip self-reference
    if (get(localVV, r as ReplicaId) < seq) return false;
  }
  return true;
}

/**
 * Returns an empty version vector.
 */
export function empty(): VersionVector {
  return {} as VersionVector;
}
