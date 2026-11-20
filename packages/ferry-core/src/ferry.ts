/**
 * createFerry — the public replica API from ARCHITECTURE.md (Opus, Spec 2).
 *
 *   commit(type, payload)       create a local event
 *   getState() / subscribe(fn)  read state, observe updates
 *   hello()                     advertise what this replica has
 *   exportFor(helloBytes?)      missing changes for a peer
 *   import(bytes)               validate + apply atomically, returns a report
 *   getConflicts() / resolve()  inspect and explicitly resolve conflicts
 *   status()                    replica id, vector, pending, unsent per peer
 *
 * Design rules preserved: custom append-only log (D1), per-event version
 * vectors (D2), full replay on import (D3), conflicts derived and
 * resolutions recorded (D4). Wall-clock `at` is display-only.
 */

import type {
  Bundle,
  Conflict,
  EventKey,
  FerryConfig,
  FerryEvent,
  HelloMessage,
  ImportReport,
  ReplicaId,
  ResolutionPayload,
  VersionVector,
} from './types.js';
import { MemoryLog } from './log.js';
import type { ForkRecord } from './log.js';
import { MemoryPendingStore } from './pending.js';
import { eventKey, makeEvent, sortEvents } from './events.js';
import { foldEvents } from './fold.js';
import { decodeBundle, decodeHello, encodeBundle, encodeHello } from './bundle.js';
import { deserialiseBytes } from './serialise.js';
import { generateReplicaId, isValidReplicaId } from './ids.js';
import { get as vvGet, merge as vvMerge, happenedBefore, concurrent } from './version-vector.js';
import { MemoryConflictSet } from './conflicts.js';
import type { FerryStorage, StorageWrite } from './storage.js';
import { StorageCollisionError } from './storage.js';

export const RESOLVE_EVENT_TYPE = 'ferry/resolve';
/** Upper bound on events accepted in one bundle (untrusted input). */
export const MAX_BUNDLE_EVENTS = 20000;

// ─── Public types ────────────────────────────────────────────────────────────

export interface PeerInfo {
  replicaId: ReplicaId;
  /** Highest vector we know the peer holds (from its hello or bundles). */
  knownVV: VersionVector;
  lastSeenAt: string;
  label?: string;
}

export type TransferDirection = 'sent' | 'received';
export type TransferStatus =
  | 'displayed' // sender showed frames; receipt cannot be confirmed over a one-way channel
  | 'completed' // receiver verified integrity and imported
  | 'partial' // imported, but some events wait for earlier changes
  | 'failed'
  | 'cancelled'
  | 'rejected';

export interface TransferRecord {
  id: string;
  direction: TransferDirection;
  status: TransferStatus;
  transport: 'qr-camera' | 'qr-simulated' | 'qr-image' | 'file' | 'manual-text';
  payloadKind: 'bundle' | 'hello';
  startedAt: string;
  endedAt: string;
  durationMs: number;
  peerReplica?: ReplicaId | undefined;
  sessionId?: string | undefined;
  rawBytes?: number | undefined;
  envelopeBytes?: number | undefined;
  compression?: string | undefined;
  framesShown?: number | undefined;
  framesDecoded?: number | undefined;
  blocksNeeded?: number | undefined;
  eventCount?: number | undefined;
  /** Entity summary, e.g. ["Cordless drill", "Ladder"] — display only. */
  summary?: string[] | undefined;
  report?: (Omit<ImportReport, 'newConflicts'> & { newConflicts: number; forks?: number }) | undefined;
  error?: string | undefined;
}

export interface FullImportReport extends ImportReport {
  forks: number;
  fromReplica: ReplicaId;
  eventCount: number;
  /** Set when the whole bundle was refused (nothing stored). */
  refusedReason?: string;
}

export interface FerryStatus {
  replicaId: ReplicaId;
  vv: VersionVector;
  eventCount: number;
  localEventCount: number;
  pendingCount: number;
  forkCount: number;
  openConflicts: number;
  peers: Array<PeerInfo & { unsent: number }>;
  storageKind: FerryStorage['kind'];
  lastSavedAt: string | null;
}

export type Inspected =
  | { kind: 'hello'; hello: HelloMessage }
  | { kind: 'bundle'; bundle: Bundle }
  | { kind: 'unknown'; reason: string };

export interface Ferry<S> {
  readonly replicaId: ReplicaId;
  readonly appId: string;
  getState(): S;
  getEvents(): ReadonlyArray<FerryEvent>;
  getVV(): VersionVector;
  getConflicts(): ReadonlyArray<Conflict>;
  getForks(): ReadonlyArray<ForkRecord>;
  getPending(): ReadonlyArray<FerryEvent>;
  subscribe(fn: () => void): () => void;
  commit<P>(type: string, payload: P): Promise<FerryEvent<P>>;
  resolve(conflictId: string, outcome: string, note: string): Promise<FerryEvent<ResolutionPayload>>;
  hello(): Uint8Array;
  inspect(bytes: Uint8Array): Inspected;
  /** Events the peer lacks. With no argument (blind mode) uses nothing → everything. */
  exportFor(peer?: Uint8Array | HelloMessage | VersionVector | null): { bytes: Uint8Array; events: ReadonlyArray<FerryEvent> };
  import(bytes: Uint8Array): Promise<FullImportReport>;
  /** Records a peer's hello (we now know exactly what it has). */
  notePeerHello(hello: HelloMessage): Promise<void>;
  peers(): ReadonlyArray<PeerInfo>;
  unsentTo(peer: ReplicaId): number;
  status(): FerryStatus;
  history(): ReadonlyArray<TransferRecord>;
  recordTransfer(rec: Omit<TransferRecord, 'id'> & { id?: string }): Promise<TransferRecord>;
  getMeta<T>(key: string): T | undefined;
  setMeta(key: string, value: unknown): Promise<void>;
  /** Re-reads storage (e.g. another tab wrote). */
  reload(): Promise<void>;
  close(): void;
}

export interface CreateFerryOptions {
  /** BroadcastChannel name for multi-tab refresh; omit to disable. */
  channelName?: string;
  /** Max transfer records kept. */
  historyLimit?: number;
}

// ─── Implementation ──────────────────────────────────────────────────────────

const HISTORY_LIMIT = 200;

function randomId(): string {
  const b = new Uint8Array(8);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

function isPlainVV(v: unknown): v is VersionVector {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (!isValidReplicaId(k)) return false;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return false;
  }
  return true;
}

/** Strict structural check on top of decodeBundle (untrusted input). */
function eventShapeError(e: FerryEvent): string | null {
  if (!isValidReplicaId(e.replica)) return `invalid replica id in event ${e.replica}`;
  if (!Number.isInteger(e.seq) || e.seq < 1) return 'seq must be a positive integer';
  if (!Number.isInteger(e.lam) || e.lam < 1) return 'lam must be a positive integer';
  if (!isPlainVV(e.vv)) return 'malformed version vector';
  if (vvGet(e.vv, e.replica) !== e.seq) return 'event vv must include its own seq';
  if (typeof e.type !== 'string' || e.type.length === 0 || e.type.length > 64) return 'bad event type';
  if (Number.isNaN(Date.parse(e.at))) return 'bad timestamp';
  return null;
}

export async function createFerry<S>(
  config: FerryConfig<S>,
  storage: FerryStorage,
  options: CreateFerryOptions = {},
): Promise<Ferry<S>> {
  const historyLimit = options.historyLimit ?? HISTORY_LIMIT;
  let log = new MemoryLog();
  let pending = new MemoryPendingStore();
  let forks: ForkRecord[] = [];
  let meta: Record<string, unknown> = {};
  let state: S = config.initialState;
  let conflicts: ReadonlyArray<Conflict> = [];
  let replicaId: ReplicaId;
  const listeners = new Set<() => void>();
  let queue: Promise<unknown> = Promise.resolve();
  let channel: BroadcastChannel | null = null;

  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };

  const upcast = (e: FerryEvent): FerryEvent =>
    config.upcast && e.v < config.schemaVersion ? (config.upcast(e) as FerryEvent) : e;

  function recompute(): void {
    const events = log.getEvents().map(upcast);
    state = foldEvents(events, config.reducer as (s: S, e: FerryEvent) => S, config.initialState);
    conflicts = deriveConflicts(events, state, config);
  }

  function notify(): void {
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch {
        /* a listener must not break the replica */
      }
    }
  }

  async function loadFromStorage(): Promise<void> {
    const snap = await storage.load();
    const fresh = new MemoryLog();
    for (const e of sortEvents(snap.events)) fresh.applyEvent(e);
    const freshPending = new MemoryPendingStore();
    for (const e of snap.pending) freshPending.add(e);
    log = fresh;
    pending = freshPending;
    forks = snap.forks;
    meta = snap.meta;
    recompute();
  }

  await loadFromStorage();

  const storedId = meta['replicaId'];
  if (typeof storedId === 'string' && isValidReplicaId(storedId)) {
    replicaId = storedId as ReplicaId;
  } else {
    replicaId = generateReplicaId();
    const createdAt = new Date().toISOString();
    await storage.write({ putMeta: { replicaId, createdAt, appId: config.appId } });
    meta = { ...meta, replicaId, createdAt, appId: config.appId };
  }

  if (options.channelName && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(options.channelName);
    channel.onmessage = () => {
      void serial(async () => {
        await loadFromStorage();
        notify();
      });
    };
  }

  function broadcast(): void {
    try {
      channel?.postMessage({ type: 'changed', from: replicaId });
    } catch {
      /* ignore */
    }
  }

  function peersMap(): Record<string, PeerInfo> {
    const p = meta['peers'];
    return p && typeof p === 'object' ? (p as Record<string, PeerInfo>) : {};
  }

  function withPeer(map: Record<string, PeerInfo>, id: ReplicaId, vv: VersionVector): Record<string, PeerInfo> {
    if (id === replicaId) return map;
    const prev = map[id];
    return {
      ...map,
      [id]: {
        replicaId: id,
        knownVV: prev ? vvMerge(prev.knownVV, vv) : vv,
        lastSeenAt: new Date().toISOString(),
        ...(prev?.label !== undefined ? { label: prev.label } : {}),
      },
    };
  }

  function unsentTo(peer: ReplicaId): number {
    const info = peersMap()[peer];
    const vv = info?.knownVV ?? {};
    return log.getEvents().filter((e) => vvGet(vv, e.replica) < e.seq).length;
  }

  async function writeWithRetry(build: () => StorageWrite, after: () => void): Promise<void> {
    try {
      await storage.write(build());
      after();
    } catch (err) {
      // Restore the in-memory view from durable truth, then report.
      await loadFromStorage();
      throw err;
    }
  }

  const ferry: Ferry<S> = {
    get replicaId() {
      return replicaId;
    },
    appId: config.appId,
    getState: () => state,
    getEvents: () => log.getEvents(),
    getVV: () => log.getVV(),
    getConflicts: () => conflicts,
    getForks: () => forks,
    getPending: () => pending.getAll(),

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    commit<P>(type: string, payload: P) {
      return serial(async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          const vv = log.getVV();
          const event = makeEvent<P>({
            replica: replicaId,
            seq: vvGet(vv, replicaId) + 1,
            currentVV: vv,
            maxLamSeen: log.getMaxLam(),
            type,
            payload,
            v: config.schemaVersion,
          });
          const problem = config.validate(event as FerryEvent);
          if (problem) throw new Error(`Invalid ${type}: ${problem}`);
          try {
            await storage.write({ addEvents: [event as FerryEvent], putMeta: { lastSavedAt: event.at } });
          } catch (err) {
            if (err instanceof StorageCollisionError && attempt === 0) {
              await loadFromStorage(); // another tab used this seq; rebuild and retry
              continue;
            }
            throw err;
          }
          log.applyEvent(event as FerryEvent);
          meta = { ...meta, lastSavedAt: event.at };
          recompute();
          notify();
          broadcast();
          return event;
        }
        throw new Error('Could not allocate a sequence number');
      });
    },

    resolve(conflictId, outcome, note) {
      const open = conflicts.find((c) => c.id === conflictId);
      if (!open) return Promise.reject(new Error('This conflict is not open on this device'));
      if (!note.trim()) return Promise.reject(new Error('A short note is required to resolve a conflict'));
      const payload: ResolutionPayload & { kind: string; entity: string; eventKeys: ReadonlyArray<EventKey> } = {
        conflictId,
        outcome,
        note: note.trim(),
        kind: open.kind,
        entity: open.entity,
        eventKeys: open.eventKeys,
      };
      return ferry.commit(RESOLVE_EVENT_TYPE, payload) as Promise<FerryEvent<ResolutionPayload>>;
    },

    hello() {
      const msg: HelloMessage = {
        protocol: 1,
        appId: config.appId,
        schemaVersion: config.schemaVersion,
        replicaId,
        vv: log.getVV(),
      };
      return encodeHello(msg);
    },

    inspect(bytes) {
      let obj: unknown;
      try {
        obj = deserialiseBytes<unknown>(bytes);
      } catch {
        return { kind: 'unknown', reason: 'Not Pocket Ferry data (could not parse)' };
      }
      if (obj && typeof obj === 'object' && 'events' in obj) {
        try {
          return { kind: 'bundle', bundle: decodeBundle(bytes) };
        } catch (err) {
          return { kind: 'unknown', reason: (err as Error).message };
        }
      }
      try {
        return { kind: 'hello', hello: decodeHello(bytes) };
      } catch (err) {
        return { kind: 'unknown', reason: (err as Error).message };
      }
    },

    exportFor(peer) {
      let vv: VersionVector = {};
      if (peer instanceof Uint8Array) {
        const hello = decodeHello(peer);
        if (hello.appId !== config.appId) throw new Error(`That device runs "${hello.appId}", not "${config.appId}"`);
        vv = hello.vv;
      } else if (peer && 'protocol' in peer && 'vv' in peer) {
        vv = (peer as HelloMessage).vv;
      } else if (peer) {
        vv = peer as VersionVector;
      }
      const events = sortEvents(log.eventsFor(vv));
      const bundle: Bundle = {
        protocol: 1,
        appId: config.appId,
        schemaVersion: config.schemaVersion,
        fromReplica: replicaId,
        fromVV: log.getVV(),
        events,
      };
      return { bytes: encodeBundle(bundle), events };
    },

    import(bytes) {
      return serial(async () => {
        const refuse = (reason: string, from = '' as ReplicaId, count = 0): FullImportReport => ({
          applied: 0,
          duplicate: 0,
          pending: 0,
          rejected: count,
          newConflicts: [],
          forks: 0,
          fromReplica: from,
          eventCount: count,
          refusedReason: reason,
        });

        let bundle: Bundle;
        try {
          bundle = decodeBundle(bytes);
        } catch (err) {
          return refuse(`Not a valid bundle: ${(err as Error).message}`);
        }
        const count = bundle.events.length;
        if (bundle.appId !== config.appId) {
          return refuse(`This data belongs to "${bundle.appId}", not "${config.appId}".`, bundle.fromReplica, count);
        }
        if (bundle.schemaVersion > config.schemaVersion) {
          return refuse('The sending device uses a newer data version. Update this device first.', bundle.fromReplica, count);
        }
        if (!isValidReplicaId(bundle.fromReplica) || !isPlainVV(bundle.fromVV)) {
          return refuse('Bundle header is malformed.', bundle.fromReplica, count);
        }
        if (count > MAX_BUNDLE_EVENTS) return refuse(`Bundle has too many events (${count}).`, bundle.fromReplica, count);
        for (const e of bundle.events) {
          const err = eventShapeError(e) ?? config.validate(e);
          if (err) return refuse(`Bundle rejected — ${err}. Nothing was stored.`, bundle.fromReplica, count);
        }

        // Work on copies, persist once, then swap in (atomic import).
        const nextLog = new MemoryLog();
        for (const e of sortEvents(log.getEvents())) nextLog.applyEvent(e);
        const nextPending = new MemoryPendingStore();
        for (const e of pending.getAll()) nextPending.add(e);
        const beforeKeys = new Set(log.getEvents().map(eventKey));
        const beforePending = new Set(pending.getAll().map(eventKey));
        const beforeConflictIds = new Set(conflicts.map((c) => c.id));
        const newForks: ForkRecord[] = [];
        let duplicate = 0;

        for (const e of sortEvents(bundle.events)) {
          const before = nextLog.getForks().length;
          const r = nextLog.applyEvent(e);
          if (r === 'duplicate') duplicate++;
          else if (r === 'pending') {
            if (!beforePending.has(eventKey(e))) nextPending.add(e);
            else duplicate++;
          } else if (r === 'fork') newForks.push(...nextLog.getForks().slice(before));
        }
        nextPending.drain(nextLog);

        const added = nextLog.getEvents().filter((e) => !beforeKeys.has(eventKey(e)));
        const afterPending = new Set(nextPending.getAll().map(eventKey));
        const pendingAdded = nextPending.getAll().filter((e) => !beforePending.has(eventKey(e)));
        const pendingRemoved = [...beforePending].filter((k) => !afterPending.has(k)) as EventKey[];
        const peers = withPeer(peersMap(), bundle.fromReplica, bundle.fromVV);
        const lastSavedAt = new Date().toISOString();

        await writeWithRetry(
          () => ({
            addEvents: added,
            putPending: pendingAdded,
            deletePending: pendingRemoved,
            addForks: newForks,
            putMeta: { peers, lastSavedAt },
          }),
          () => {
            log = nextLog;
            pending = nextPending;
            forks = [...forks, ...newForks];
            meta = { ...meta, peers, lastSavedAt };
            recompute();
          },
        );

        const newConflicts = conflicts.filter((c) => !beforeConflictIds.has(c.id));
        notify();
        broadcast();
        return {
          applied: added.length,
          duplicate,
          pending: nextPending.size(),
          rejected: 0,
          newConflicts,
          forks: newForks.length,
          fromReplica: bundle.fromReplica,
          eventCount: count,
        };
      });
    },

    notePeerHello(hello) {
      return serial(async () => {
        if (hello.appId !== config.appId) throw new Error(`That device runs "${hello.appId}", not "${config.appId}"`);
        if (!isValidReplicaId(hello.replicaId) || !isPlainVV(hello.vv)) throw new Error('Malformed hello');
        const peers = withPeer(peersMap(), hello.replicaId, hello.vv);
        await storage.write({ putMeta: { peers } });
        meta = { ...meta, peers };
        notify();
      });
    },

    peers: () => Object.values(peersMap()).sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)),
    unsentTo,

    status() {
      const peers = Object.values(peersMap()).map((p) => ({ ...p, unsent: unsentTo(p.replicaId) }));
      return {
        replicaId,
        vv: log.getVV(),
        eventCount: log.getEvents().length,
        localEventCount: vvGet(log.getVV(), replicaId),
        pendingCount: pending.size(),
        forkCount: forks.length,
        openConflicts: conflicts.length,
        peers,
        storageKind: storage.kind,
        lastSavedAt: typeof meta['lastSavedAt'] === 'string' ? (meta['lastSavedAt'] as string) : null,
      };
    },

    history() {
      const h = meta['history'];
      return Array.isArray(h) ? (h as TransferRecord[]) : [];
    },

    recordTransfer(rec) {
      return serial(async () => {
        const full: TransferRecord = { ...rec, id: rec.id ?? randomId() } as TransferRecord;
        const prev = Array.isArray(meta['history']) ? (meta['history'] as TransferRecord[]) : [];
        const history = [full, ...prev.filter((r) => r.id !== full.id)].slice(0, historyLimit);
        await storage.write({ putMeta: { history } });
        meta = { ...meta, history };
        notify();
        broadcast();
        return full;
      });
    },

    getMeta<T>(key: string) {
      return meta[key] as T | undefined;
    },

    setMeta(key, value) {
      return serial(async () => {
        await storage.write({ putMeta: { [key]: value } });
        meta = { ...meta, [key]: value };
        notify();
      });
    },

    reload() {
      return serial(async () => {
        await loadFromStorage();
        notify();
      });
    },

    close() {
      channel?.close();
      storage.close();
      listeners.clear();
    },
  };

  return ferry;
}

// ─── Conflict derivation ─────────────────────────────────────────────────────

/**
 * Runs the app's conflict rules, removes conflicts closed by a resolution
 * whose causal past covers every conflicting event, and adds a conflict when
 * two concurrent resolutions of the same conflict chose different outcomes.
 */
export function deriveConflicts<S>(
  events: ReadonlyArray<FerryEvent>,
  state: S,
  config: Pick<FerryConfig<S>, 'conflictRules'>,
): ReadonlyArray<Conflict> {
  const raw: Conflict[] = [];
  for (const rule of config.conflictRules) {
    raw.push(...rule.detect(events as ReadonlyArray<FerryEvent<never>>, state));
  }
  const resolutions = events.filter((e) => e.type === RESOLVE_EVENT_TYPE) as FerryEvent<ResolutionPayload>[];
  const set = new MemoryConflictSet(raw);
  const open: Conflict[] = [];
  const seen = new Set<string>();

  for (const c of raw) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const covering = resolutions.filter((r) => r.payload?.conflictId === c.id && set.isResolved(c, r));
    if (covering.length === 0) {
      open.push(c);
      continue;
    }
    // Competing resolutions: concurrent, different outcomes, none superseded.
    const heads = causalHeads(covering);
    const outcomes = new Set(heads.map((r) => r.payload.outcome));
    if (heads.length > 1 && outcomes.size > 1) {
      open.push({
        id: `competing-resolutions:${c.id}`,
        kind: 'competing-resolutions',
        entity: c.entity,
        eventKeys: heads.map(eventKey),
      });
    }
  }
  return open;
}

/** Events in `events` that are not in the causal past of any other event in `events`. */
export function causalHeads<E extends FerryEvent>(events: ReadonlyArray<E>): E[] {
  return events.filter((a) => !events.some((b) => b !== a && happenedBefore(a, b)));
}

export { concurrent };
