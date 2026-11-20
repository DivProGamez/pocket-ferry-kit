/**
 * Shared UI primitives (Opus): badges, cards, stepper, modal, drawer, toasts,
 * empty state, key/value list, progress, callout, theme toggle.
 * All colours come from tokens; nothing here is theme-specific.
 */

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleAlert,
  Info,
  Monitor,
  Moon,
  Sun,
  X,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAppearance } from './theme.js';
import type { ThemePreference } from './theme.js';

export type Tone = 'accent' | 'violet' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export function Badge({ tone = 'neutral', icon: Icon, children }: { tone?: Tone; icon?: LucideIcon | undefined; children: ReactNode }) {
  return (
    <span className="pf-badge" data-tone={tone}>
      {Icon ? <Icon size={14} aria-hidden /> : null}
      {children}
    </span>
  );
}

export function Card({
  title,
  icon: Icon,
  action,
  children,
  className = '',
  tight,
  as: As = 'section',
  labelledBy,
}: {
  title?: ReactNode;
  icon?: LucideIcon | undefined;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  tight?: boolean;
  as?: 'section' | 'div' | 'article';
  labelledBy?: string;
}) {
  const id = useId();
  const headingId = labelledBy ?? `${id}-h`;
  return (
    <As className={`pf-card ${tight ? 'pf-card-tight' : ''} ${className}`} aria-labelledby={title ? headingId : undefined}>
      {title || action ? (
        <div className="pf-card-head">
          {title ? (
            <h2 id={headingId}>
              {Icon ? <Icon size={20} aria-hidden style={{ color: 'var(--accent)' }} /> : null}
              {title}
            </h2>
          ) : (
            <span />
          )}
          {action}
        </div>
      ) : null}
      {children}
    </As>
  );
}

export function Stat({ icon: Icon, tone, value, label }: { icon: LucideIcon; tone: Tone; value: ReactNode; label: string }) {
  return (
    <div className="pf-card pf-card-flush">
      <div className="pf-stat">
        <span className="pf-stat-icon" data-tone={tone}>
          <Icon size={22} aria-hidden />
        </span>
        <div>
          <div className="pf-stat-value">{value}</div>
          <div className="pf-stat-label">{label}</div>
        </div>
      </div>
    </div>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="pf-stepper" aria-label="Progress">
      {steps.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo';
        return (
          <li key={s} className="pf-step" data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="pf-step-dot" aria-hidden>
              {state === 'done' ? <Check size={20} strokeWidth={3} /> : i + 1}
            </span>
            <span className="pf-step-label">
              {s}
              <span className="pf-sr-only">{state === 'done' ? ' (done)' : state === 'current' ? ' (current step)' : ''}</span>
            </span>
            {i < steps.length - 1 ? <span className="pf-step-line" aria-hidden /> : null}
          </li>
        );
      })}
    </ol>
  );
}

export function Progress({ value, max, label, tone }: { value: number; max: number; label: string; tone?: 'success' }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="pf-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} data-tone={tone}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Callout({ tone = 'info', title, children, icon }: { tone?: Tone; title?: ReactNode; children?: ReactNode; icon?: LucideIcon }) {
  const Icon = icon ?? (tone === 'danger' ? XCircle : tone === 'warning' ? AlertTriangle : tone === 'success' ? CheckCircle2 : Info);
  return (
    <div className="pf-callout" data-tone={tone} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon size={20} aria-hidden />
      <div>
        {title ? <div className="pf-callout-title">{title}</div> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}

export function KeyValues({ rows }: { rows: Array<{ icon?: LucideIcon; label: string; value: ReactNode } | null | false> }) {
  return (
    <dl className="pf-kv">
      {rows.filter(Boolean).map((r) => {
        const row = r as { icon?: LucideIcon; label: string; value: ReactNode };
        const Icon = row.icon;
        return (
          <div key={row.label}>
            <dt>
              {Icon ? <Icon size={18} aria-hidden /> : null}
              {row.label}
            </dt>
            <dd>{row.value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function EmptyState({ art, title, children, action }: { art?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="pf-empty">
      {art}
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

// ─── Modal & drawer (focus-trapped, Escape to close) ─────────────────────────

function useDialogBehaviour(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () =>
      Array.from(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter(
        (x) => !x.hasAttribute('disabled'),
      );
    // Prefer the first form field; fall back to the first control (e.g. close).
    const firstField = el?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), select, textarea');
    (firstField ?? focusables()[0] ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Tab') {
        const f = focusables();
        if (f.length === 0) return;
        const first = f[0]!;
        const last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  return ref;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useDialogBehaviour(open, onClose);
  const id = useId();
  if (!open) return null;
  return (
    <div className="pf-modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`pf-modal ${wide ? 'pf-modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <div className="pf-drawer-head">
          <h2 id={id}>{title}</h2>
          <button className="pf-icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useDialogBehaviour(open, onClose);
  const id = useId();
  if (!open) return null;
  return (
    <>
      <div className="pf-drawer-scrim" onClick={onClose} />
      <div ref={ref} className="pf-drawer" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <div className="pf-drawer-head">
          <h2 id={id}>{title}</h2>
          <button className="pf-icon-btn" onClick={onClose} aria-label="Close panel">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

// ─── Toasts (ARIA live region) ───────────────────────────────────────────────

interface ToastItem {
  id: number;
  tone: Tone;
  title: string;
  body?: string | undefined;
}
const ToastCtx = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((t: Omit<ToastItem, 'id'>) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-3), { ...t, id }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), t.tone === 'danger' ? 9000 : 5000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pf-toasts" role="status" aria-live="polite">
        {items.map((t) => {
          const Icon = t.tone === 'danger' ? CircleAlert : t.tone === 'warning' ? AlertTriangle : t.tone === 'success' ? CheckCircle2 : Info;
          return (
            <div key={t.id} className="pf-toast" data-tone={t.tone}>
              <Icon size={20} aria-hidden />
              <div className="pf-toast-body">
                <div className="pf-toast-title">{t.title}</div>
                {t.body ? <div className="pf-muted">{t.body}</div> : null}
              </div>
              <button className="pf-icon-btn" style={{ width: 28, height: 28 }} aria-label="Dismiss" onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))}>
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// ─── Theme toggle (top bar quick switch + menu) ──────────────────────────────

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: LucideIcon }> = [
  { value: 'light', label: 'Light · Coastal', icon: Sun },
  { value: 'dark', label: 'Dark · Neon Maritime', icon: Moon },
  { value: 'system', label: 'Match system', icon: Monitor },
];

export function ThemeToggle() {
  const { pref, resolved, setTheme } = useAppearance();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const Current = pref === 'system' ? Monitor : resolved === 'dark' ? Moon : Sun;
  return (
    <div className="pf-tooltip-host" ref={wrap}>
      <button
        className="pf-icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Appearance: ${pref === 'system' ? `system (${resolved})` : pref}. Change appearance`}
        onClick={() => setOpen((o) => !o)}
        data-testid="theme-toggle"
      >
        <Current size={18} />
      </button>
      {open ? (
        <div className="pf-theme-menu" role="menu" aria-label="Appearance">
          {THEME_OPTIONS.map((o) => (
            <button
              key={o.value}
              role="menuitemradio"
              aria-checked={pref === o.value}
              onClick={() => {
                setTheme(o.value);
                setOpen(false);
              }}
              data-testid={`theme-${o.value}`}
            >
              <o.icon size={16} aria-hidden />
              {o.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function formatBytes(n: number | undefined): string {
  if (n === undefined || Number.isNaN(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatWhen(iso: string | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const sameDay = d.toDateString() === now.toDateString();
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay) return `Today, ${time}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}, ${time}`;
}

export function formatDuration(ms: number | undefined): string {
  if (ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`;
}

export function shortId(id: string | undefined | null, n = 6): string {
  return id ? id.slice(0, n) : '—';
}
