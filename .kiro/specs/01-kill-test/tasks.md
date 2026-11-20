# Spec 01 — Kill Test: Tasks

*Created by Kiro IDE, 2026-11-20.*

Legend: ✅ completed · 🔲 not started · 🚧 partial · ❌ blocked

---

## Phase 0 — Monorepo foundation

- [x] Create npm workspace `package.json` at root
- [x] Create `packages/ferry-core/package.json`
- [x] Create `packages/ferry-transport-qr/package.json`
- [x] Create `packages/ferry-ui/package.json` (stub)
- [x] Create `apps/tool-library/package.json` (shell)
- [x] Create `apps/field-notes/package.json` (shell)
- [x] Root `tsconfig.json` and per-package `tsconfig.json`
- [x] Vitest workspace configuration
- [x] ESLint flat config
- [x] `.gitignore` (excludes `node_modules`, `dist`; keeps `.kiro/`)
- [x] `README.md` (project overview, build commands)
- [x] Install dependencies

## Phase 1 — ferry-core types and primitives

- [x] `packages/ferry-core/src/types.ts` — Event, ReplicaId, VersionVector, Conflict, Resolution, HelloMessage, Bundle interfaces
- [x] `packages/ferry-core/src/ids.ts` — `generateReplicaId()` using `crypto.getRandomValues`
- [x] `packages/ferry-core/src/version-vector.ts` — `increment`, `merge`, `covers`, `compare`, `happenedBefore`, `concurrent`
- [x] `packages/ferry-core/src/events.ts` — `eventKey`, `makeEvent`, causal predicate helpers
- [x] `packages/ferry-core/src/serialise.ts` — deterministic JSON serialisation (sorted keys)
- [x] `packages/ferry-core/src/log.ts` — `AppendOnlyLog` interface and `MemoryLog` implementation
- [x] `packages/ferry-core/src/fold.ts` — `foldEvents(events, reducer, initial)` with canonical sort
- [x] `packages/ferry-core/src/pending.ts` — `PendingStore` interface and `MemoryPendingStore`
- [x] `packages/ferry-core/src/bundle.ts` — `encodeHello`, `decodeHello`, `encodeBundle`, `decodeBundle`
- [x] `packages/ferry-core/src/conflicts.ts` — `ConflictRule` and `ConflictSet` interfaces (implementations deferred to Spec 2)

## Phase 2 — ferry-core unit and property tests

- [x] `version-vector.test.ts` — unit tests for all VV operations
- [x] `events.test.ts` — event key uniqueness, causal predicate correctness
- [x] `log.test.ts` — append, retrieve, contiguous-prefix gating
- [x] `fold.test.ts` — canonical sort, fold determinism
- [x] `convergence.property.test.ts` — fast-check C1–C8 properties (three-replica schedule)

## Phase 3 — ferry-core fixtures

- [x] `packages/ferry-core/src/__fixtures__/generate.ts` — seeded PRNG (mulberry32), fixture generator
- [x] `packages/ferry-core/src/__fixtures__/fixtures.ts` — exports S, M, L, XL, R-M, R-L as `Uint8Array`

## Phase 4 — ferry-transport-qr foundations

- [x] `packages/ferry-transport-qr/src/encoding.ts` — Base45 encode/decode, Base64 wrapper
- [x] `packages/ferry-transport-qr/src/session.ts` — session ID from SHA-256
- [x] `packages/ferry-transport-qr/src/frame.ts` — frame header encode/decode
- [x] `packages/ferry-transport-qr/src/fountain.ts` — `FountainEncoder` / `FountainDecoder` interfaces and `luby-transform` adapter
- [x] `packages/ferry-transport-qr/src/integrity.ts` — full SHA-256 verification after reconstruction
- [x] `packages/ferry-transport-qr/src/qr-encode.ts` — thin wrapper around `qr` library
- [x] `packages/ferry-transport-qr/src/qr-decode.ts` — `zxing-wasm` ponyfill, pure-JS fallback stub

## Phase 5 — ferry-transport-qr sender / receiver and tests

- [x] `packages/ferry-transport-qr/src/sender.ts` — `createSender(bytes, profile)`
- [x] `packages/ferry-transport-qr/src/receiver.ts` — `createReceiver()`
- [x] `encoding.test.ts` — Base45/Base64 round-trip unit tests
- [x] `frame.test.ts` — frame header round-trip unit tests
- [x] `pipeline.property.test.ts` — fast-check A1–A5 properties

## Phase 6 — Application shells

- [x] `apps/tool-library` — minimal Vite + React entry point, imports from `ferry-core`
- [x] `apps/field-notes` — minimal Vite + React entry point, imports from `ferry-core`

## Phase 7 — Hooks

- [x] `.kiro/hooks/core-tests.json` — run ferry-core tests on save under `packages/ferry-core/src/`
- [x] `.kiro/hooks/protocol-compat.json` — run golden-vector test on save of bundle/frame format files
- [x] `.kiro/hooks/app-import-lint.json` — lint deep imports from apps into kit internals on save under `apps/`

## Phase 8 — Handoff documentation

- [x] `docs/KIRO-IMPLEMENTATION-REPORT.md`
- [x] `docs/OPUS-HANDOFF.md`
- [x] Update `docs/BUILD_LOG.md`

---

## Remaining for Opus (Spec 2+)

- 🔲 IndexedDB persistence layer (`idb`)
- 🔲 Atomic import transaction
- 🔲 Conflict derivation implementation (lending rule, field-edit rule)
- 🔲 Resolution event with causal coverage check
- 🔲 Fork detection and quarantine
- 🔲 Hello + bundle protocol versioning and app-id check
- 🔲 Upcast mechanism for older schema events
- 🔲 Compression with bounded inflate (`pako` or equivalent)
- 🔲 Real `zxing-wasm` WASM loading and self-hosting (Spec 3)
- 🔲 Camera lifecycle, permission errors, troubleshooting (Spec 3)
- 🔲 Simulated camera source for demo (Spec 4)
- 🔲 `ferry-ui` components (Spec 4)
- 🔲 Tool Library application domain (Spec 5)
- 🔲 Field Notes application domain (Spec 6)
- 🔲 PWA precache, offline delivery (Spec 7)
- 🔲 Kill Test B — real hardware camera transfer
- 🔲 Kill Test D — full offline Playwright test
- 🔲 `docs/kill-test/RESULTS.md` with measured numbers
