import { useState } from 'react';
import {
  Accessibility,
  Camera,
  CheckCircle2,
  CircleDashed,
  Database,
  Download,
  Gauge,
  HardDrive,
  Info,
  Monitor,
  Moon,
  Palette,
  QrCode,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  XCircle,
  Zap,
} from 'lucide-react';
import { packPayload, unpackPayload } from '@pocket-ferry/ferry-transport-qr';
import { IndexedDBStorage, databaseName } from '@pocket-ferry/ferry-core';
import { HeroScene } from '../art.js';
import { Badge, Callout, Card, KeyValues, Modal, formatBytes, formatWhen, shortId, useToast } from '../primitives.js';
import { useApp, useReplica } from '../context.js';
import { useOffline } from '../offline.js';
import { useReadiness } from '../readiness.js';
import { useAppearance, usePersistentState } from '../theme.js';
import type { MotionPreference, ThemePreference } from '../theme.js';
import { downloadBytes } from '../transfer.js';
import type { ProfileName } from '../transfer.js';

export function SyncStatusPage() {
  const { ferry, status, conflicts } = useReplica<unknown>();
  const offline = useOffline();
  const { checks, usage } = useReadiness(status.storageKind, offline);
  const core = checks.filter((c) => ['storage', 'qr', 'offline'].includes(c.id));
  const ready = core.every((c) => c.ok === true);
  const failing = core.some((c) => c.ok === false);
  return (
    <div className="pf-stack">
      <section className="pf-hero" style={{ minHeight: 240 }} aria-labelledby="status-title">
        <div className="pf-hero-art">
          <HeroScene variant="banner" />
        </div>
        <div className="pf-hero-copy" style={{ flexDirection: 'row', alignItems: 'center', gap: 'var(--sp-6)' }}>
          <span className="pf-ring pf-ring-lg" data-tone={ready ? 'success' : failing ? 'warning' : 'neutral'} aria-hidden>
            {ready ? <CheckCircle2 size={64} /> : <CircleDashed size={64} />}
          </span>
          <div>
            <h1 id="status-title" style={{ fontSize: 'var(--fs-3xl)' }}>{ready ? 'Offline Ready' : failing ? 'Partly ready' : 'Checking…'}</h1>
            <p className="pf-hero-desc" style={{ marginTop: 'var(--sp-2)' }}>
              {ready ? 'Storage, QR engine and the offline copy of the app all checked out on this device just now.' : 'Some checks below need attention before relying on this device offline.'}
            </p>
          </div>
        </div>
      </section>
      <div className="pf-split">
        <Card title="System checks" icon={Zap}>
          <ul className="pf-list">
            {[...checks, { id: 'enc', label: 'Encryption', ok: null as boolean | null, detail: 'Not used. QR frames are plain data; trust comes from scanning in person.' }].map((c) => (
              <li key={c.id} className="pf-row" style={{ minHeight: 56 }}>
                <span className="pf-row-icon" data-tone={c.id === 'enc' ? 'neutral' : c.ok === true ? 'success' : c.ok === false ? 'danger' : 'warning'}>
                  {c.id === 'enc' ? <ShieldAlert size={20} aria-hidden /> : c.ok === true ? <CheckCircle2 size={20} aria-hidden /> : c.ok === false ? <XCircle size={20} aria-hidden /> : <CircleDashed size={20} aria-hidden />}
                </span>
                <span className="pf-row-main">
                  <span className="pf-row-title" style={{ display: 'block' }}>{c.label}</span>
                  <span className="pf-row-sub" style={{ display: 'block', whiteSpace: 'normal' }}>{c.detail}</span>
                </span>
                <Badge tone={c.id === 'enc' ? 'neutral' : c.ok === true ? 'success' : c.ok === false ? 'danger' : 'warning'}>
                  {c.id === 'enc' ? 'Off' : c.ok === true ? 'Ready' : c.ok === false ? 'Not ready' : 'Pending'}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
        <div className="pf-stack">
          <Card title="This replica" icon={Smartphone}>
            <KeyValues
              rows={[
                { label: 'Device id', value: <span className="pf-mono">{shortId(ferry.replicaId, 16)}…</span> },
                { label: 'Changes stored', value: status.eventCount },
                { label: 'Made on this device', value: status.localEventCount },
                { label: 'Waiting for earlier changes', value: status.pendingCount },
                { label: 'Quarantined forks', value: status.forkCount },
                { label: 'Open conflicts', value: conflicts.length },
                { label: 'Last saved', value: formatWhen(status.lastSavedAt) },
                usage?.usage !== undefined ? { label: 'Browser storage used', value: `${formatBytes(usage.usage)} of ${formatBytes(usage.quota)}` } : null,
              ]}
            />
          </Card>
          <Card title="Other devices" icon={Database}>
            {status.peers.length === 0 ? (
              <p className="pf-muted">No other device met yet.</p>
            ) : (
              <ul className="pf-list">
                {status.peers.map((p) => (
                  <li key={p.replicaId} className="pf-row" style={{ minHeight: 52 }}>
                    <span className="pf-row-main">
                      <span className="pf-row-title pf-mono" style={{ display: 'block' }}>{shortId(p.replicaId, 10)}</span>
                      <span className="pf-row-sub" style={{ display: 'block' }}>Last met {formatWhen(p.lastSeenAt)}</span>
                    </span>
                    <Badge tone={p.unsent === 0 ? 'success' : 'warning'}>{p.unsent === 0 ? 'Up to date (as known)' : `${p.unsent} not yet shared`}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

const THEMES: Array<{ v: ThemePreference; label: string; desc: string; icon: typeof Sun }> = [
  { v: 'light', label: 'Light · Coastal', desc: 'Ivory surfaces, deep teal and coral', icon: Sun },
  { v: 'dark', label: 'Dark · Neon Maritime', desc: 'Midnight navy, cyan and violet glow', icon: Moon },
  { v: 'system', label: 'System', desc: 'Follow this device’s setting', icon: Monitor },
];

export function SettingsPage() {
  const app = useApp<unknown>();
  const { ferry, status } = useReplica<unknown>();
  const { pref, resolved, motion, setTheme, setMotion } = useAppearance();
  const [profile, setProfile] = usePersistentState<ProfileName>('pfk.profile', 'fast');
  const [camera, setCamera] = usePersistentState<'environment' | 'user'>('pfk.camera', 'environment');
  const [nativeDecoder, setNativeDecoder] = usePersistentState<boolean>('pfk.nativeDecoder', false);
  const [splash, setSplash] = usePersistentState<boolean>('pfk.splash', true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [persistMsg, setPersistMsg] = useState<string | null>(null);
  const toast = useToast();
  const hasNative = typeof globalThis !== 'undefined' && 'BarcodeDetector' in globalThis;

  return (
    <div>
      <div className="pf-page-head">
        <div>
          <h1>Settings</h1>
          <p>Preferences are stored on this device only. Appearance applies to both sample apps on this site.</p>
        </div>
      </div>
      <div className="pf-grid pf-grid-2" style={{ alignItems: 'start' }}>
        <div className="pf-stack">
          <Card title="Appearance" icon={Palette} action={<Badge tone="accent">Showing {resolved}</Badge>}>
            <div className="pf-stack pf-stack-sm" role="radiogroup" aria-label="Theme">
              {THEMES.map((t) => (
                <label key={t.v} className="pf-choice">
                  <input type="radio" name="theme" checked={pref === t.v} onChange={() => setTheme(t.v)} data-testid={`settings-theme-${t.v}`} />
                  <t.icon size={20} aria-hidden style={{ color: 'var(--accent)', flex: 'none', marginTop: 2 }} />
                  <span>
                    <span className="pf-choice-title" style={{ display: 'block' }}>{t.label}</span>
                    <span className="pf-choice-desc">{t.desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </Card>
          <Card title="Motion & accessibility" icon={Accessibility}>
            <div className="pf-stack pf-stack-sm" role="radiogroup" aria-label="Motion">
              {(
                [
                  ['system', 'Follow system', 'Respect the operating system’s reduce-motion setting'],
                  ['reduce', 'Reduce motion', 'No scan line, fades or glows animating. The QR still animates — that is the data.'],
                  ['allow', 'Allow motion', 'Always show interface animation'],
                ] as Array<[MotionPreference, string, string]>
              ).map(([v, l, d]) => (
                <label key={v} className="pf-choice">
                  <input type="radio" name="motion" checked={motion === v} onChange={() => setMotion(v)} />
                  <span>
                    <span className="pf-choice-title" style={{ display: 'block' }}>{l}</span>
                    <span className="pf-choice-desc">{d}</span>
                  </span>
                </label>
              ))}
            </div>
            <label className="pf-choice" style={{ marginTop: 'var(--sp-3)', alignItems: 'center' }}>
              <span style={{ flex: 1 }}>
                <span className="pf-choice-title" style={{ display: 'block' }}>Startup screen</span>
                <span className="pf-choice-desc">Show the real start-up checks while the app opens</span>
              </span>
              <input type="checkbox" className="pf-switch" checked={splash} onChange={(e) => setSplash(e.target.checked)} />
            </label>
          </Card>
        </div>

        <div className="pf-stack">
          <Card title="Transfer" icon={QrCode}>
            <div className="pf-stack pf-stack-sm">
              <div className="pf-field">
                <label htmlFor="pf-profile"><Gauge size={16} aria-hidden /> Default QR profile</label>
                <select id="pf-profile" className="pf-select" value={profile} onChange={(e) => setProfile(e.target.value as ProfileName)}>
                  <option value="fast">Fast — 200-byte blocks, 10 frames/s</option>
                  <option value="careful">Careful — 100-byte blocks, 5 frames/s</option>
                </select>
              </div>
              <div className="pf-field">
                <label htmlFor="pf-camera"><Camera size={16} aria-hidden /> Camera</label>
                <select id="pf-camera" className="pf-select" value={camera} onChange={(e) => setCamera(e.target.value as 'environment' | 'user')}>
                  <option value="environment">Back camera (phones)</option>
                  <option value="user">Front / laptop camera</option>
                </select>
              </div>
              <label className="pf-choice" style={{ alignItems: 'center' }}>
                <span style={{ flex: 1 }}>
                  <span className="pf-choice-title" style={{ display: 'block' }}>Use the browser’s built-in QR detector</span>
                  <span className="pf-choice-desc">{hasNative ? 'Available in this browser. The bundled decoder is used when off.' : 'Not available in this browser — the bundled decoder is always used.'}</span>
                </span>
                <input type="checkbox" className="pf-switch" checked={nativeDecoder && hasNative} disabled={!hasNative} onChange={(e) => setNativeDecoder(e.target.checked)} />
              </label>
              <Callout tone="neutral" icon={ShieldAlert} title="Encryption: not used">
                <p>Pocket Ferry Kit does not encrypt or sign QR frames. Anyone who can see the screen can read them, and a crafted bundle could claim to be another device. Only scan devices you are standing next to.</p>
              </Callout>
            </div>
          </Card>

          <Card title="Storage & backup" icon={HardDrive}>
            <div className="pf-stack pf-stack-sm">
              <div className="pf-actions">
                <button
                  className="pf-btn pf-btn-secondary"
                  onClick={async () => {
                    const ok = await navigator.storage?.persist?.();
                    setPersistMsg(ok ? 'Persistent storage granted — the browser will not clear this data under pressure.' : 'The browser did not grant persistent storage. Keep a backup file.');
                  }}
                >
                  <Database size={18} aria-hidden /> Keep data persistently
                </button>
                <button
                  className="pf-btn pf-btn-secondary"
                  onClick={async () => {
                    const packed = await packPayload(ferry.exportFor(null).bytes);
                    downloadBytes(packed.envelope, `${app.key}-backup-${new Date().toISOString().slice(0, 10)}.ferry`);
                  }}
                >
                  <Download size={18} aria-hidden /> Export backup
                </button>
                <label className="pf-btn pf-btn-secondary">
                  <Upload size={18} aria-hidden /> Import backup
                  <input
                    type="file"
                    accept=".ferry"
                    className="pf-sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        const buf = new Uint8Array(await f.arrayBuffer());
                        const bytes = buf[0] === 0x50 ? await unpackPayload(buf) : buf;
                        const r = await ferry.import(bytes);
                        toast(r.refusedReason ? { tone: 'danger', title: 'Backup refused', body: r.refusedReason } : { tone: 'success', title: `Backup imported: ${r.applied} new changes`, body: `${r.duplicate} were already here.` });
                      } catch (err) {
                        toast({ tone: 'danger', title: 'Could not read that file', body: (err as Error).message });
                      }
                    }}
                  />
                </label>
              </div>
              {persistMsg ? <p role="status" className="pf-muted">{persistMsg}</p> : null}
              <button className="pf-btn pf-btn-danger" onClick={() => setConfirmReset(true)} style={{ alignSelf: 'flex-start' }}>
                <Trash2 size={18} aria-hidden /> Reset this device…
              </button>
            </div>
          </Card>

          <Card title="About" icon={Info}>
            <KeyValues
              rows={[
                { label: 'App', value: `${app.name} · Pocket Ferry Kit 0.2.0` },
                { label: 'Protocol', value: `v1 · ${app.config.appId} schema ${app.config.schemaVersion}` },
                { label: 'Device id', value: <span className="pf-mono">{shortId(ferry.replicaId, 12)}</span> },
                { label: 'Storage', value: status.storageKind === 'indexeddb' ? 'IndexedDB (this browser profile)' : 'Memory' },
                { label: 'Built with', value: 'Kiro specs + Claude Opus implementation' },
              ]}
            />
          </Card>
        </div>
      </div>
      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="Reset this device?">
        <p style={{ marginBottom: 'var(--sp-4)' }}>
          This permanently deletes all {status.eventCount} changes, transfer history and the device id from this browser. Changes already shared with other devices stay on them. This cannot be undone.
        </p>
        <div className="pf-actions">
          <button className="pf-btn pf-btn-secondary" onClick={() => setConfirmReset(false)}>
            Cancel
          </button>
          <button
            className="pf-btn pf-btn-danger"
            data-testid="confirm-reset"
            onClick={async () => {
              ferry.close();
              await IndexedDBStorage.destroy(databaseName(app.config.appId));
              location.hash = '/';
              location.reload();
            }}
          >
            <RotateCcw size={18} aria-hidden /> Delete everything on this device
          </button>
        </div>
      </Modal>
    </div>
  );
}
