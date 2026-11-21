# Build Log

Record what actually happened, when it happened. One entry per working session. Do not tidy history afterwards; add corrections as new entries.

Rules: name the tool that really did the work. Paste real test output counts. Write BLOCKED for anything not run, and say why.

## Entry template

```
### YYYY-MM-DD — short title
- Tool and model:            (Kiro IDE spec / Kiro vibe / Claude Opus 5.5 review / human)
- Spec or task:
- What was produced:         (files, features)
- Commits:                   (hashes)
- Tests run and result:      (command, passed/failed/skipped counts)
- Real-device evidence:      (device, OS, browser version, outcome) or BLOCKED
- Human edits:               (what was changed by hand)
- Outcome:                   (done / partial / reverted)
- Remaining issues:
```

## Entries

### 2026-11-13 — Research and planning
- Tool and model: Claude Code, Claude Fable 5.2
- Spec or task: research and planning only
- What was produced: seven files in `planning/` and this template
- Commits: none (no repository yet)
- Tests run and result: none; no code exists
- Real-device evidence: BLOCKED — nothing to test
- Human edits: none yet
- Outcome: done
- Remaining issues: official rules page not read (HTTP 403 bot check); no performance measurements exist; see "Assumptions to confirm" in `planning/PRIOR-ART-AND-FEASIBILITY.md`

### 2026-11-20 — Spec 01: Kill Test — Initial Kiro Implementation
- Tool and model: Kiro IDE (Kiroween 2026 session), Auto model
- Spec or task: `.kiro/specs/01-kill-test/` — full spec created and implemented
- What was produced:
  - Kiro project artifacts: 3 spec files, 5 steering files, 3 hooks
  - Monorepo foundation: root package.json, tsconfig.json, vitest.workspace.ts, eslint.config.js, .gitignore, README.md
  - `packages/ferry-core/src/`: types, ids, version-vector, events, serialise, log, fold, pending, bundle, conflicts, index (10 source files)
  - `packages/ferry-core/src/__fixtures__/`: generate.ts (mulberry32 PRNG), fixtures.ts (S/M/L/XL/R-M/R-L)
  - `packages/ferry-core/src/__tests__/`: 5 test files (version-vector, events, log, fold, convergence.property)
  - `packages/ferry-transport-qr/src/`: encoding, session, integrity, frame, fountain, qr-encode, qr-decode, sender, receiver, index (10 source files)
  - `packages/ferry-transport-qr/src/__tests__/`: 3 test files (encoding, frame, pipeline.property)
  - `packages/ferry-ui/src/index.ts`: placeholder stub
  - `apps/tool-library/`: package.json, tsconfig.json, vite.config.ts, index.html, src/main.tsx, src/App.tsx
  - `apps/field-notes/`: package.json, tsconfig.json, vite.config.ts, index.html, src/main.tsx, src/App.tsx
  - `docs/kill-test/RESULTS.md`, `docs/KIRO-IMPLEMENTATION-REPORT.md`, `docs/OPUS-HANDOFF.md`
- Commits: none yet (repository not initialised in this session; human to run `git init`)
- Tests run and result:
  - Command: `node_modules\.bin\vitest.cmd run --reporter=verbose`
  - Node.js v24.11.0, Vitest 2.1.9
  - **8 test files, 112 tests passed, 0 failed**
  - Duration: 8.30s
  - ferry-core: 66 tests (version-vector 21, events 14, log 11, fold 8, convergence.property 12)
  - ferry-transport-qr: 46 tests (encoding 11, frame 11, pipeline.property 24)
  - Corrections during session: (1) isApplicable excluded author's own vv entry; (2) statesEqual uses sorted-key serialisation; (3) fc.float needed Math.fround; (4) cross-package relative import removed from pipeline test
- Real-device evidence: BLOCKED — no hardware tested
- Human edits: none
- Outcome: done — Spec 01 milestone complete
- Remaining issues:
  - Kill Test A pixel-level QR encode/decode: NOT IMPLEMENTED (Spec 3)
  - Kill Test B hardware: BLOCKED (no devices)
  - Kill Test D Playwright: BLOCKED (Spec 7)
  - luby-transform fountain adapter: stubbed as chunked fallback (Spec 3)
  - zxing-wasm loading: stubbed (Spec 3)
  - IndexedDB persistence: not yet implemented (Spec 2)
  - apps/tool-library and apps/field-notes: shells only, no domain logic
  - Git repository: not initialised (human task)

---

## 2026-11-20 — Opus session (Claude Opus 5.5, via Claude Code desktop)

*Appended by Opus. Entries above are Kiro's and unchanged. Kiro did not perform any of the work below.*

- Spec / milestone: Specs 2–7 completion — persistence + replica API, real QR pixel pipeline, shared dual-theme UI, both sample apps, offline shell, acceptance audit.
- Checkpoint first: `../Pocket-Ferry-Kit-checkpoint-pre-opus-2026-11-20.tar.gz` (project without `node_modules`).
- Baseline verified: `npm test` → 8 files, 112 passed (matches Kiro).
- Work, in order:
  1. Transport: real `qr` encode + raster + `qr/decode.js` decode; payload envelope with bounded inflate and QR size limits; receiver fixes (duplicate counting, foreign-session reset). 19 pixel-level tests. Measurements → `docs/kill-test/A-pixel-measurements.json`.
  2. Core: `createFerry` + `MemoryStorage` / `IndexedDBStorage`; atomic imports; resolution + competing-resolution handling; peers, unsent counts, transfer history. 13 tests incl. IndexedDB via `fake-indexeddb`.
  3. Domains: Tool Library and Field Notes pure modules + 20 tests incl. 3-replica randomised convergence and an all-pixels QR story. Two C6 bugs found and fixed.
  4. `ferry-ui`: tokens, components, shell, theme engine, artwork, all shared pages; apps wired.
  5. Offline: generated precaching service worker, CSP, manifests, icons; `site/` assembly.
  6. E2E (`scripts/e2e.mjs`, Edge 158 headless): two isolated profiles exchanging QR pixels; offline; camera states; theme; keyboard; overflow; screenshots.
  7. Polish from screenshot review (splash composition, top bar at 1280, focus, contrast).
- Tests run and result (see `docs/VERIFICATION-LOG.txt`):
  - `npm test`: **12 files, 164 passed, 0 failed** (112 Kiro + 52 Opus)
  - `npm run typecheck`: exit 0 · `npm run lint`: exit 0 · `npm run site`: both apps built
  - `npm run e2e`: **25 PASS · 0 FAIL · 1 BLOCKED** (real phone camera)
- Real-device evidence: BLOCKED — no phones available in this environment.
- Human edits: none during this session.
- Outcome: CONDITIONAL GO (see `docs/KILL_TEST_RESULTS.md`).
- Remaining issues: Kill Test B on real phones; rateless fountain; profile tuning; deployment (no credentials here); git init + first commit; LICENSE file (README says MIT but no file exists).
- Follow-up (same day): before publication, raw local logs and the unpublished AI mockup PNGs were removed from the unpushed Git history (private backups kept outside the repo), and the MIT `LICENSE` was added with copyright holder DivProGamez, as approved by the maintainer.

## 2026-11-21 — Opus: independent verification and RFC 9285 fix

- Independent verification (commit 5085a67): 164/164 tests; E2E 25 PASS / 0 FAIL / 1 BLOCKED; two-profile proof 4 PASS / 1 BLOCKED. Found: Base45 not RFC 9285.
- Fix: RFC 9285 Base45, frame protocol v2 (writes v2, still reads v1, reports newer protocols). One Kiro test assertion updated (sender protocol 1 → 2).
- Re-run: 179/179 tests; E2E 25 PASS / 0 FAIL / 1 BLOCKED; proof 4 PASS / 0 FAIL / 1 BLOCKED; 170/170 frames readable by a standard RFC 9285 decoder.
- Evidence: full raw evidence (~1.7 GB, traces/videos) kept locally outside the repo; sanitised sample in docs/verification/.
- Real-device evidence: still BLOCKED.
