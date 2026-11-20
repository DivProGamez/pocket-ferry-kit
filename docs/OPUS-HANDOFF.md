# Opus Handoff

*Prepared by Kiro IDE, 2026-11-20. For Claude Opus 5.5.*

## What is ready

You are receiving a working monorepo with:

1. **All planning documents intact** in `planning/` — do not modify them.
2. **Kiro spec and steering files** in `.kiro/` — do not remove them.
3. **`packages/ferry-core`** — full implementation of the event log, version vectors, causality, fold, pending store, bundle serialisation, and conflict interfaces. All 112 tests pass.
4. **`packages/ferry-transport-qr`** — Base45/Base64 encoding, frame header, session identity, SHA-256 integrity, chunked fountain adapter, sender/receiver pipeline. Transport tests pass at the text level.
5. **`packages/ferry-ui`** — placeholder stub only.
6. **`apps/tool-library`** and **`apps/field-notes`** — minimal buildable shells.

## Tests that pass right now

Run: `node_modules\.bin\vitest.cmd run --reporter=verbose`

```
8 test files, 112 tests passed, 0 failed
Duration: 8.30s (Node.js v24.11.0, Vitest 2.1.9)
```

Do not introduce regressions. Run this command before and after each spec.

## Remaining Kill Test requirements

### A — Transport correctness

| Requirement | Status |
|-------------|--------|
| A1 Exactness (text-level) | PASS |
| A1 Exactness (pixel-level: real QR encode → rasterise → real QR decode) | **NOT IMPLEMENTED** |
| A2 Loss, duplication, reordering | PASS (text-level) |
| A3 No false recovery | PASS |
| A4 Hostile input | PASS |
| A5 Encoding round-trip | PASS |
| Full pixel pipeline integration | **Spec 3 priority 1** |

### B — Hardware camera transfer

All rows are **BLOCKED**. This requires Spec 3 (real camera) and real hardware. It is the highest-risk item in the entire project.

### C — Distributed convergence

All 8 properties **PASS** (C1–C8). Spec 2 will add IndexedDB persistence and strengthen C7.

### D — Offline shell

BLOCKED. Requires Spec 7 (PWA) and Playwright setup.

## Stubs that need real implementations

### 1. `qr-encode.ts` — `encodeToMatrix`

The function currently returns a fake 1-row matrix. You need to wire up the real `qr` library:

```typescript
import { encode } from 'qr';
const matrix = encode(text, { ecc: ecLevel });
```

Verify the exact export shape after `npm install` resolves it.

### 2. `qr-decode.ts` — `StubDecoder.decodeImage`

The stub always returns an error. You need:
1. Load `zxing-wasm` from a **self-hosted path** (never CDN). Wire up to the `barcode-detector` ponyfill.
2. Implement `ZXingDecoder.decodeImage(imageData: ImageData)`.
3. Implement native `BarcodeDetector` as an optional fast path (check `'BarcodeDetector' in globalThis`).

**Critical:** The WASM binary must be served from the app's own origin and precached by the service worker. This is the offline-delivery blocker.

### 3. `fountain.ts` — `createFountainEncoder/Decoder`

The current implementation is a simple numbered-chunk splitter (the stated fallback from ARCHITECTURE.md). It satisfies A1–A5 at the text level but is not the real fountain code.

For the real implementation:
1. Verify `luby-transform` v0.3.0 API in the installed package.
2. Wire up `luby-transform` encoder and decoder behind the `FountainEncoder`/`FountainDecoder` interfaces.
3. Decide whether to let `luby-transform` handle compression or compress separately before encoding.
4. Test with fixtures R-M and R-L (incompressible) to confirm compression doesn't hurt.

The chunked fallback can remain as a named export (`ChunkedEncoder`/`ChunkedDecoder`) for the simulated demo if fountain proves unreliable on certain devices.

### 4. Transport profile values

`PROFILE_FAST` and `PROFILE_CAREFUL` have placeholder `blockSize` and `frameIntervalMs` values. Replace with measured values from Kill Test B once real hardware data exists.

## Spec 2 priorities

Spec 2 (Sync Core) hardens `ferry-core` into the full public API:

1. **IndexedDB persistence** (`idb` v8.0.4): Replace `MemoryLog` and `MemoryPendingStore` with IndexedDB-backed implementations. One database per app + replica.
2. **Atomic import transaction**: The full bundle import (validate → apply → update state) must be a single IndexedDB read-write transaction.
3. **Conflict derivation implementations**: Double-lend rule for Tool Library; same-field-edit rule for Field Notes. Both in `ferry-core` as `ConflictRule` implementations.
4. **Resolution events**: `ferry/resolve` event processing — check that the resolution's causal past covers every conflicting event.
5. **Fork detection hardening**: The current `MemoryLog` detects forks; wire this to a persistent quarantine store.
6. **Hello + bundle protocol versioning**: Check `appId` and `protocol` on import; refuse bundles with wrong appId or future-major protocol.
7. **Upcast mechanism**: For older schema events, call `FerryConfig.upcast` during fold.
8. **BroadcastChannel**: Notify other tabs when new events are applied (prevents `seq` collisions from two tabs).
9. **`storage.persist()` call**: Request persistent storage on first open.
10. **Golden vectors**: Commit a bundle and frame sample for protocol v1. Any change to the wire format must bump the version.

## Spec 3 priorities

1. Wire up `qr` library for real canvas rendering.
2. Wire up `zxing-wasm` from self-hosted path.
3. Implement camera lifecycle (permission request, in-use error, permission denied, insecure origin).
4. Build the full pixel-level pipeline test (canvas → captureStream → video → decoder).
5. Run Kill Test A with real QR encode/decode.
6. Implement the simulated camera source for `/demo` routes.

## Architectural decisions you must preserve

| Decision | Rule |
|----------|------|
| D1 Custom event log | No CRDT library. Set union of immutable events. |
| D2 Per-event version vectors | `event.vv` reflects author's full knowledge at write time. |
| D3 Full replay on import | Replay the entire log after each import. |
| D4 Conflicts derived from causal history | Reducer never picks a winner. Conflicts stay open. |
| D5 Fountain behind a codec interface | Never call luby-transform directly from sender/receiver. |
| D6 Text-safe frames | Never raw binary in QR text. Base45 or Base64 only. |
| D7 One default decoder path | zxing-wasm via barcode-detector ponyfill. |
| D8 npm workspaces | Do not add Turborepo or other build tools. |
| Kit boundary | `ferry-core` and `ferry-transport-qr` never import each other. |
| wall-clock time | `event.at` is display-only. Never used for ordering or causality. |
| No semantic rejection | Structurally valid events are never rejected on import. |
| Contiguous-prefix vector | The advertised VV never skips a gap. |
| Atomic import | A bundle is applied only after full reconstruction and SHA-256 check. |

## Correctness invariants (from sync-correctness.md)

These are non-negotiable:

1. **Log convergence**: replicas with the same events have equal state.
2. **State convergence**: `fold(reducer, sortEvents(events))` produces equal state on all replicas.
3. **Business conflicts derived**: the reducer never auto-resolves conflicts.
4. **Explicit resolution**: a conflict is closed only by a `ferry/resolve` event whose causal past covers every conflicting event.

## Review checkpoint A

After Spec 2, Claude Opus (or a human) should review:
- Causality and conflict semantics against ARCHITECTURE.md.
- Property tests C1–C8 still pass with the IndexedDB-backed implementation.
- Any schedule that the property tests might miss.

## Project timeline

| Spec | Focus | Target |
|------|-------|--------|
| 1 ✅ | Kill test foundation | 2026-11-20 |
| 2 | Sync core (IndexedDB, full protocol) | 2026-11-21 |
| 3 | Optical exchange (real QR) | 2026-11-24 |
| 4 | Sync and conflict UI | 2026-11-26 |
| 5 | Tool Library | 2026-11-28 |
| 6 | Field Notes (kit unchanged) | 2026-11-30 |
| 7 | Offline delivery, submission | 2026-12-02 |

## Kiroween rules reminder

From planning/PRIOR-ART-AND-FEASIBILITY.md (secondary source, not verified directly):
- Deadline: Fri 4 Dec 2026, 2:00 PM Pacific.
- Public GitHub repo with `.kiro/` at root (not git-ignored — `gitignore` preserves it).
- Working URL live through 29 Jan 2027.
- Public YouTube video under 3 minutes.
- Write-up of Kiro usage.

A human must verify the official rules at https://kiroween.devpost.com/rules.
