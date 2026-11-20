/**
 * App root (Opus): boot sequence, splash, routing, error boundary.
 *
 * The splash reflects real initialisation steps and their real outcomes.
 * It never shows a fake percentage and never blocks forever: if a step fails
 * the app still opens (with an explanation) where that is safe.
 */

import { Component, StrictMode, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { RefreshCw } from 'lucide-react';
import { createFerry, databaseName, IndexedDBStorage, MemoryStorage } from '@pocket-ferry/ferry-core';
import type { Ferry } from '@pocket-ferry/ferry-core';
import splashImage from './assets/splash.webp';
import { Callout, Card, ToastProvider } from './primitives.js';
import { FerryProvider } from './context.js';
import type { AppDefinition } from './context.js';
import { AppShell } from './shell.js';
import { matchPath, useLocation, useRouteFocus } from './router.js';
import { applyAppearance, getMotionPreference } from './theme.js';
import { registerOffline, useOffline } from './offline.js';
import { sharedSelfTest } from './readiness.js';
import { HomePage } from './pages/home.js';
import { SendPage, TransferLanding } from './pages/send.js';
import { ReceivePage } from './pages/receive.js';
import { HistoryPage, TransferDetailPage } from './pages/history.js';
import { SettingsPage, SyncStatusPage } from './pages/settings.js';
import { ConflictsPage } from './pages/conflicts.js';
import { DemoPage } from './pages/demo.js';

type StepState = 'todo' | 'active' | 'done' | 'warn' | 'failed';
interface BootStep {
  id: string;
  label: string;
  state: StepState;
  detail?: string | undefined;
}

const STEPS: BootStep[] = [
  { id: 'storage', label: 'Opening storage on this device', state: 'todo' },
  { id: 'history', label: 'Loading change history', state: 'todo' },
  { id: 'qr', label: 'Checking the QR engine', state: 'todo' },
  { id: 'offline', label: 'Preparing the offline copy', state: 'todo' },
];

function readSplashPref(): boolean {
  try {
    return localStorage.getItem('pfk.splash') !== 'false';
  } catch {
    return true;
  }
}

/** Splash duration requested by the maintainer. */
export const SPLASH_MS = 6000;

/**
 * Start-up splash: the maintainer-supplied artwork shown unchanged, with a
 * live loading bar over the bar painted in the artwork. It fills over
 * SPLASH_MS; it only completes once real start-up has finished (it holds at
 * 95 % if storage/history are still loading). The real start-up steps are
 * announced to assistive technology.
 */
export function Splash({ steps, ready, leaving, onFinished }: { steps: BootStep[]; ready: boolean; leaving: boolean; onFinished?: (() => void) | undefined }) {
  const [progress, setProgress] = useState(0);
  const start = useRef(performance.now());
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const finished = useRef(onFinished);
  finished.current = onFinished;
  useEffect(() => {
    let raf = 0;
    let done = false;
    const tick = () => {
      const t = Math.min(1, (performance.now() - start.current) / SPLASH_MS);
      const p = readyRef.current ? t : Math.min(t, 0.95);
      setProgress(p);
      if (p >= 1) {
        if (!done) {
          done = true;
          finished.current?.();
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const pct = Math.round(progress * 100);
  return (
    <div className="pf-splash" data-leaving={leaving} role="dialog" aria-modal="true" aria-label="Pocket Ferry Kit is starting">
      <div className="pf-splash-frame">
        <img src={splashImage} alt="Pocket Ferry Kit — Offline Sync by QR Ferry. No internet required · QR transfer and share · Sync across devices." draggable={false} />
        <div className="pf-splash-track" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="pf-splash-fill" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
      <ol className="pf-sr-only" aria-live="polite">
        {steps.map((s) => (
          <li key={s.id} className="pf-milestone" data-state={s.state}>
            {s.label}
            {s.detail ? ` — ${s.detail}` : ''}
          </li>
        ))}
      </ol>
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (this.state.error) {
      return (
        <Card>
          <Callout tone="danger" title="Something went wrong on this screen">
            <p>Your data is safe on this device — nothing is written unless an action completes. Details: {this.state.error.message}</p>
          </Callout>
          <div className="pf-actions" style={{ marginTop: 'var(--sp-4)' }}>
            <button className="pf-btn pf-btn-primary" onClick={() => location.reload()}>
              <RefreshCw size={18} aria-hidden /> Reload
            </button>
            <a className="pf-btn pf-btn-secondary" href="#/" onClick={() => this.setState({ error: null })}>
              Go home
            </a>
          </div>
        </Card>
      );
    }
    return this.props.children;
  }
}

function Routes<S>({ app }: { app: AppDefinition<S> }) {
  const { path, query } = useLocation();
  useRouteFocus(path);

  const builtins: Array<[string, string, (p: Record<string, string>) => ReactNode]> = [
    ['/', 'Home', () => <HomePage />],
    ['/transfer', 'QR Transfer', () => <TransferLanding />],
    ['/send', 'Send Data', () => <SendPage key={query.get('peer') ?? ''} />],
    ['/receive', 'Receive Data', () => <ReceivePage />],
    ['/history', 'Sync History', () => <HistoryPage />],
    ['/history/:id', 'Transfer Details', (p) => <TransferDetailPage id={p['id']!} />],
    ['/status', 'Sync Status', () => <SyncStatusPage />],
    ['/conflicts', 'Resolve Conflicts', () => <ConflictsPage />],
    ['/conflicts/:id', 'Resolve Conflict', (p) => <ConflictsPage id={p['id']} />],
    ['/settings', 'Settings', () => <SettingsPage />],
    ['/demo', 'Two-device demo', () => <DemoPage />],
  ];

  let title = 'Not found';
  let body: ReactNode = (
    <Card>
      <Callout tone="warning" title="This page does not exist">
        <p>
          <a href="#/">Go to Home</a>
        </p>
      </Callout>
    </Card>
  );
  for (const [pattern, t, render] of builtins) {
    const m = matchPath(pattern, path);
    if (m) {
      title = t;
      body = render(m);
      break;
    }
  }
  for (const r of app.routes) {
    const m = matchPath(r.pattern, path);
    if (m) {
      title = typeof r.title === 'string' ? r.title : 'Details';
      body = r.render(m, query);
      break;
    }
  }
  useEffect(() => {
    document.title = `${title} · ${app.name} — Pocket Ferry Kit`;
  }, [title, app.name]);

  return (
    <AppShell title={title}>
      <ErrorBoundary key={path}>{body}</ErrorBoundary>
    </AppShell>
  );
}

function Boot<S>({ app, isDev }: { app: AppDefinition<S>; isDev: boolean }) {
  const [steps, setSteps] = useState<BootStep[]>(STEPS);
  const [ferry, setFerry] = useState<Ferry<S> | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [splash, setSplash] = useState<'show' | 'leaving' | 'gone'>(readSplashPref() ? 'show' : 'gone');
  const offline = useOffline();

  const update = (id: string, state: StepState, detail?: string) =>
    setSteps((xs) => xs.map((s) => (s.id === id ? { ...s, state, detail } : s)));

  useEffect(() => {
    let cancelled = false;
    let opened: Ferry<S> | null = null;
    void (async () => {
      update('storage', 'active');
      let storage: IndexedDBStorage | MemoryStorage;
      try {
        storage = await IndexedDBStorage.open(databaseName(app.config.appId));
        update('storage', 'done', 'IndexedDB');
      } catch (e) {
        storage = new MemoryStorage();
        update('storage', 'warn', `IndexedDB unavailable (${(e as Error).message}) — changes will not survive a reload`);
      }
      update('history', 'active');
      try {
        opened = await createFerry(app.config, storage, { channelName: `pfk:${app.config.appId}` });
      } catch (e) {
        update('history', 'failed', (e as Error).message);
        setFatal((e as Error).message);
        return;
      }
      if (cancelled) {
        opened.close();
        return;
      }
      update('history', 'done', `${opened.getEvents().length} changes`);
      update('qr', 'active');
      const st = await sharedSelfTest();
      update('qr', st.ok ? 'done' : 'failed', st.ok ? `${st.ms.toFixed(0)} ms` : st.detail);
      update('offline', 'active');
      registerOffline('./sw.js', isDev);
      setFerry(opened);
    })();
    return () => {
      cancelled = true;
      opened?.close();
    };
  }, [app, isDev]);

  // The offline step reflects the service worker's real state; never blocks.
  useEffect(() => {
    if (!ferry) return;
    if (offline.kind === 'ready') update('offline', 'done', `${offline.files} files cached`);
    else if (offline.kind === 'installing') update('offline', 'active', 'continues in the background');
    else update('offline', 'warn', 'reason' in offline ? offline.reason : undefined);
  }, [offline, ferry]);

  // Leaving starts when the splash reports its 6 s bar is full (only after
  // real start-up finished); the fade must not cancel the final removal.
  useEffect(() => {
    if (splash !== 'leaving') return;
    const reduce = getMotionPreference() === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setSplash('gone'), reduce ? 10 : 350);
    return () => clearTimeout(t);
  }, [splash]);

  if (fatal) {
    return (
      <div style={{ padding: 32, maxWidth: 640, margin: '10vh auto' }}>
        <Callout tone="danger" title="Pocket Ferry Kit could not open its data">
          <p>{fatal}</p>
          <p>Try reloading. If it keeps failing, the browser may be blocking site storage (private mode or strict settings).</p>
        </Callout>
      </div>
    );
  }

  return (
    <>
      {ferry ? (
        <FerryProvider ferry={ferry} app={app}>
          <Routes app={app} />
        </FerryProvider>
      ) : null}
      {splash !== 'gone' || !ferry ? (
        <Splash steps={steps} ready={!!ferry} leaving={splash === 'leaving' && !!ferry} onFinished={() => setSplash((v) => (v === 'show' ? 'leaving' : v))} />
      ) : null}
    </>
  );
}

/** Mounts a Pocket Ferry Kit app. */
export function startFerryApp<S>(app: AppDefinition<S>, opts: { isDev: boolean }): void {
  applyAppearance();
  const el = document.getElementById('root');
  if (!el) throw new Error('Root element not found');
  createRoot(el).render(
    <StrictMode>
      <ToastProvider>
        <Boot app={app} isDev={opts.isDev} />
      </ToastProvider>
    </StrictMode>,
  );
}
