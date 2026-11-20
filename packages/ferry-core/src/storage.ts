/**
 * Durable storage for a replica (Opus implementation, Spec 2).
 *
 * One database per app + replica namespace, with stores:
 *   events  — applied immutable events, keyed "<replica>:<seq>"
 *   pending — received events whose dependencies are not yet met
 *   forks   — quarantined same-key/different-content events
 *   meta    — replicaId, peers, transfer history, etc.
 *
 * Every write is a single transaction across all stores, so a bundle import
 * is atomic: either all of its effects persist or none do.
 */

import type { EventKey, FerryEvent, ReplicaId } from './types.js';
import type { ForkRecord } from './log.js';
import { eventKey } from './events.js';

export interface StorageSnapshot {
  events: FerryEvent[];
  pending: FerryEvent[];
  forks: ForkRecord[];
  meta: Record<string, unknown>;
}

export interface StorageWrite {
  /** New events. Must not already exist (a collision means another tab wrote first). */
  addEvents?: ReadonlyArray<FerryEvent>;
  putPending?: ReadonlyArray<FerryEvent>;
  deletePending?: ReadonlyArray<EventKey>;
  addForks?: ReadonlyArray<ForkRecord>;
  putMeta?: Readonly<Record<string, unknown>>;
}

export interface FerryStorage {
  readonly kind: 'memory' | 'indexeddb';
  load(): Promise<StorageSnapshot>;
  write(w: StorageWrite): Promise<void>;
  /** Wipes every store (used by "Reset this device"). */
  clear(): Promise<void>;
  close(): void;
}

export class StorageCollisionError extends Error {
  constructor(message = 'An event with this id already exists (another tab may have written first)') {
    super(message);
    this.name = 'StorageCollisionError';
  }
}

// ─── Memory storage ──────────────────────────────────────────────────────────

/** Backing data for MemoryStorage. Share one between instances to simulate reopen. */
export interface MemoryBacking {
  events: Map<string, FerryEvent>;
  pending: Map<string, FerryEvent>;
  forks: ForkRecord[];
  meta: Map<string, unknown>;
}

export function createMemoryBacking(): MemoryBacking {
  return { events: new Map(), pending: new Map(), forks: [], meta: new Map() };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export class MemoryStorage implements FerryStorage {
  readonly kind = 'memory' as const;
  private closed = false;
  /** When set, the next write throws (fault injection for atomicity tests). */
  failNextWrite = false;

  constructor(private readonly backing: MemoryBacking = createMemoryBacking()) {}

  async load(): Promise<StorageSnapshot> {
    this.assertOpen();
    return clone({
      events: [...this.backing.events.values()],
      pending: [...this.backing.pending.values()],
      forks: this.backing.forks,
      meta: Object.fromEntries(this.backing.meta),
    });
  }

  async write(w: StorageWrite): Promise<void> {
    this.assertOpen();
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw new Error('Injected storage failure');
    }
    for (const e of w.addEvents ?? []) {
      if (this.backing.events.has(eventKey(e))) throw new StorageCollisionError();
    }
    // All checks passed — apply everything (atomic from the caller's view).
    for (const e of w.addEvents ?? []) this.backing.events.set(eventKey(e), clone(e));
    for (const e of w.putPending ?? []) this.backing.pending.set(eventKey(e), clone(e));
    for (const k of w.deletePending ?? []) this.backing.pending.delete(k);
    for (const f of w.addForks ?? []) this.backing.forks.push(clone(f));
    for (const [k, v] of Object.entries(w.putMeta ?? {})) this.backing.meta.set(k, clone(v));
  }

  async clear(): Promise<void> {
    this.backing.events.clear();
    this.backing.pending.clear();
    this.backing.forks.length = 0;
    this.backing.meta.clear();
  }

  close(): void {
    this.closed = true;
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('Storage is closed');
  }
}

// ─── IndexedDB storage ───────────────────────────────────────────────────────

const DB_VERSION = 1;
const STORES = ['events', 'pending', 'forks', 'meta'] as const;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Database name for an app + namespace (e.g. a demo pane uses its own namespace). */
export function databaseName(appId: string, namespace = 'default'): string {
  return `pocket-ferry:${appId}:${namespace}`;
}

export class IndexedDBStorage implements FerryStorage {
  readonly kind = 'indexeddb' as const;
  private db: IDBDatabase | null = null;

  private constructor(private readonly factory: IDBFactory, readonly name: string) {}

  static async open(name: string, factory: IDBFactory = globalThis.indexedDB): Promise<IndexedDBStorage> {
    if (!factory) throw new Error('IndexedDB is not available in this browser');
    const s = new IndexedDBStorage(factory, name);
    s.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = factory.open(name, DB_VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        for (const store of STORES) {
          if (!db.objectStoreNames.contains(store)) {
            db.createObjectStore(store, store === 'forks' ? { autoIncrement: true } : undefined);
          }
        }
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('IndexedDB open blocked by another tab'));
    });
    return s;
  }

  private get handle(): IDBDatabase {
    if (!this.db) throw new Error('Storage is closed');
    return this.db;
  }

  async load(): Promise<StorageSnapshot> {
    const tx = this.handle.transaction([...STORES], 'readonly');
    const [events, pending, forks, metaKeys, metaVals] = await Promise.all([
      req(tx.objectStore('events').getAll()),
      req(tx.objectStore('pending').getAll()),
      req(tx.objectStore('forks').getAll()),
      req(tx.objectStore('meta').getAllKeys()),
      req(tx.objectStore('meta').getAll()),
    ]);
    const meta: Record<string, unknown> = {};
    metaKeys.forEach((k, i) => {
      meta[String(k)] = metaVals[i];
    });
    return {
      events: events as FerryEvent[],
      pending: pending as FerryEvent[],
      forks: forks as ForkRecord[],
      meta,
    };
  }

  write(w: StorageWrite): Promise<void> {
    return new Promise((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = this.handle.transaction([...STORES], 'readwrite');
      } catch (err) {
        reject(err);
        return;
      }
      let collision = false;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(collision ? new StorageCollisionError() : tx.error ?? new Error('Transaction aborted'));
      tx.onerror = () => {
        /* handled by onabort */
      };
      const events = tx.objectStore('events');
      for (const e of w.addEvents ?? []) {
        const r = events.add(e, eventKey(e));
        r.onerror = () => {
          if (r.error?.name === 'ConstraintError') collision = true;
        };
      }
      const pending = tx.objectStore('pending');
      for (const e of w.putPending ?? []) pending.put(e, eventKey(e));
      for (const k of w.deletePending ?? []) pending.delete(k);
      const forks = tx.objectStore('forks');
      for (const f of w.addForks ?? []) forks.add(f);
      const meta = tx.objectStore('meta');
      for (const [k, v] of Object.entries(w.putMeta ?? {})) meta.put(v, k);
    });
  }

  async clear(): Promise<void> {
    const tx = this.handle.transaction([...STORES], 'readwrite');
    await Promise.all(STORES.map((s) => req(tx.objectStore(s).clear())));
  }

  close(): void {
    this.db?.close();
    this.db = null;
  }

  /** Deletes the whole database. */
  static async destroy(name: string, factory: IDBFactory = globalThis.indexedDB): Promise<void> {
    await req(factory.deleteDatabase(name) as unknown as IDBRequest<undefined>);
  }
}

export type { ReplicaId };
