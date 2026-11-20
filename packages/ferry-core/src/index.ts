/**
 * ferry-core public API barrel.
 *
 * Everything that apps and ferry-ui may import from this package.
 * Do not import from src/ internals.
 */

// Types
export type {
  ReplicaId,
  VersionVector,
  MutableVersionVector,
  FerryEvent,
  EventKey,
  HelloMessage,
  Bundle,
  Conflict,
  ResolutionPayload,
  ImportReport,
  FerryConfig,
  ConflictRule,
} from './types.js';

// Replica IDs
export { generateReplicaId, bytesToHex, hexToBytes, isValidReplicaId } from './ids.js';

// Version vectors
export {
  get as vvGet,
  set as vvSet,
  increment as vvIncrement,
  merge as vvMerge,
  replicas as vvReplicas,
  compare as vvCompare,
  coveredBy as vvCoveredBy,
  happenedBefore,
  concurrent,
  dependenciesCovered,
  isApplicable,
  empty as vvEmpty,
} from './version-vector.js';

// Events
export { eventKey, parseEventKey, makeEvent, canonicalOrder, sortEvents } from './events.js';
export type { MakeEventInput } from './events.js';

// Serialisation
export { serialise, serialiseToBytes, deserialise, deserialiseBytes } from './serialise.js';

// Log
export { MemoryLog } from './log.js';
export type { AppendOnlyLog, ForkRecord } from './log.js';

// Fold
export { foldEvents, statesEqual } from './fold.js';

// Pending
export { MemoryPendingStore } from './pending.js';
export type { PendingStore } from './pending.js';

// Bundles
export { encodeHello, decodeHello, encodeBundle, decodeBundle } from './bundle.js';

// Conflicts
export { MemoryConflictSet } from './conflicts.js';
export type { ConflictSet } from './conflicts.js';

// ─── Opus additions (Spec 2): replica API + durable storage ─────────────────
export { createFerry, deriveConflicts, causalHeads, RESOLVE_EVENT_TYPE, MAX_BUNDLE_EVENTS } from './ferry.js';
export type {
  Ferry,
  FerryStatus,
  FullImportReport,
  PeerInfo,
  TransferRecord,
  TransferDirection,
  TransferStatus,
  Inspected,
  CreateFerryOptions,
} from './ferry.js';
export {
  MemoryStorage,
  IndexedDBStorage,
  StorageCollisionError,
  createMemoryBacking,
  databaseName,
} from './storage.js';
export type { FerryStorage, StorageSnapshot, StorageWrite, MemoryBacking } from './storage.js';
