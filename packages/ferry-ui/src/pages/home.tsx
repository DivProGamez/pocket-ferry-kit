import {
  ArrowDownToLine,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  CloudOff,
  Eye,
  History,
  Layers,
  Send,
  XCircle,
} from 'lucide-react';
import { CubeArt, HeroScene, NotepadArt } from '../art.js';
import { Badge, Card, formatBytes, formatWhen } from '../primitives.js';
import { Link } from '../router.js';
import { useApp, useReplica } from '../context.js';
import { useOffline } from '../offline.js';
import { useReadiness } from '../readiness.js';
import { TransferRow } from './history.js';
import heroFerry from '../assets/hero-ferry.webp';

export function HomePage() {
  const app = useApp<unknown>();
  const { ferry, status } = useReplica<unknown>();
  const offline = useOffline();
  const { checks } = useReadiness(status.storageKind, offline);
  const history = ferry.history();
  const coreOk = checks.filter((c) => c.id !== 'camera' && c.id !== 'compression').every((c) => c.ok === true);
  const anyFail = checks.some((c) => c.ok === false && c.id !== 'compression');
  const tone = coreOk ? 'success' : anyFail ? 'warning' : 'neutral';

  return (
    <div className="pf-stack pf-home">
      <section className="pf-hero" aria-labelledby="home-title">
        {/* Dark: the maintainer's ferry artwork; Light: the coastal vector scene. */}
        <div className="pf-hero-art pf-hero-art-light" aria-hidden>
          <HeroScene />
        </div>
        <div className="pf-hero-art pf-hero-art-dark" aria-hidden>
          <img src={heroFerry} alt="" />
        </div>
        <div className="pf-hero-copy">
          <h1 id="home-title">Pocket Ferry Kit</h1>
          <p className="pf-hero-sub">Offline sync by QR ferry</p>
          <p className="pf-hero-desc">
            Carry your changes across the dead zone. {app.name} keeps everything on this device and moves changes to a
            nearby device as animated QR codes — no network, no cloud, no account.
          </p>
          <div className="pf-chip-row">
            <span className="pf-chip" data-tone={offline.kind === 'ready' ? 'success' : 'warning'}>
              <CloudOff size={16} aria-hidden /> {offline.kind === 'ready' ? 'Offline-ready' : 'Works without network'}
            </span>
            <span className="pf-chip" data-tone="neutral">
              <BadgeCheck size={16} aria-hidden /> No cloud needed
            </span>
            <span className="pf-chip" data-tone="violet" title="Each transfer is checked with SHA-256; bundles from a newer app version are refused">
              <Layers size={16} aria-hidden /> Integrity &amp; version checked
            </span>
            <span className="pf-chip" data-tone="warning" title="QR frames are not encrypted. Anyone who can see the screen can read them.">
              <Eye size={16} aria-hidden /> Not encrypted — share in person
            </span>
          </div>
        </div>
      </section>

      <div className="pf-grid pf-grid-2">
        <Link to="/send" className="pf-action pf-action-feature" data-feature="send" data-testid="tile-send">
          <span className="pf-action-icon" data-tone="send">
            <Send size={36} aria-hidden />
          </span>
          <span className="pf-action-body">
            <span className="pf-action-title">Send data</span>
            <span className="pf-action-desc" style={{ display: 'block' }}>
              Package your changes and turn them into QR codes for a nearby device.
            </span>
          </span>
          <span className="pf-action-go" aria-hidden>
            <ChevronRight size={22} />
          </span>
        </Link>
        <Link to="/receive" className="pf-action pf-action-feature" data-feature="receive" data-testid="tile-receive">
          <span className="pf-action-icon" data-tone="receive">
            <ArrowDownToLine size={36} aria-hidden />
          </span>
          <span className="pf-action-body">
            <span className="pf-action-title">Receive data</span>
            <span className="pf-action-desc" style={{ display: 'block' }}>
              Scan QR codes, verify integrity and merge changes — offline.
            </span>
          </span>
          <span className="pf-action-go" aria-hidden>
            <ChevronRight size={22} />
          </span>
        </Link>
        {app.key === 'tool-library' ? (
          <>
            <DomainTile />
            <SiblingTile />
          </>
        ) : (
          <>
            <SiblingTile />
            <DomainTile />
          </>
        )}
      </div>

      <div className="pf-split pf-home-bottom">
        <Card
          title="Recent syncs"
          icon={History}
          action={
            <Link to="/history" className="pf-btn pf-btn-ghost pf-btn-sm">
              View all <ArrowRight size={16} aria-hidden />
            </Link>
          }
        >
          {history.length === 0 ? (
            <p className="pf-muted">
              No transfers yet. Every send and receive will be listed here with its real size, frames and outcome.
            </p>
          ) : (
            <ul className="pf-list pf-list-divided">
              {history.slice(0, 3).map((r) => (
                <li key={r.id}>
                  <TransferRow record={r} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Transfer readiness" icon={Layers} action={<Badge tone={tone} icon={coreOk ? CheckCircle2 : undefined}>{coreOk ? 'Ready' : anyFail ? 'Check needed' : 'Checking…'}</Badge>}>
          <div className="pf-readiness-main">
            <span className="pf-ring pf-ring-lg" data-tone={tone} aria-hidden>
              {coreOk ? <CheckCircle2 size={56} /> : <CircleDashed size={56} />}
            </span>
            <div>
              <h3 className="pf-readiness-title">{coreOk ? 'All systems ready' : anyFail ? 'Partly ready' : 'Checking this device…'}</h3>
              <p className="pf-muted">
                {coreOk ? 'You can send and receive data offline right now.' : 'Open Sync status for details.'}
              </p>
              <p className="pf-subtle" style={{ fontSize: 'var(--fs-xs)', marginTop: 4 }}>
                {status.eventCount} changes stored ({formatBytes(new TextEncoder().encode(JSON.stringify(ferry.getEvents())).length)}) · last saved{' '}
                {formatWhen(status.lastSavedAt)}
              </p>
            </div>
          </div>
          <ul className="pf-check-row" aria-label="Readiness checks">
            {checks.map((c) => (
              <li key={c.id} data-state={c.ok === true ? 'done' : c.ok === false ? 'failed' : 'active'} title={c.detail}>
                {c.ok === true ? <CheckCircle2 size={16} aria-hidden /> : c.ok === false ? <XCircle size={16} aria-hidden /> : <CircleDashed size={16} aria-hidden />}
                {c.label}
                <span className="pf-sr-only"> — {c.detail}</span>
              </li>
            ))}
            <li>
              <Link to="/status" className="pf-check-link">
                Details <ArrowRight size={14} aria-hidden />
              </Link>
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

function DomainTile() {
  const app = useApp<unknown>();
  const { ferry, state } = useReplica<unknown>();
  const stats = app.homeStats(state, ferry);
  return (
    <Link to={app.nav.path} className="pf-action pf-action-art" data-testid="tile-domain">
      <span className="pf-action-icon" data-tone={app.key === 'tool-library' ? 'tools' : 'notes'}>
        <app.nav.icon size={32} aria-hidden />
      </span>
      <span className="pf-action-body">
        <span className="pf-action-title">{app.nav.label}</span>
        <span className="pf-action-desc" style={{ display: 'block' }}>
          {app.nav.description}
        </span>
        <span className="pf-action-meta" style={{ display: 'block' }} data-testid="domain-stats">
          {stats.map((s) => `${s.value} ${s.label.toLowerCase()}`).join(' · ')}
        </span>
      </span>
      <span className="pf-action-illus" aria-hidden>
        {app.key === 'tool-library' ? <CubeArt /> : <NotepadArt />}
      </span>
      <span className="pf-action-go" aria-hidden>
        <ChevronRight size={22} />
      </span>
    </Link>
  );
}

function SiblingTile() {
  const app = useApp<unknown>();
  return (
    <a href={app.sibling.href} className="pf-action pf-action-art" data-testid="tile-sibling">
      <span className="pf-action-icon" data-tone={app.key === 'tool-library' ? 'notes' : 'tools'}>
        <app.sibling.icon size={32} aria-hidden />
      </span>
      <span className="pf-action-body">
        <span className="pf-action-title">{app.sibling.label}</span>
        <span className="pf-action-desc" style={{ display: 'block' }}>
          {app.sibling.description}
        </span>
        <span className="pf-action-meta" style={{ display: 'block' }}>
          Separate app · same kit, same theme
        </span>
      </span>
      <span className="pf-action-illus" aria-hidden>
        {app.key === 'tool-library' ? <NotepadArt /> : <CubeArt />}
      </span>
      <span className="pf-action-go" aria-hidden>
        <ChevronRight size={22} />
      </span>
    </a>
  );
}
