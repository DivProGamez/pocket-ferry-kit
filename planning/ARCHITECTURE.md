# Architecture

*Planning document, 2026-11-13. Interfaces are proposals for Kiro to refine in its own specs. Tunable numbers are starting points, not measurements.*

## Layers

```
apps/tool-library   apps/field-notes     domain: events, reducer, conflict rules, UI flows
        │                   │
packages/ferry-ui            sync wizard, scanner, conflict screen, status, tokens
packages/ferry-core          log, causality, fold, conflicts, bundles, IndexedDB
packages/ferry-transport-qr  bytes ⇄ animated QR frames
```

`ferry-core` and `ferry-transport-qr` never import each other. Their only contract is `Uint8Array`. `ferry-ui` wires them together and also provides the file fallback.

## Core model

Each device is a **replica** with a random 128-bit `replicaId`, created once and persisted. State is never stored as truth; it is rebuilt from an **append-only log of immutable events**.

| Event field | Meaning |
|---|---|
| `replica`, `seq` | Unique identity. `seq` is 1, 2, 3… per replica with no gaps. |
| `vv` | Version vector of everything the author had applied when it wrote the event. |
| `lam` | 1 + highest `lam` the author had seen. Used only for ordering. |
| `type`, `payload`, `v` | App event type, data, app schema version. |
| `at` | Wall-clock time. Display hint only; never used for ordering or causality. |

**Causality.** `a` happened before `b` iff `b.vv[a.replica] ≥ a.seq` (or same replica and lower `seq`). Two events are **concurrent** iff neither happened before the other. This is why each event carries a vector: Lamport or hybrid logical clocks alone give a total order and cannot distinguish "concurrent" from "later".

**Four separate guarantees**

1. *Log convergence* — replicas that have exchanged everything hold the same event set (set union; idempotent, commutative).
2. *State convergence* — `state = fold(reducer, events sorted by (lam, replica, seq))`. The sort is a linear extension of causal order and independent of arrival order. The MVP replays the full log after each import: simple, and correct by construction.
3. *Business conflicts* — app rules inspect causal history and emit `Conflict { kind, entity, eventIds }`. The reducer must **not** pick a winner; the entity is materialised as conflicted with all candidates.
4. *Explicit resolution* — a reserved `ferry/resolve` event names the conflict and the chosen outcome. A conflict is resolved **only if** a resolution event has every conflicting event in its causal past. A later concurrent event enlarges the conflict, so it reopens. Two different concurrent resolutions are themselves a conflict.

The deterministic order in (2) exists so every device shows the same thing. It is never treated as a business decision.

## Missing changes, gaps, interruptions

- A replica's advertised vector counts only the **contiguous prefix** per author.
- An event is applied only if it is the author's next `seq` **and** its `vv` is covered locally. Otherwise it goes to a persisted **pending** store and is not reflected in state or in the advertised vector, so the next exchange re-requests the gap automatically. Pending drains whenever dependencies arrive.
- Same id, same content → duplicate, ignored. Same id, different content → **fork** (cloned storage or forgery): the bundle is quarantined and a visible error is raised.
- Structural validation failure rejects the whole bundle; nothing is stored. Semantic oddities (a loan for an unknown tool) are **never** rejected at import, because that would break convergence; the reducer handles them deterministically and flags an anomaly.
- A bundle is atomic at transport level: it is imported only after full reconstruction and hash verification, in one IndexedDB transaction. An interrupted scan leaves no partial state.

## Sync protocol (transport-neutral)

1. **Hello** — B shows a small message: protocol version, `appId`, schema version, `replicaId`, version vector.
2. **Bundle** — A scans it, exports exactly the events B lacks plus A's own vector, and shows that.
3. **Return** — B imports, now knows A's vector, exports what A lacks. A imports.

Without a hello ("blind" mode, file export) the sender uses the peer's last known vector or sends everything; duplicates are harmless.

**Versioning.** Mismatched `appId` or protocol major version → refuse with an explanation. Bundle schema newer than local → refuse whole bundle ("update this device first"). Older → accepted; events are stored as written and upcast at fold time. Stale peers always catch up because the MVP never compacts the log.

## QR transport

- **Pipeline:** bytes → compress → Luby-transform blocks (`luby-transform`) → frame header → text-safe encoding → QR (`qr`) → canvas. Receive: camera or simulated stream → decoder → the reverse.
- **Frame header:** protocol byte, frame kind, 8-byte **session id** = truncated SHA-256 of the payload. The same payload always yields the same session, so a restarted sender resumes; a changed payload is a new session and the UI says so.
- **Text-safe encoding:** Base45 in QR alphanumeric mode if Kill Test A confirms it; otherwise Base64. Never raw bytes.
- **Integrity:** per-block checksum from the library, then full SHA-256 after reconstruction compared with the session id. Mismatch → discard, report, never import.
- **Retries:** the fountain is rateless; the sender loops with no ack channel. Payloads that fit one frame are a static QR. If no new block arrives for several seconds, show troubleshooting.
- **Profiles:** *Fast* and *Careful* (lower density, lower frame rate). Values are set from kill-test measurements.
- **Limits (provisional):** warn above 64 KB, refuse above 256 KB over QR and offer file export. Bound decompressed size; verify the library's built-in inflate can be bounded, else compress ourselves with a capped inflater.
- **Decoder:** self-hosted `zxing-wasm` via the `barcode-detector` ponyfill as the single default path; native `BarcodeDetector` as an optional fast path; `qr` pure-JS decode if WASM fails to load.
- **Fallback if fountain decoding proves unreliable:** numbered chunks on a loop.

## Storage

IndexedDB (`idb`), one database per app **and** replica: stores `events`, `pending`, `meta`. `seq` is allocated inside the same read-write transaction that writes the event, so two tabs cannot collide; `BroadcastChannel` refreshes other tabs. Call `navigator.storage.persist()` and offer file backup.

## Public kit API (proposal)

| Call | Purpose |
|---|---|
| `createFerry({ appId, schemaVersion, reducer, validate, conflictRules, upcast })` | Open a replica |
| `commit(type, payload)` | Create a local event |
| `getState()` / `subscribe(fn)` | Read state; observe updates |
| `hello()` → bytes | Advertise what this replica has |
| `exportFor(helloBytes?)` → bytes | Missing changes for a peer |
| `import(bytes)` → report | Validate and apply; returns applied, duplicate, pending, rejected, new conflicts |
| `getConflicts()` / `resolve(conflictId, outcome, note)` | Inspect and resolve |
| `status()` | Replica id, vector, pending count, unsent count per known peer |

Transport: `createSender(bytes, profile)` yields frames; `createReceiver()` accepts decoded text and reports real progress and completion.

## Security and privacy

- Anyone who can see the screen can read the data. **No confidentiality is claimed.**
- No signatures: a crafted bundle can impersonate a replica. Trust model: you scan people you are standing next to. Stated in the UI and README.
- Scanned content is untrusted: size caps, strict schema validation, text-only rendering, CSP.
- Field Notes location is optional, off by default, rounded to roughly 1 km.

## Decisions

D1 custom minimal event log, no CRDT library. D2 per-event version vectors. D3 full replay on import. D4 conflicts derived, resolutions recorded. D5 `luby-transform` behind a small codec interface. D6 text-safe frames. D7 one default decoder path. D8 npm workspaces. D9 static hosting on GitHub Pages (HTTPS). D10 no compaction, encryption or signatures in the MVP.
