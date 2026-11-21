# Opus Implementation Report

*Claude Opus 5.5, 2026-11-20. Continues Kiro's Spec 01 milestone. Everything here was written by Opus in this session; Kiro's work is described in `docs/KIRO-IMPLEMENTATION-REPORT.md` and is preserved. A pre-change checkpoint of the whole project (excluding `node_modules`) was saved first as `../Pocket-Ferry-Kit-checkpoint-pre-opus-2026-11-20.tar.gz`.*

## Starting point (verified, not assumed)

- `npm test`: **8 files, 112 tests passed** — matches Kiro's report.
- Stubs confirmed: `encodeToMatrix` (fake 1-row matrix), `StubDecoder` (always fails), fountain = chunked loop, `ferry-ui` placeholder, both apps placeholder shells, no persistence, no `createFerry`.
- Not a git repository. Missing files the prompt mentioned: `tests/`, `fixtures/`, `design-reference/` (the references are in `Screen App/` instead).

## What Opus built

### 1. ferry-transport-qr — real pixel pipeline (Spec 3)
| File | Change |
|---|---|
| `qr-encode.ts` | Real `encodeToMatrix` via `qr`; `rasteriseMatrix` (RGBA); `drawMatrixToCanvas` (integer-pixel modules, 4-module quiet zone, no overlays); `qrVersionOf` |
| `qr-decode.ts` | `PureJsDecoder` (`qr/decode.js`, bundled, works offline), optional `NativeBarcodeDecoder`; `StubDecoder` kept for compatibility |
| `payload.ts` (new) | Envelope `PF` v1: deflate-raw only when smaller; bounded inflater (4 MiB cap, declared-length check); QR limits warn 64 KB / refuse 256 KB from ARCHITECTURE.md |
| `receiver.ts` | **Bug fixes:** duplicates no longer inflate `blocksUnique`; up to 4 sessions tracked so a foreign frame cannot wipe a valid session; bounded block count and frame length; per-frame outcome + stats |
| `fountain.ts` | `uniqueCount()`; first copy of a chunk is kept (a forged repeat cannot overwrite it) |
| `integrity.ts`, `session.ts` | Type-only `as BufferSource` cast for TS 5.9 (no runtime change) |

### 2. ferry-core — public replica API + durable storage (Spec 2)
- `ferry.ts` (new): `createFerry(config, storage)` → `commit`, `getState`, `subscribe`, `hello`, `inspect`, `exportFor`, `import`, `getConflicts`, `resolve` (note required), `status`, `peers`, `unsentTo`, transfer `history`/`recordTransfer`, meta. Imports are validated whole (appId, schema newer → refused, strict event shape, app `validate`, size cap), applied on a copy, persisted in **one storage transaction**, then swapped in. Conflicts are derived; resolutions close only when they causally cover every conflicting event; competing concurrent resolutions become a conflict. Operations are serialised; BroadcastChannel refreshes other tabs.
- `storage.ts` (new): `FerryStorage` interface, `MemoryStorage` (reopenable backing, fault injection), `IndexedDBStorage` (raw IndexedDB, one DB per app+namespace, single read-write transaction per write, `add` detects cross-tab seq collisions → reload + retry).
- `tsconfig.json`: added `DOM` lib (IndexedDB types). `package.json`: `./fixtures` subpath export (test-only use).

### 3. Two genuine sample apps on the same kit (Specs 5–6)
- `apps/tool-library/src/domain/tools.ts`: inventory, borrowers, lend/return with local blocking; **causal loan status** (a lend is superseded only by a return of that loan or by the latest decision that saw it); double-lend conflict rule; decisions concurrent with a lend, and disagreeing concurrent decisions, are new conflicts (two bugs found by the tests and fixed).
- `apps/field-notes/src/domain/notes.ts`: per-field multi-value registers; different-field edits merge (badge); same-field → conflict with "use this" / "combined value"; edit-vs-delete → "keep with edits" / "delete"; disagreeing decisions reopen the question.
- Both apps import only the package barrels (`@pocket-ferry/ferry-core`, `-transport-qr`, `-ui`); no forks.

### 4. ferry-ui — one dual-theme system (Spec 4)
Tokens (`styles/tokens.css`), components (`styles/components.css`), theme engine (Light/Dark/System + motion, no-flash boot script, cross-app preference), hash router, AppShell (sidebar → rail → drawer), original SVG artwork (logo, ferry/lighthouse/aurora scene recoloured by tokens), primitives (badges, stepper, modal, drawer, toasts with live region, key/values, progress), and every shared page: Home, Transfer landing, Send (Select → Prepare → Show QR), Receive (camera / images / file / pasted text, hello QR), Sync History + Transfer Details, Sync Status (live self-tests), Conflicts (+ `ConflictCompare`), Settings, Two-device demo. Details: `docs/design/DUAL-THEME-LANDSCAPE-DESIGN-SYSTEM.md`.

### 5. Offline shell, build and site
- `scripts/vite-plugin-ferry-sw.ts`: emits a versioned precaching service worker from the real build output + public files; reports "ready" only after verifying every entry; build-time CSP with the inline theme script's SHA-256.
- `scripts/assemble-site.mjs` → `site/` (launcher + both apps on one origin); `scripts/serve-site.mjs` (zero-dependency static server); `scripts/make-icons.mjs` (PNG icons from the SVG via system Edge).

### 6. Verification tooling
`scripts/measure-transport.ts` (Kill Test A numbers), `scripts/e2e.mjs` (25 browser checks + 83 screenshots, two isolated profiles), `scripts/contrast.mjs` (WCAG ratios of the real tokens).

## Dependencies added (all local at runtime; no CDN)

| Package | Where | Why |
|---|---|---|
| `lucide-react@^0.460.0` | ferry-ui | One consistent stroke-icon family, tree-shaken into the bundle |
| `@fontsource-variable/inter@^5.3.0` | ferry-ui | Self-hosted Inter variable font (woff2 precached for offline) |
| `fake-indexeddb@^6.2.8` | root dev | IndexedDB persistence tests in Node |
| `playwright-core@^1.65.1` | root dev | Browser E2E + screenshots using the installed Edge (no browser download) |

Declared-but-unused by design: `luby-transform` (see deviations). `idb` was never installed; a raw IndexedDB wrapper replaces it.

## Deviations from the planning documents (and why)

| Plan | What was done | Reason |
|---|---|---|
| zxing-wasm via barcode-detector ponyfill as default decoder | `qr/decode.js` pure-JS default; native BarcodeDetector optional (Settings) | zxing-wasm is not installed; ARCHITECTURE.md names `qr` pure-JS as the fallback; pure JS needs no WASM to precache. Measured ≤1.6 ms per frame in Node. Not yet measured on phones. |
| `luby-transform` fountain | Chunked loop retained (the documented fallback) | API not verified in this environment; chunked passes A1–A5. Cost at high loss for large payloads is measured and disclosed. |
| `idb` library | Raw IndexedDB wrapper | No new dependency needed; single-transaction writes implemented directly. |
| Call `navigator.storage.persist()` | Offered as a button in Settings; status shown in Sync Status | Avoids an unexpected permission prompt (Firefox) at first launch. |
| UX-DESIGN: "No splash", per-app identities (amber workshop / moss notebook) | Splash: the maintainer's exact artwork with a live bar that fills over 6 s (changed 2026-11-21 at the maintainer's request; real start-up steps still run underneath and are announced to screen readers; can be turned off), one shared dual-theme identity | The later approved design brief (dual-theme, splash reference 01) supersedes these; the splash only shows real initialisation. |
| Field Notes optional location | Not implemented | Optional in plan; omitted rather than half-done. |
| Photos in note editor (mockup 12) | Not implemented; editor says so | QR transport is sized for text (256 KB refuse limit). |

## Bugs found and fixed during this session

1. Receiver counted duplicate frames as new blocks → progress could overstate (Kiro code).
2. A valid frame from another session reset a valid session's progress (Kiro code; violated A4).
3. Tool Library: a "back on the shelf" decision concurrent with a new loan silently showed the new loan as settled (C6 reopen).
4. Tool Library / Field Notes: two concurrent different decisions cancelled out silently.
5. Splash never left the DOM after fading (invisible `aria-modal` dialog).
6. Drawer focus landed on Close instead of the first field.
7. Initial page load moved focus to `<h1>`, skipping "Skip to content".
8. Light theme `--text-subtle` (4.26:1) and `--warning` (4.18:1) under AA → darkened (now 5.07 and 5.58).

## Changes to Kiro-authored files (minimal, listed for transparency)

- `ferry-transport-qr/src/{qr-encode,qr-decode,receiver,fountain,index}.ts` — stub replacements and bug fixes above.
- `ferry-transport-qr/src/{integrity,session}.ts` — TS 5.9 type casts only.
- `ferry-core/src/index.ts` (exports appended), `tsconfig.json` (DOM lib), `package.json` (fixtures export).
- `ferry-core/src/log.ts` and three Kiro test files — one-line `eslint-disable-next-line no-unused-vars` comments; no logic change.
- `ferry-ui/src/index.ts` — placeholder replaced by the real barrel.
- `apps/*/src/main.tsx`, `index.html`, `vite.config.ts` — now mount the real apps. Kiro's placeholder `apps/*/src/App.tsx` shells were removed (case-insensitive name clash with the new definition files on Windows); originals are in the checkpoint archive.
- `vitest.workspace.ts` (apps added), `eslint.config.js` (ignores generated `site/`; Node/browser globals for `scripts/`), `.gitignore` (`site/`, `e2e-output/`), root `package.json` (scripts, version 0.2.0).
- `.kiro/` was **not modified**.

## 2026-11-21 follow-up: RFC 9285 Base45 + frame protocol v2

- `encoding.ts`: `base45Encode`/`base45Decode` now implement RFC 9285 (official vectors pass; cross-checked against an independent reference codec). Kiro's original functions are kept unchanged as `base45EncodeLegacy`/`base45DecodeLegacy`.
- `frame.ts`: explicit frame protocol versions — v1 (legacy text, read only), v2 (RFC 9285, written), newer → `code: 'newer-protocol'`. The protocol byte selects the text order unambiguously (proved by a property test). `PROTOCOL_BYTE` (0x01) kept for API compatibility.
- `sender.ts` writes v2; `receiver.ts` counts legacy v1 and newer-protocol frames; the Receive screen explains both.
- Tests: new `protocol-v2.test.ts` (15 tests) and a fixture of real v1 frames captured from the screen before the fix. **One Kiro test assertion changed** (`pipeline.property.test.ts` A5: sender protocol 1 → 2, commented).
- Bug 9 (found by independent verification): non-standard Base45 order.
