/**
 * Service worker registration + truthful offline readiness (Opus).
 * "Works offline: ready" is only reported after the service worker confirms
 * every precache entry is stored (it posts {type:'pf-precache-complete'}).
 */

import { useSyncExternalStore } from 'react';

export type OfflineState =
  | { kind: 'unsupported'; reason: string }
  | { kind: 'dev'; reason: string }
  | { kind: 'installing' }
  | { kind: 'ready'; files: number }
  | { kind: 'error'; reason: string };

let state: OfflineState = { kind: 'installing' };
const subs = new Set<() => void>();
const set = (s: OfflineState) => {
  state = s;
  subs.forEach((f) => f());
};

export function registerOffline(swUrl = './sw.js', isDev = false): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    set({ kind: 'unsupported', reason: 'This browser has no service worker support.' });
    return;
  }
  if (!window.isSecureContext) {
    set({ kind: 'unsupported', reason: 'Offline install needs https:// or localhost.' });
    return;
  }
  if (isDev) {
    set({ kind: 'dev', reason: 'Development server — offline caching runs only in the production build.' });
    return;
  }
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
    const d = e.data as { type?: string; files?: number; error?: string } | null;
    if (d?.type === 'pf-precache-complete') set({ kind: 'ready', files: d.files ?? 0 });
    if (d?.type === 'pf-precache-error') set({ kind: 'error', reason: d.error ?? 'precache failed' });
  });
  navigator.serviceWorker
    .register(swUrl, { scope: './' })
    .then(async (reg) => {
      await navigator.serviceWorker.ready;
      const sw = reg.active ?? reg.waiting ?? reg.installing;
      sw?.postMessage({ type: 'pf-check-precache' });
    })
    .catch((e: Error) => set({ kind: 'error', reason: e.message }));
}

export function useOffline(): OfflineState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
    () => state,
  );
}

export function offlineLabel(s: OfflineState): { text: string; tone: 'success' | 'warning' | 'neutral' | 'danger' } {
  switch (s.kind) {
    case 'ready':
      return { text: 'Works offline: ready', tone: 'success' };
    case 'installing':
      return { text: 'Preparing offline copy…', tone: 'warning' };
    case 'dev':
      return { text: 'Offline copy: build only', tone: 'neutral' };
    case 'unsupported':
      return { text: 'Offline copy unavailable', tone: 'warning' };
    case 'error':
      return { text: 'Offline copy failed', tone: 'danger' };
  }
}
