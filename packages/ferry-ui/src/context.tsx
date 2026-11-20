/**
 * App contract + replica context (Opus).
 *
 * Each sample app supplies an AppDefinition (its FerryConfig, domain routes,
 * conflict renderer, summaries). ferry-ui supplies everything else: shell,
 * transfer flows, history, status, settings, demo. Business logic stays in
 * the app's pure domain module; the UI only renders state from the replica.
 */

import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Conflict, Ferry, FerryConfig, FerryEvent } from '@pocket-ferry/ferry-core';

export interface DomainRoute<S> {
  pattern: string;
  title: string | ((params: Record<string, string>, state: S) => string);
  render: (params: Record<string, string>, query: URLSearchParams) => ReactNode;
}

export interface HomeStat {
  label: string;
  value: number | string;
  icon: LucideIcon;
  tone: 'accent' | 'violet' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}

export interface AppDefinition<S> {
  key: 'tool-library' | 'field-notes';
  name: string;
  tagline: string;
  description: string;
  icon: LucideIcon;
  config: FerryConfig<S>;
  /** Primary domain nav entry (e.g. /tools). */
  nav: { path: string; label: string; icon: LucideIcon; description: string };
  /** The other sample app — a separate app on the same origin. */
  sibling: { label: string; href: string; icon: LucideIcon; description: string };
  routes: ReadonlyArray<DomainRoute<S>>;
  /** Where the top-bar search goes. */
  searchPath: (q: string) => string;
  searchPlaceholder: string;
  homeStats: (state: S, ferry: Ferry<S>) => HomeStat[];
  /** Short human labels for events in a bundle (send preview / receive report). */
  describeEvent: (e: FerryEvent, state: S) => string;
  /** Human title of the conflicted entity. */
  conflictTitle: (c: Conflict, state: S) => string;
  conflictSentence: (c: Conflict, state: S) => string;
  /** Side-by-side evidence + explicit decision UI for one conflict. */
  renderConflict: (c: Conflict, onDone: () => void) => ReactNode;
  /** Compact view of this replica for the two-pane demo. */
  renderDemoPane: (ferry: Ferry<S>) => ReactNode;
  /** Demo helpers: deterministic fixtures, clearly labelled as fixtures. */
  demo: {
    seed: (ferry: Ferry<S>) => Promise<void>;
    createConflict: (a: Ferry<S>, b: Ferry<S>) => Promise<string>;
    fixtureLabel: string;
  };
}

interface Ctx {
  ferry: Ferry<unknown>;
  app: AppDefinition<unknown>;
}

const FerryCtx = createContext<Ctx | null>(null);
const versions = new WeakMap<object, number>();

export function FerryProvider<S>({ ferry, app, children }: { ferry: Ferry<S>; app: AppDefinition<S>; children: ReactNode }) {
  const value = useMemo(() => ({ ferry: ferry as Ferry<unknown>, app: app as AppDefinition<unknown> }), [ferry, app]);
  return <FerryCtx.Provider value={value}>{children}</FerryCtx.Provider>;
}

/** Subscribes a component to replica changes and returns live data. */
export function useReplica<S>(ferryOverride?: Ferry<S>) {
  const ctx = useContext(FerryCtx);
  const ferry = (ferryOverride ?? ctx?.ferry) as Ferry<S> | undefined;
  if (!ferry) throw new Error('useReplica must be used inside FerryProvider');
  // A per-replica change counter: history/peer/meta updates do not change
  // `state`, so the state object alone is not a sufficient snapshot.
  const version = useSyncExternalStore(
    (fn) =>
      ferry.subscribe(() => {
        versions.set(ferry, (versions.get(ferry) ?? 0) + 1);
        fn();
      }),
    () => versions.get(ferry) ?? 0,
  );
  void version;
  return {
    ferry,
    state: ferry.getState(),
    conflicts: ferry.getConflicts(),
    status: ferry.status(),
  };
}

export function useApp<S>(): AppDefinition<S> {
  const ctx = useContext(FerryCtx);
  if (!ctx) throw new Error('useApp must be used inside FerryProvider');
  return ctx.app as AppDefinition<S>;
}
