/**
 * AppShell (Opus): sidebar (full ≥1200px, icon rail 900–1199px, drawer <900px),
 * top bar, page content and the always-true status bar from UX-DESIGN.md.
 */

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  CloudOff,
  ExternalLink,
  GitCompareArrows,
  HardDrive,
  History,
  Home,
  Menu,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Smartphone,
  SplitSquareHorizontal,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link, isActive, navigate, useLocation } from './router.js';
import { LighthouseArt, Logo, Wordmark } from './art.js';
import { ThemeToggle, formatWhen, shortId } from './primitives.js';
import { useApp, useReplica } from './context.js';
import { offlineLabel, useOffline } from './offline.js';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  external?: boolean;
  count?: number;
}

export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const app = useApp<unknown>();
  const { ferry, conflicts, status } = useReplica<unknown>();
  const offline = useOffline();
  const { path } = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const toolsFirst = app.key === 'tool-library';
  const domain: NavItem = { to: app.nav.path, label: app.nav.label, icon: app.nav.icon };
  const sibling: NavItem = { to: app.sibling.href, label: app.sibling.label, icon: app.sibling.icon, external: true };
  const main: NavItem[] = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/send', label: 'Send Data', icon: Send },
    { to: '/receive', label: 'Receive Data', icon: ArrowDownToLine },
    ...(toolsFirst ? [domain, sibling] : [sibling, domain]),
    { to: '/history', label: 'Sync History', icon: History },
    { to: '/conflicts', label: 'Conflicts', icon: GitCompareArrows, count: conflicts.length },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];
  const more: NavItem[] = [
    { to: '/status', label: 'Sync Status', icon: Zap },
    { to: '/demo', label: 'Two-device demo', icon: SplitSquareHorizontal },
  ];
  const off = offlineLabel(offline);
  const unsentPeer = status.peers[0];

  const renderLink = (n: NavItem) =>
    n.external ? (
      <a key={n.to} className="pf-nav-link" href={n.to} title={n.label}>
        <n.icon size={20} aria-hidden />
        <span className="pf-nav-text">{n.label}</span>
        <ExternalLink size={14} className="pf-nav-ext" aria-label="(separate app)" />
      </a>
    ) : (
      <Link key={n.to} to={n.to} className="pf-nav-link" aria-current={isActive(n.to, path) ? 'page' : undefined} title={n.label}>
        <n.icon size={20} aria-hidden />
        <span className="pf-nav-text">{n.label}</span>
        {n.count ? (
          <span className="pf-nav-count" aria-label={`${n.count} need a decision`}>
            {n.count}
          </span>
        ) : null}
      </Link>
    );

  return (
    <div className="pf-shell" data-drawer={drawer ? 'open' : 'closed'}>
      <a href="#pf-main" className="pf-skip" onClick={(e) => { e.preventDefault(); document.getElementById('pf-main')?.focus(); }}>
        Skip to content
      </a>
      <aside className="pf-sidebar" aria-label="Main navigation">
        <Link to="/" className="pf-brand" aria-label={`Pocket Ferry Kit — ${app.name} home`}>
          <Logo size={42} />
          <Wordmark appName={app.name} />
        </Link>
        <nav className="pf-nav" aria-label="Sections">
          {main.map(renderLink)}
          <div className="pf-nav-label">More</div>
          {more.map(renderLink)}
        </nav>
        <section className="pf-side-status" aria-label="Quick status">
          <h2>
            <Zap size={16} aria-hidden style={{ color: 'var(--accent)' }} /> Quick status
          </h2>
          <div className="pf-side-row">
            <span><CloudOff size={15} aria-hidden /> Network</span>
            <span className="pf-badge" data-tone="info">Not required</span>
          </div>
          <div className="pf-side-row">
            <span><HardDrive size={15} aria-hidden /> Offline copy</span>
            <span className="pf-badge" data-tone={off.tone}>{offline.kind === 'ready' ? 'Ready' : offline.kind === 'dev' ? 'Build only' : offline.kind === 'installing' ? 'Preparing' : 'Unavailable'}</span>
          </div>
          <div className="pf-side-row">
            <span><ShieldAlert size={15} aria-hidden /> Encryption</span>
            <span className="pf-badge" data-tone="neutral" title="QR frames are readable by anyone who can see the screen">Not used</span>
          </div>
          <div className="pf-side-row">
            <span><Smartphone size={15} aria-hidden /> This device</span>
            <span className="pf-mono">{shortId(ferry.replicaId)}</span>
          </div>
        </section>
        <div className="pf-side-art" aria-hidden>
          <LighthouseArt />
        </div>
      </aside>
      {drawer ? <div className="pf-scrim" onClick={() => setDrawer(false)} /> : null}

      <div className="pf-main">
        <header className="pf-topbar">
          <button className="pf-icon-btn pf-menu-btn" aria-label="Open navigation" aria-expanded={drawer} onClick={() => setDrawer(true)}>
            <Menu size={20} />
          </button>
          <div className="pf-topbar-title" aria-hidden>
            {title}
          </div>
          <form
            className="pf-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(app.searchPath(q.trim()));
            }}
          >
            <Search size={18} aria-hidden />
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={app.searchPlaceholder} aria-label={app.searchPlaceholder} />
            <span className="pf-kbd" aria-hidden>Ctrl K</span>
          </form>
          <span className="pf-topbar-spacer" />
          <span className="pf-chip pf-hide-sm pf-offline-chip" data-tone={off.tone} title={offline.kind === 'dev' || offline.kind === 'unsupported' || offline.kind === 'error' ? offline.reason : undefined}>
            {offline.kind === 'ready' ? <CheckCircle2 size={15} aria-hidden /> : <CloudOff size={15} aria-hidden />}
            {off.text}
          </span>
          {conflicts.length > 0 ? (
            <Link to="/conflicts" className="pf-chip" data-tone="warning">
              <GitCompareArrows size={15} aria-hidden />
              {conflicts.length}<span className="pf-hide-md">&nbsp;need{conflicts.length === 1 ? 's' : ''} a decision</span>
              <span className="pf-show-md">&nbsp;conflict{conflicts.length === 1 ? '' : 's'}</span>
            </Link>
          ) : null}
          <ThemeToggle />
        </header>

        <main id="pf-main" className="pf-content" tabIndex={-1}>
          {children}
        </main>

        <footer className="pf-statusbar" aria-label="Device status" aria-live="polite">
          <span>
            <HardDrive size={14} aria-hidden />
            {status.lastSavedAt ? `Saved on this device · ${formatWhen(status.lastSavedAt)}` : 'Nothing saved yet'}
          </span>
          {unsentPeer ? (
            <span>
              <Send size={14} aria-hidden />
              {unsentPeer.unsent === 0
                ? `Up to date with device ${shortId(unsentPeer.replicaId)} (as far as this device knows)`
                : `${unsentPeer.unsent} change${unsentPeer.unsent === 1 ? '' : 's'} not yet shared with device ${shortId(unsentPeer.replicaId)}`}
            </span>
          ) : (
            <span>
              <Send size={14} aria-hidden />
              No other device met yet
            </span>
          )}
          <span>
            <GitCompareArrows size={14} aria-hidden />
            {conflicts.length === 0 ? 'No conflicts' : `${conflicts.length} conflict${conflicts.length === 1 ? ' needs' : 's need'} a decision`}
          </span>
          {status.pendingCount > 0 ? <span>{status.pendingCount} change(s) waiting for earlier changes</span> : null}
          <span>
            <CloudOff size={14} aria-hidden />
            Network: not required
          </span>
        </footer>
      </div>
    </div>
  );
}
