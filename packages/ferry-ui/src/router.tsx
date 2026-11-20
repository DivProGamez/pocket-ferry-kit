/**
 * Minimal hash router (Opus). Hash routes work on any static host (GitHub
 * Pages), survive offline reloads from the service worker, and keep the
 * active route when the theme changes or the page reloads.
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';

export interface Location {
  path: string;
  query: URLSearchParams;
}

function parse(): Location {
  const raw = (globalThis.location?.hash ?? '').replace(/^#/, '') || '/';
  const [path = '/', q = ''] = raw.split('?');
  return { path: path.startsWith('/') ? path : `/${path}`, query: new URLSearchParams(q) };
}

let current = typeof window !== 'undefined' ? parse() : { path: '/', query: new URLSearchParams() };
const subs = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    current = parse();
    subs.forEach((s) => s());
  });
}

export function useLocation(): Location {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => current,
    () => current,
  );
}

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  const hash = `#${to}`;
  if (opts.replace) {
    history.replaceState(null, '', hash);
    current = parse();
    subs.forEach((s) => s());
  } else if (location.hash !== hash) {
    location.hash = to;
  }
}

/** Matches "/tools/:id" against "/tools/tool-123". */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const a = path.split('/').filter(Boolean);
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    const seg = p[i]!;
    const val = a[i]!;
    if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(val);
    else if (seg !== val) return null;
  }
  return params;
}

export function isActive(target: string, path: string): boolean {
  if (target === '/') return path === '/';
  return path === target || path.startsWith(`${target}/`);
}

export function Link({
  to,
  children,
  ...rest
}: { to: string; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return (
    <a
      href={`#${to}`}
      {...rest}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        rest.onClick?.(e);
      }}
    >
      {children}
    </a>
  );
}

/** Scrolls to top and moves focus to the main heading on route change (a11y). */
export function useRouteFocus(path: string): void {
  const first = useRef(true);
  useEffect(() => {
    // Initial load keeps natural focus order (skip link first); only route
    // changes move focus to the new page heading.
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    const h = document.querySelector<HTMLElement>('#pf-main h1');
    if (h) {
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
    }
  }, [path]);
}
