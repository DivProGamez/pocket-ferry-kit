/**
 * Deterministic fold over an event set.
 *
 * state = fold(reducer, sortEvents(events))
 *
 * The sort is canonical: (lam ASC, replica ASC, seq ASC).
 * Every replica with the same event set produces the same state.
 * The sort is never treated as a business decision.
 */

import type { FerryEvent } from './types.js';
import { sortEvents } from './events.js';

/**
 * Folds a set of events into application state using a pure reducer.
 *
 * @param events   The full event set (insertion order; will be sorted internally).
 * @param reducer  Pure function: (state, event) → next state. Must be total.
 * @param initial  Initial state before any events.
 */
export function foldEvents<S>(
  events: ReadonlyArray<FerryEvent>,
  reducer: (state: S, event: FerryEvent) => S,
  initial: S,
): S {
  const sorted = sortEvents(events);
  let state = initial;
  for (const event of sorted) {
    state = reducer(state, event);
  }
  return state;
}

/**
 * Returns true if two states are deep-equal using deterministic serialisation
 * (sorted keys). Suitable for plain-object state.
 */
export function statesEqual(a: unknown, b: unknown): boolean {
  return deterministicStringify(a) === deterministicStringify(b);
}

function deterministicStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(v as Record<string, unknown>).sort()) {
        sorted[k] = (v as Record<string, unknown>)[k];
      }
      return sorted;
    }
    return v;
  });
}
