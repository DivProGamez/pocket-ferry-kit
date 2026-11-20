/**
 * Event construction, identity, and causal ordering.
 */

import type { FerryEvent, EventKey, ReplicaId, VersionVector } from './types.js';
import { increment } from './version-vector.js';

// ─── Event key ───────────────────────────────────────────────────────────────

/**
 * Returns the unique string key for an event: "<replica>:<seq>".
 * This is the event's identity; the same key with different content is a fork.
 */
export function eventKey(event: { replica: ReplicaId; seq: number }): EventKey {
  return `${event.replica}:${event.seq}` as EventKey;
}

/**
 * Parses an EventKey back into { replica, seq }.
 * Throws if the key format is invalid.
 */
export function parseEventKey(key: EventKey): { replica: ReplicaId; seq: number } {
  const colonIdx = key.lastIndexOf(':');
  if (colonIdx === -1) throw new Error(`Invalid EventKey: ${key}`);
  const replica = key.slice(0, colonIdx) as ReplicaId;
  const seq = parseInt(key.slice(colonIdx + 1), 10);
  if (isNaN(seq)) throw new Error(`Invalid EventKey seq: ${key}`);
  return { replica, seq };
}

// ─── Event construction ──────────────────────────────────────────────────────

export interface MakeEventInput<P> {
  replica: ReplicaId;
  /** Seq assigned by the log (localVV[replica] + 1). */
  seq: number;
  /** Current local VV before incrementing for this replica. */
  currentVV: VersionVector;
  /** Highest lam seen so far. */
  maxLamSeen: number;
  type: string;
  payload: P;
  /** App schema version. */
  v: number;
}

/**
 * Constructs a new FerryEvent.
 * The vv in the returned event reflects the author's knowledge *including*
 * this new event (i.e. currentVV incremented for this replica).
 */
export function makeEvent<P>(input: MakeEventInput<P>): FerryEvent<P> {
  const vv = increment(input.currentVV, input.replica);
  return {
    replica: input.replica,
    seq: input.seq,
    vv,
    lam: input.maxLamSeen + 1,
    type: input.type,
    payload: input.payload,
    v: input.v,
    at: new Date().toISOString(),
  };
}

// ─── Canonical sort order ────────────────────────────────────────────────────

/**
 * Comparator for the canonical fold order: (lam ASC, replica ASC, seq ASC).
 *
 * This is a linear extension of causal order. Every replica with the same
 * event set produces the same sorted list and therefore the same state.
 * It is never a business decision — only a determinism guarantee.
 */
export function canonicalOrder(
  a: FerryEvent,
  b: FerryEvent,
): number {
  if (a.lam !== b.lam) return a.lam - b.lam;
  if (a.replica !== b.replica) return a.replica < b.replica ? -1 : 1;
  return a.seq - b.seq;
}

/**
 * Returns a new array sorted in canonical fold order.
 * Does not mutate the input.
 */
export function sortEvents(events: ReadonlyArray<FerryEvent>): FerryEvent[] {
  return [...events].sort(canonicalOrder);
}
