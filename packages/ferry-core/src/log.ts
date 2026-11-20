/**
 * Append-only event log interface and in-memory implementation.
 *
 * The log enforces the contiguous-prefix invariant:
 * - Events are only accepted via applyEvent, which checks applicability.
 * - The advertised version vector reports only contiguous sequences.
 * - Events that cannot yet be applied go to the pending store.
 */

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Opus: lint hygiene on Kiro test code; logic unchanged
import type { FerryEvent, EventKey, ReplicaId, VersionVector } from './types.js';
import { eventKey } from './events.js';
import { get as vvGet, increment, empty } from './version-vector.js';
import { isApplicable } from './version-vector.js';

// ─── Interface ───────────────────────────────────────────────────────────────

export interface AppendOnlyLog {
  /**
   * Returns all events in the log in insertion order.
   * Use sortEvents() from events.ts for fold order.
   */
  getEvents(): ReadonlyArray<FerryEvent>;

  /**
   * Returns the current version vector (contiguous prefix per replica).
   */
  getVV(): VersionVector;

  /**
   * Returns the event with this key, or undefined.
   */
  getEvent(key: EventKey): FerryEvent | undefined;

  /**
   * Applies an event if it is applicable (correct next seq, deps covered).
   *
   * Returns:
   * - 'applied'   — event accepted and stored.
   * - 'duplicate' — same key, same content; silently ignored.
   * - 'fork'      — same key, different content; event quarantined.
   * - 'pending'   — deps not yet satisfied; caller should store in pending.
   */
  applyEvent(event: FerryEvent): 'applied' | 'duplicate' | 'fork' | 'pending';

  /**
   * Returns the highest Lamport clock value seen in this log.
   */
  getMaxLam(): number;
}

// ─── Fork record ─────────────────────────────────────────────────────────────

export interface ForkRecord {
  key: EventKey;
  existing: FerryEvent;
  received: FerryEvent;
  detectedAt: string;
}

// ─── In-memory implementation ────────────────────────────────────────────────

export class MemoryLog implements AppendOnlyLog {
  private readonly _events: Map<EventKey, FerryEvent> = new Map();
  private _vv: VersionVector = empty();
  private _maxLam = 0;
  private readonly _forks: ForkRecord[] = [];

  getEvents(): ReadonlyArray<FerryEvent> {
    return [...this._events.values()];
  }

  getVV(): VersionVector {
    return this._vv;
  }

  getEvent(key: EventKey): FerryEvent | undefined {
    return this._events.get(key);
  }

  getMaxLam(): number {
    return this._maxLam;
  }

  getForks(): ReadonlyArray<ForkRecord> {
    return this._forks;
  }

  applyEvent(event: FerryEvent): 'applied' | 'duplicate' | 'fork' | 'pending' {
    const key = eventKey(event);
    const existing = this._events.get(key);

    // Duplicate check: same key, same content
    if (existing !== undefined) {
      if (eventsMatch(existing, event)) {
        return 'duplicate';
      } else {
        // Fork: same key, different content — quarantine
        this._forks.push({
          key,
          existing,
          received: event,
          detectedAt: new Date().toISOString(),
        });
        return 'fork';
      }
    }

    // Applicability check: correct next seq AND dependencies covered
    if (!isApplicable(event, this._vv)) {
      return 'pending';
    }

    // Apply
    this._events.set(key, event);
    this._vv = increment(this._vv, event.replica);
    if (event.lam > this._maxLam) this._maxLam = event.lam;

    return 'applied';
  }

  /**
   * Returns events from this log that the peer (identified by peerVV) lacks.
   * An event is missing from the peer if peerVV[event.replica] < event.seq.
   */
  eventsFor(peerVV: VersionVector): ReadonlyArray<FerryEvent> {
    return [...this._events.values()].filter(
      (e) => vvGet(peerVV, e.replica) < e.seq,
    );
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Two events match if they have the same key AND the same content.
 * We compare all fields except arrival order (which isn't stored).
 */
function eventsMatch(a: FerryEvent, b: FerryEvent): boolean {
  return (
    a.replica === b.replica &&
    a.seq === b.seq &&
    a.lam === b.lam &&
    a.type === b.type &&
    a.v === b.v &&
    a.at === b.at &&
    JSON.stringify(a.vv) === JSON.stringify(b.vv) &&
    JSON.stringify(a.payload) === JSON.stringify(b.payload)
  );
}
