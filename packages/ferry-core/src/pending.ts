/**
 * Pending store: events that cannot yet be applied because their causal
 * dependencies have not arrived or the seq gap has not been filled.
 *
 * When new events are applied to the log, the pending store should be
 * re-drained: check every pending event against the updated VV.
 */

import type { FerryEvent, EventKey } from './types.js';
import type { AppendOnlyLog } from './log.js';
import { eventKey } from './events.js';
import { isApplicable } from './version-vector.js';

// ─── Interface ───────────────────────────────────────────────────────────────

export interface PendingStore {
  /** Add an event to the pending store. */
  add(event: FerryEvent): void;

  /** Returns all pending events. */
  getAll(): ReadonlyArray<FerryEvent>;

  /** Returns the number of pending events. */
  size(): number;

  /**
   * Attempts to drain pending events into the log.
   * Repeats until no more events can be applied in a pass.
   * Returns the number of events successfully applied.
   */
  drain(log: AppendOnlyLog): number;
}

// ─── In-memory implementation ────────────────────────────────────────────────

export class MemoryPendingStore implements PendingStore {
  private readonly _pending: Map<EventKey, FerryEvent> = new Map();

  add(event: FerryEvent): void {
    const key = eventKey(event);
    if (!this._pending.has(key)) {
      this._pending.set(key, event);
    }
  }

  getAll(): ReadonlyArray<FerryEvent> {
    return [...this._pending.values()];
  }

  size(): number {
    return this._pending.size;
  }

  drain(log: AppendOnlyLog): number {
    let totalApplied = 0;
    let appliedThisPass: number;

    // Repeat until nothing moves
    do {
      appliedThisPass = 0;
      const currentVV = log.getVV();

      for (const [key, event] of [...this._pending.entries()]) {
        if (isApplicable(event, currentVV)) {
          const result = log.applyEvent(event);
          if (result === 'applied' || result === 'duplicate') {
            this._pending.delete(key);
            appliedThisPass++;
          } else if (result === 'fork') {
            // Fork detected: remove from pending (quarantined in log)
            this._pending.delete(key);
          }
          // 'pending' result means still not ready; leave it
        }
      }
      totalApplied += appliedThisPass;
    } while (appliedThisPass > 0 && this._pending.size > 0);

    return totalApplied;
  }
}
