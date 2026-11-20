/**
 * Conflict interfaces for ferry-core.
 *
 * Conflict detection implementations are domain-specific and provided by the
 * application via FerryConfig.conflictRules. This file defines the interfaces
 * and a minimal in-memory ConflictSet for use in tests.
 *
 * Full implementation (double-lend rule, same-field-edit rule) is in Spec 2+.
 */

import type { Conflict, FerryEvent, EventKey, ReplicaId } from './types.js';
import { happenedBefore } from './version-vector.js';

export type { ConflictRule } from './types.js';

// ─── Conflict set ────────────────────────────────────────────────────────────

/**
 * A derived set of conflicts computed from an event set.
 * Recomputed on every fold; never stored.
 */
export interface ConflictSet {
  getAll(): ReadonlyArray<Conflict>;
  getById(id: string): Conflict | undefined;
  /**
   * Returns true if a resolution event causally covers all events in the
   * conflict (i.e. the resolution's vv includes every conflicting event).
   */
  isResolved(conflict: Conflict, resolutionEvent: FerryEvent): boolean;
}

export class MemoryConflictSet implements ConflictSet {
  constructor(private readonly conflicts: ReadonlyArray<Conflict>) {}

  getAll(): ReadonlyArray<Conflict> {
    return this.conflicts;
  }

  getById(id: string): Conflict | undefined {
    return this.conflicts.find((c) => c.id === id);
  }

  isResolved(conflict: Conflict, resolutionEvent: FerryEvent): boolean {
    // The resolution must have every conflicting event in its causal past.
    // An event e is in the causal past of r iff happenedBefore(e, r).
    for (const key of conflict.eventKeys) {
      const parsed = parseKey(key);
      if (!parsed) return false;
      if (
        !happenedBefore(
          { replica: parsed.replica, seq: parsed.seq },
          { vv: resolutionEvent.vv, replica: resolutionEvent.replica, seq: resolutionEvent.seq },
        )
      ) {
        return false;
      }
    }
    return true;
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function parseKey(key: EventKey): { replica: ReplicaId; seq: number } | null {
  const colonIdx = key.lastIndexOf(':');
  if (colonIdx === -1) return null;
  const replica = key.slice(0, colonIdx) as ReplicaId;
  const seq = parseInt(key.slice(colonIdx + 1), 10);
  if (isNaN(seq)) return null;
  return { replica, seq };
}

// ─── Causal concurrent check ─────────────────────────────────────────────────

/**
 * Returns true if events a and b are causally concurrent.
 * Re-exported from version-vector for convenience in conflict rules.
 */
export { concurrent } from './version-vector.js';
