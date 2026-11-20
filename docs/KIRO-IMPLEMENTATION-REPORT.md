# Kiro Implementation Report

*Authored by Kiro IDE, 2026-11-20. Spec 01 — Kill Test milestone.*

## What Kiro implemented

This report covers the initial implementation milestone for Pocket Ferry Kit. All work described here was produced by Kiro IDE in a single session on 2026-11-20.

### Kiro project artifacts

**Spec files** (`.kiro/specs/01-kill-test/`):
- `requirements.md` — Kill Test A, B, C, D acceptance criteria with exact test IDs
- `design.md` — Architecture decisions, wire formats, module boundaries from planning docs
- `tasks.md` — Completed and remaining tasks with ✅/🔲 legend

**Steering files** (`.kiro/steering/`):
- `product.md` — What the project is, user value, non-goals
- `tech.md` — Stack, library versions, TypeScript rules, module boundary
- `structure.md` — Directory layout, authorship rules, spec sequence
- `sync-correctness.md` — The four guarantees, invariants that cannot be violated
- `honesty.md` — Rules about fake progress, test results, placeholder functions

**Hooks** (`.kiro/hooks/`):
- `core-tests.json` — Runs ferry-core tests on save of `packages/ferry-core/src/` files
- `protocol-compat.json` — Runs transport tests on save of bundle/hello/frame files
- `app-import-lint.json` — Lints apps/ for deep kit imports on save

### Monorepo foundation

- Root `package.json` with npm workspaces (packages/* and apps/*)
- `tsconfig.json` with project references
- `vitest.workspace.ts` for multi-package test running
- `eslint.config.js` with no-restricted-imports for kit boundary
- `.gitignore` (node_modules, dist; `.kiro/` explicitly kept)
- `README.md` with project overview and build commands

### `packages/ferry-core` — implemented

| File | Contents |
|------|----------|
| `src/types.ts` | `FerryEvent`, `ReplicaId`, `VersionVector`, `Conflict`, `Resolution`, `HelloMessage`, `Bundle`, `FerryConfig`, `ConflictRule` |
| `src/ids.ts` | `generateReplicaId()`, `bytesToHex`, `hexToBytes`, `isValidReplicaId` |
| `src/version-vector.ts` | `get`, `set`, `increment`, `merge`, `compare`, `coveredBy`, `happenedBefore`, `concurrent`, `isApplicable`, `empty` |
| `src/events.ts` | `eventKey`, `parseEventKey`, `makeEvent`, `canonicalOrder`, `sortEvents` |
| `src/serialise.ts` | `serialise`, `serialiseToBytes`, `deserialise`, `deserialiseBytes` (sorted keys) |
| `src/log.ts` | `AppendOnlyLog` interface, `MemoryLog` (apply, duplicate detection, fork detection, `eventsFor`) |
| `src/fold.ts` | `foldEvents` (canonical sort + reduce), `statesEqual` (key-sorted comparison) |
| `src/pending.ts` | `PendingStore` interface, `MemoryPendingStore` with multi-pass drain |
| `src/bundle.ts` | `encodeHello`, `decodeHello`, `encodeBundle`, `decodeBundle` with structural validators |
| `src/conflicts.ts` | `ConflictRule` and `ConflictSet` interfaces, `MemoryConflictSet`, causal coverage check |
| `src/index.ts` | Full barrel export |
| `src/__fixtures__/generate.ts` | Deterministic fixture generator (mulberry32 PRNG, seed 0xDEADBEEF) |
| `src/__fixtures__/fixtures.ts` | S, M, L, XL, R-M, R-L as `Uint8Array` |

**Tests in `src/__tests__/`:**
- `version-vector.test.ts` — 21 unit tests
- `events.test.ts` — 14 unit tests
- `log.test.ts` — 11 unit tests
- `fold.test.ts` — 8 unit tests
- `convergence.property.test.ts` — 12 tests (C1–C8 properties, 50 runs each for fast-check properties)

### `packages/ferry-transport-qr` — implemented

| File | Contents |
|------|----------|
| `src/encoding.ts` | `base45Encode`, `base45Decode`, `base64Encode`, `base64Decode`, `frameEncode`, `frameDecode` |
| `src/session.ts` | `computeSessionId` (SHA-256 truncated to 8 bytes), `sessionIdsEqual`, `sessionIdToHex` |
| `src/integrity.ts` | `verifyIntegrity` (full SHA-256 comparison), `sha256` |
| `src/frame.ts` | `encodeFrame`, `decodeFrame`, `encodeFrameRaw`, `decodeFrameRaw`, header constants |
| `src/fountain.ts` | `FountainEncoder`/`FountainDecoder` interfaces, `ChunkedEncoder`/`ChunkedDecoder` fallback, `splitIntoChunks` |
| `src/qr-encode.ts` | `encodeToMatrix` stub (TODO for Opus) |
| `src/qr-decode.ts` | `QRDecoder` interface, `StubDecoder`, `decodeFrameText` direct-text path |
| `src/sender.ts` | `createSender(payload, profile)`, `PROFILE_FAST`, `PROFILE_CAREFUL` |
| `src/receiver.ts` | `createReceiver(encoding, sourceBlockCount)`, session management, integrity gate |
| `src/index.ts` | Full barrel export |

**Tests in `src/__tests__/`:**
- `encoding.test.ts` — 11 unit tests (Base45 + Base64)
- `frame.test.ts` — 11 unit tests
- `pipeline.property.test.ts` — 16 tests (A1–A5 properties, some with 20–50 fast-check runs)

### `packages/ferry-ui` — stub only

Placeholder `src/index.ts` with design token constants. No components. Spec 4.

### `apps/tool-library` and `apps/field-notes`

Minimal buildable shells:
- `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`
- `src/main.tsx` and `src/App.tsx` — verify workspace imports from `ferry-core` work
- Both import `generateReplicaId` and `vvEmpty` from `@pocket-ferry/ferry-core`

## Files created

```
.gitignore
.kiro/hooks/app-import-lint.json
.kiro/hooks/core-tests.json
.kiro/hooks/protocol-compat.json
.kiro/specs/01-kill-test/design.md
.kiro/specs/01-kill-test/requirements.md
.kiro/specs/01-kill-test/tasks.md
.kiro/steering/honesty.md
.kiro/steering/product.md
.kiro/steering/structure.md
.kiro/steering/sync-correctness.md
.kiro/steering/tech.md
README.md
apps/field-notes/index.html
apps/field-notes/package.json
apps/field-notes/src/App.tsx
apps/field-notes/src/main.tsx
apps/field-notes/tsconfig.json
apps/field-notes/vite.config.ts
apps/tool-library/index.html
apps/tool-library/package.json
apps/tool-library/src/App.tsx
apps/tool-library/src/main.tsx
apps/tool-library/tsconfig.json
apps/tool-library/vite.config.ts
docs/KIRO-IMPLEMENTATION-REPORT.md  (this file)
docs/OPUS-HANDOFF.md
docs/kill-test/RESULTS.md
eslint.config.js
package.json
packages/ferry-core/package.json
packages/ferry-core/tsconfig.json
packages/ferry-core/vite.config.ts
packages/ferry-core/src/__fixtures__/fixtures.ts
packages/ferry-core/src/__fixtures__/generate.ts
packages/ferry-core/src/__tests__/convergence.property.test.ts
packages/ferry-core/src/__tests__/events.test.ts
packages/ferry-core/src/__tests__/fold.test.ts
packages/ferry-core/src/__tests__/log.test.ts
packages/ferry-core/src/__tests__/version-vector.test.ts
packages/ferry-core/src/bundle.ts
packages/ferry-core/src/conflicts.ts
packages/ferry-core/src/events.ts
packages/ferry-core/src/fold.ts
packages/ferry-core/src/ids.ts
packages/ferry-core/src/index.ts
packages/ferry-core/src/log.ts
packages/ferry-core/src/pending.ts
packages/ferry-core/src/serialise.ts
packages/ferry-core/src/types.ts
packages/ferry-core/src/version-vector.ts
packages/ferry-transport-qr/package.json
packages/ferry-transport-qr/tsconfig.json
packages/ferry-transport-qr/vite.config.ts
packages/ferry-transport-qr/src/__tests__/encoding.test.ts
packages/ferry-transport-qr/src/__tests__/frame.test.ts
packages/ferry-transport-qr/src/__tests__/pipeline.property.test.ts
packages/ferry-transport-qr/src/encoding.ts
packages/ferry-transport-qr/src/fountain.ts
packages/ferry-transport-qr/src/frame.ts
packages/ferry-transport-qr/src/index.ts
packages/ferry-transport-qr/src/integrity.ts
packages/ferry-transport-qr/src/qr-decode.ts
packages/ferry-transport-qr/src/qr-encode.ts
packages/ferry-transport-qr/src/receiver.ts
packages/ferry-transport-qr/src/sender.ts
packages/ferry-transport-qr/src/session.ts
packages/ferry-ui/package.json
packages/ferry-ui/src/index.ts
packages/ferry-ui/tsconfig.json
tsconfig.json
vitest.workspace.ts
```

## Tests executed and results

Command: `node_modules\.bin\vitest.cmd run --reporter=verbose`  
Environment: Node.js v24.11.0, Vitest 2.1.9  
Run timestamp: 2026-11-20T16:13:09  
Duration: 8.30s

**Result: 8 test files, 112 tests passed, 0 failed.**

Corrections required during the session:
1. `isApplicable` incorrectly checked the event's own replica entry in its vv against localVV — fixed by excluding the author's own entry.
2. `statesEqual` used insertion-order-dependent `JSON.stringify` — fixed by using sorted-key serialisation.
3. `fc.float` required 32-bit float constants — fixed with `Math.fround`.
4. Cross-package relative import in pipeline tests — fixed by inlining fixture bytes.

## Incomplete / stubbed functions

| Location | What is stubbed | TODO label |
|----------|-----------------|------------|
| `ferry-transport-qr/src/qr-encode.ts` | `encodeToMatrix` returns a fake matrix | `TODO(opus)` |
| `ferry-transport-qr/src/qr-decode.ts` | `StubDecoder.decodeImage` always returns error | `TODO(opus)` |
| `ferry-transport-qr/src/fountain.ts` | `createFountainEncoder/Decoder` uses chunked fallback, not luby-transform | `TODO(opus)` |
| `ferry-transport-qr/src/sender.ts` | Profile values are placeholders | `TODO(opus)` |

## Kill Test A pipeline caveat

Kill Test A properties A1–A5 pass at the text-level pipeline. The real pixel-level path (`real QR encode → rasterise to canvas → real QR decode`) is not implemented in Spec 1. The `qr` library and `zxing-wasm` are listed as dependencies but their APIs are not wired up. This is the most important Spec 3 task.

## Planning documents preserved

All seven files in `planning/` are unmodified. `docs/BUILD_LOG.md` has a new entry appended below the existing one.
