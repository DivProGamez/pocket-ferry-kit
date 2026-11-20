# Spec 01 — Kill Test: Design

*Created by Kiro IDE, 2026-11-20. Implements architecture decisions from `planning/ARCHITECTURE.md`.*

## Scope

This spec covers only the kill-test harness: the two automated test suites (A and C) and their supporting library code. It does not build the final applications.

## Package layout

```
packages/
  ferry-core/
    src/
      types.ts           # Event, ReplicaId, VersionVector, Conflict, Resolution
      ids.ts             # Replica ID generation (crypto.getRandomValues)
      version-vector.ts  # VV comparison, merge, increment, covers
      events.ts          # Deterministic event ID, causal ordering predicates
      log.ts             # AppendOnlyLog interface and in-memory implementation
      fold.ts            # Pure sort + reduce over an event set
      pending.ts         # PendingStore interface — events awaiting causal deps
      bundle.ts          # Hello and Bundle serialisation (JSON+Uint8Array)
      conflicts.ts       # Conflict derivation from causal history (interface)
      serialise.ts       # Deterministic JSON serialisation utilities
      __fixtures__/
        generate.ts      # Seeded PRNG fixture generator (committed output)
        fixtures.ts      # Exports S, M, L, XL, R-M, R-L as Uint8Array
      __tests__/
        version-vector.test.ts
        events.test.ts
        log.test.ts
        fold.test.ts
        convergence.property.test.ts   # C1–C8
  ferry-transport-qr/
    src/
      encoding.ts        # Base45 and Base64 round-trip
      frame.ts           # Frame header struct (protocol byte, kind, session id)
      session.ts         # Session ID = truncated SHA-256 of payload
      fountain.ts        # Codec interface wrapping luby-transform
      sender.ts          # createSender(bytes, profile) → AsyncGenerator<FrameText>
      receiver.ts        # createReceiver() — accepts frame text, reports progress
      qr-encode.ts       # Thin wrapper around `qr` library
      qr-decode.ts       # zxing-wasm ponyfill + pure-JS fallback
      integrity.ts       # Full SHA-256 verification after reconstruction
      __tests__/
        encoding.test.ts
        frame.test.ts
        pipeline.property.test.ts     # A1–A5
```

## Core data model

Specified in `planning/ARCHITECTURE.md`. Key decisions preserved here:

### Event identity

```typescript
// Unique key: (replica, seq). No two events from the same replica share a seq.
interface Event<P = unknown> {
  replica: ReplicaId;   // 128-bit random, hex string
  seq:     number;      // 1-based, contiguous per replica, never 0
  vv:      VersionVector; // Everything the author had applied when writing
  lam:     number;      // Lamport clock: 1 + max(lam seen)
  type:    string;
  payload: P;
  v:       number;      // App schema version
  at:      string;      // ISO-8601 wall clock — display only, never ordering
}
```

### Version vectors

```typescript
// Map from replicaId → highest contiguous seq held locally.
// Contiguous prefix only: gaps are NOT counted.
type VersionVector = Record<ReplicaId, number>;
```

### Causal predicates

```
happened-before(a, b):  b.vv[a.replica] >= a.seq
concurrent(a, b):       !happened-before(a,b) && !happened-before(b,a)
```

### Deterministic fold order

Events are sorted by `(lam ASC, replica ASC, seq ASC)` before the reducer runs. This is a linear extension of causal order and is applied on every replica identically.

### Bundle wire format

```typescript
interface HelloMessage {
  protocol: 1;
  appId:    string;
  schemaVersion: number;
  replicaId: ReplicaId;
  vv:        VersionVector;
}

interface Bundle {
  protocol: 1;
  appId:    string;
  schemaVersion: number;
  fromReplica: ReplicaId;
  fromVV:      VersionVector;
  events:      Event[];
}
```

Serialised as deterministic JSON encoded to UTF-8 bytes. No binary framing in this milestone — this is deferred to the full protocol implementation in Spec 2.

### Contiguous-prefix gating

An event from `(replica R, seq S)` is applied only when:
1. `S === localVV[R] + 1` (or `localVV[R]` is undefined and `S === 1`).
2. All entries in `event.vv` are covered by the local VV.

Otherwise it is stored in the pending store and a re-check is triggered whenever a new event is applied.

## QR transport

### Frame structure

```
[ 1 byte: protocol=0x01 ][ 1 byte: kind (DATA=0x01, STATIC=0x02) ]
[ 8 bytes: session id = SHA-256(payload)[0..7] ]
[ N bytes: Base45 or Base64 encoded fountain block ]
```

Frame text is the entire structure encoded as a printable string.

### Session identity

The session id is derived from the full payload SHA-256, so the same payload always produces the same session id. A changed payload is a new session. The receiver detects session changes.

### Integrity

After fountain reconstruction, compute SHA-256 of the result and compare it to the session id prefix. Mismatch → discard; never import.

### Fountain codec

Wraps `luby-transform`. The interface is:

```typescript
interface FountainEncoder {
  nextBlock(): Uint8Array;
}
interface FountainDecoder {
  addBlock(b: Uint8Array): 'incomplete' | 'done' | 'error';
  result(): Uint8Array | null;
}
```

### Profiles

- **Fast:** higher QR density, higher frame rate target (values TBD from kill-test measurements).
- **Careful:** lower density, lower frame rate target — better for difficult lighting or slow cameras.

Profile values are placeholders until Kill Test B measurement data exists.

## Decisions preserved from planning

| ID | Decision |
|----|----------|
| D1 | Custom minimal event log, no CRDT library. |
| D2 | Per-event version vectors (not Lamport alone). |
| D3 | Full replay on import. |
| D4 | Conflicts derived; resolutions recorded as events. |
| D5 | `luby-transform` behind a small codec interface. |
| D6 | Text-safe frames (Base45 in alphanumeric mode if kill-test A5 confirms; otherwise Base64). |
| D7 | One default decoder path (`zxing-wasm` via `barcode-detector` ponyfill). |
| D8 | npm workspaces. |

## What this design does NOT include

- IndexedDB persistence (Spec 2).
- Conflict derivation implementation (interface only in Spec 1).
- Compression bounded-inflate (interface stubbed; Spec 3).
- Camera lifecycle and permission handling (Spec 3).
- UI of any kind (Spec 4+).
- Application domains (Spec 5, 6).
