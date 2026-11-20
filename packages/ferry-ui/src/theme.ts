/**
 * Appearance: Light / Dark / System, plus motion preference (Opus).
 * Shared by both apps (same origin → same localStorage key → same choice).
 * Every storage access is guarded: private mode or blocked storage must not
 * break the UI — it simply falls back to "system".
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type MotionPreference = 'system' | 'reduce' | 'allow';

export const THEME_KEY = 'pfk.theme';
export const MOTION_KEY = 'pfk.motion';

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    /* storage unavailable: preference lasts for this page only */
  }
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function getThemePreference(): ThemePreference {
  const v = read(THEME_KEY);
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
}
export function getMotionPreference(): MotionPreference {
  const v = read(MOTION_KEY);
  return v === 'reduce' || v === 'allow' ? v : 'system';
}

function systemTheme(): ResolvedTheme {
  return globalThis.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function resolveTheme(pref: ThemePreference = getThemePreference()): ResolvedTheme {
  return pref === 'system' ? systemTheme() : pref;
}

export function applyAppearance(): void {
  const root = document.documentElement;
  const resolved = resolveTheme();
  root.dataset['theme'] = resolved;
  root.dataset['themePref'] = getThemePreference();
  const motion = getMotionPreference();
  if (motion === 'system') delete root.dataset['motion'];
  else root.dataset['motion'] = motion;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', resolved === 'dark' ? '#031326' : '#f6f9fc');
}

export function setThemePreference(pref: ThemePreference): void {
  write(THEME_KEY, pref);
  applyAppearance();
  emit();
}
export function setMotionPreference(pref: MotionPreference): void {
  write(MOTION_KEY, pref);
  applyAppearance();
  emit();
}

let watching = false;
function watchSystem(): void {
  if (watching || !globalThis.matchMedia) return;
  watching = true;
  globalThis.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    applyAppearance();
    emit();
  });
  // Another tab (e.g. the sibling app) changed the preference.
  globalThis.addEventListener?.('storage', (e) => {
    if (e.key === THEME_KEY || e.key === MOTION_KEY) {
      applyAppearance();
      emit();
    }
  });
}

function subscribe(fn: () => void): () => void {
  watchSystem();
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAppearance() {
  const pref = useSyncExternalStore(subscribe, getThemePreference, () => 'system' as ThemePreference);
  const resolved = useSyncExternalStore(subscribe, () => resolveTheme(), () => 'dark' as ResolvedTheme);
  const motion = useSyncExternalStore(subscribe, getMotionPreference, () => 'system' as MotionPreference);
  return { pref, resolved, motion, setTheme: setThemePreference, setMotion: setMotionPreference };
}

export function prefersReducedMotion(): boolean {
  const m = getMotionPreference();
  if (m === 'reduce') return true;
  if (m === 'allow') return false;
  return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Inline boot script for index.html (prevents a flash of the wrong theme).
 * Kept in sync with the logic above; duplicated as a literal in each index.html.
 */
export const THEME_BOOT_SNIPPET = `(function(){try{var p=localStorage.getItem('${THEME_KEY}');var m=localStorage.getItem('${MOTION_KEY}');}catch(e){}var t=(p==='light'||p==='dark')?p:(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');var r=document.documentElement;r.dataset.theme=t;if(m==='reduce'||m==='allow')r.dataset.motion=m;})();`;

// ─── Small persisted settings & drafts ───────────────────────────────────────

/** A localStorage-backed value (per-device convenience; never business data). */
export function usePersistentState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const raw = read(key);
    if (raw === null) return initial;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (v: T) => {
      setValue(v);
      write(key, JSON.stringify(v));
    },
    [key],
  );
  return [value, set];
}

/**
 * Unsaved form draft that survives reloads and theme switches. Cleared on save.
 * Drafts are labelled as unsaved in the UI — they are not part of the ferry log.
 */
export function useDraft<T extends object>(key: string, initial: T) {
  const storageKey = `pfk.draft.${key}`;
  const [draft, setDraft] = useState<T>(() => {
    const raw = read(storageKey);
    if (!raw) return initial;
    try {
      return { ...initial, ...(JSON.parse(raw) as Partial<T>) };
    } catch {
      return initial;
    }
  });
  const [restored] = useState(() => read(storageKey) !== null);
  useEffect(() => {
    write(storageKey, JSON.stringify(draft));
  }, [draft, storageKey]);
  const clear = useCallback(() => {
    try {
      globalThis.localStorage?.removeItem(storageKey);
    } catch {
      /* ignore */
    }
  }, [storageKey]);
  return { draft, setDraft, clear, restored };
}
