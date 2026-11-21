# Final Acceptance Audit

*Claude Opus 5.5, 2026-11-20. Each condition is PASS, FAIL or BLOCKED with evidence. Raw outputs: `docs/VERIFICATION-LOG.txt`, `docs/e2e/E2E-RESULTS.json`, `docs/kill-test/A-pixel-measurements.json`, `docs/design/contrast-report.json`.*

Environment: Windows 11 x64 · Node v24.11.0 · npm 11.6.1 · TypeScript 5.9.3 · Vitest 2.1.9 · Vite 6.4.6 · Microsoft Edge 158 headless via playwright-core 1.65.1.

## Commands and results

| Command | Result |
|---|---|
| `npm test` | **13 files, 179 tests passed, 0 failed** (Kiro 112 + Opus 67) — re-run 2026-11-21 after the RFC 9285 fix |
| `npm run typecheck` | exit 0 (5 workspaces) |
| `npm run lint` | exit 0 |
| `npm run site` | both apps built (~124 KB gzip JS + 9 KB CSS each, fonts self-hosted) and assembled into `site/` |
| `npm run measure` | Kill Test A measurements written |
| `npm run e2e` (with `npm run serve`) | **25 PASS · 0 FAIL · 1 BLOCKED** — re-run 2026-11-21 on the protocol-v2 build, with a video and trace per context |
| `node scripts/contrast.mjs` | 29/29 measured token pairs ≥ 4.5:1 |

## Acceptance matrix

| # | Condition | Status | Evidence |
|---|---|---|---|
| 1 | Existing Kiro tests still pass | PASS | 112 original tests unchanged and green |
| 2 | Real QR encode → pixels → decode, byte-exact (A1, A5) | PASS | `pixel-pipeline.test.ts`; measurements table |
| 3 | Loss / duplicates / reordering / no false recovery / hostile input (A2–A4) | PASS | same file; two receiver bugs fixed |
| 4 | Compression bounded; size limits enforced | PASS | envelope tests (bomb, lying length, limits) |
| 5 | 3-replica convergence, idempotence, order independence, causal gating (C1–C5) | PASS | Kiro C-tests + `tools.test.ts`/`notes.test.ts` property runs (40 each) |
| 6 | Conflict durability incl. reopen and competing decisions (C6) | PASS | domain tests; two bugs fixed |
| 7 | Durable persistence across restart (C7) | PASS | MemoryStorage reopen in properties; IndexedDB tests; E06, E16 |
| 8 | Fork detection & quarantine (C8) | PASS | `ferry.test.ts` |
| 9 | Atomic import; malformed bundles refused whole | PASS | `ferry.test.ts` injected storage failure; refusal tests |
| 10 | Tool Library: create, check-out, check-in, blocked double lend, consistent counts | PASS | E05, E06 |
| 11 | Field Notes: create/edit offline, reload persistence, history | PASS | E12 |
| 12 | Two independent browser profiles exchange real QR frames | PASS | E07 (3 frames, 7 changes), E10, E11, E14 — data passed only as PNG images of the rendered QR canvas |
| 13 | Duplicate import / interrupted session safe and honest | PASS | E08 ("0 new · 7 already here"), E09 ("1 of 6 blocks", nothing imported) |
| 14 | Incremental second exchange sends only new changes | PASS | E10 ("1 new change") |
| 15 | Concurrent offline edits → conflict → explicit decision → convergence | PASS | E11 (Tool Library), E14 (Field Notes, combined value) |
| 16 | Simulated camera (canvas → captureStream → video → decoder) | PASS | E15 |
| 17 | Real phone camera transfer (Kill Test B) | **BLOCKED** | no physical devices here; script below |
| 18 | Camera permission / unavailable states with fallbacks | PASS | E17 (denied message + image fallback), E18 (fake device live) |
| 19 | Insecure-context camera message | PASS (code) / not E2E-tested | `cameraSupport()` returns `insecure` when `!isSecureContext`; message in UI |
| 20 | Offline install / reload / edit with network disabled; no network used | PASS | E16 (0 non-service-worker responses) |
| 21 | No third-party requests | PASS | E24 (0) |
| 22 | No runtime console errors | PASS | E25 (0) |
| 23 | Light / Dark / System; toggle on every page; persists with route kept | PASS | E03, E04 |
| 24 | Theme switch keeps unsaved editing state | PASS | E13 (also survives reload as a labelled draft) |
| 25 | No overflow at 1920×1080, 1280×720, 1440×900, 1024×768, 390×844 | PASS | E22 (13 routes × 5 viewports) |
| 26 | Keyboard: skip link, focus ring, Escape, Ctrl+K | PASS | E20 |
| 27 | Reduced motion (OS and setting) | PASS | E21 |
| 28 | Contrast AA | PASS | contrast report |
| 29 | Untrusted QR/text/image input rejected | PASS | E19 + A4 tests |
| 30 | All 18 dark + 7 light references implemented as real routes in both themes | PASS | `docs/design/SCREEN-IMPLEMENTATION-MAP.md`, 83 screenshots |
| 31 | No unverified security claims | PASS | every "AES-256 / encrypted / version-safe" mockup label replaced; UI states "Encryption: not used" |
| 32 | Both apps use the same shared kit (no forks) | PASS | apps import only `@pocket-ferry/*` barrels; lint rule `no-restricted-imports` green |
| 33 | `.kiro/` preserved | PASS | untouched |
| 34 | Real phone offline (airplane mode) | **BLOCKED** | no device |
| 35 | Battery / performance on phones | **BLOCKED** | not measured |
| 36 | Public deployment | **BLOCKED** | no hosting credentials in this session; instructions in README |
| 37 | Git history / submission / video | **BLOCKED** | not a git repo; requires the human's accounts |

## Real-device test script (Kill Test B) — for the human

1. Deploy `site/` to HTTPS (GitHub Pages: see README). Note exact browser versions.
2. Laptop: in the main Tool Library app make about 20 changes (add tools/borrowers, lend, return) so the bundle is roughly fixture M size (~4.6 KB raw, ~4 frames Fast).
3. Laptop: Send Data → Everything → Prepare → note "QR frames per cycle" and bytes → Show QR → Start.
4. Phone: open the same URL → Receive Data → Start camera → allow. Time from Start camera to "Applied".
5. Record per attempt: success (Applied + matching session hash in Transfer Details on both), seconds, lighting, distance, brightness, profile. 10 attempts × {Android Chrome, iPhone Safari} × {Fast, Careful}.
6. Also record: permission denied, dismissed, camera busy, `http://` origin, installed PWA mode.
7. Fill the B table in `docs/KILL_TEST_RESULTS.md`. ≥ 9/10 within ~30 s on both phones in one profile → GO.

## Known limitations (also in README)

- No encryption or signatures (by design, ARCHITECTURE D10). A crafted bundle can claim to be another device.
- Chunked frames, not a rateless fountain: large incompressible payloads at high loss need many frames.
- Profiles Fast/Careful are provisional until Kill Test B.
- The sender cannot confirm receipt (one-way channel); history marks sends "receipt unconfirmed".
- Hello QR scanning on the *sender* needs a camera (no image import for hellos); the "known device" and "everything" options cover the camera-less case.
- No log compaction; history grows forever (measured on fixture L: ~150 events = 35 837 B raw, 2 866 B compressed ≈ 19 B per event on the wire).
- Field Notes: no photos, no location.
- Licence: MIT, `LICENSE` added 2026-11-20 (copyright holder DivProGamez, confirmed by the maintainer).

## Update — 2026-11-21: RFC 9285 Base45 and independent proof

| # | Condition | Status | Evidence |
|---|---|---|---|
| 38 | Base45 conforms to RFC 9285 (official vectors + independent reference codec) | PASS | `protocol-v2.test.ts`; 170/170 captured frames readable by a standard decoder (`docs/verification/samples/proof/rfc9285-check.json`) |
| 39 | Wire change is explicitly versioned; old (v1) frames still read; newer protocols reported, not ignored | PASS | frame protocol v2; real pre-fix frames fixture; `newer-protocol` code + UI notice |
| 40 | Two isolated browser profiles, on-screen QR screenshots, decoded outside the app, SHA-256 verified | PASS | `docs/verification/PROOF-REPORT.md` (7 transfers) |
| 41 | Concurrent conflict → decision → identical event logs on both replicas | PASS | proof P2 |
| 42 | Both profiles restarted offline; 0 network responses; data unchanged | PASS | proof P4 |
| 17/34 | Real phone / physical camera | **BLOCKED** (unchanged) | No device test performed |

Overall: the software pipeline, convergence and offline behaviour are proven in automation and in a real browser. **Release readiness for camera use is not established** until Kill Test B runs on physical devices.
