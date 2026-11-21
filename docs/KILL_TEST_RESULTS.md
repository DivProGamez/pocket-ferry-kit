# Kill Test Results — Opus run

*Recorded 2026-11-20 by Claude Opus 5.5. Supersedes the BLOCKED/partial rows in `docs/kill-test/RESULTS.md` (Kiro's original file is kept unchanged as history). Every number below comes from a recorded run; sources are linked. Nothing is estimated.*

Environment: Windows 11 (win32 x64) · Node v24.11.0 · Vitest 2.1.9 · TypeScript 5.9.3 · Microsoft Edge 158 (headless, via playwright-core 1.65).

## Verdict: **CONDITIONAL GO**

Per `planning/KILL-TEST.md` decision rules: **A and C are fully green; D is green in automation; B has no physical device rows (BLOCKED)**. "A physical device row is BLOCKED" is explicitly a CONDITIONAL GO condition. Public claims are narrowed accordingly (README, app copy): no throughput or phone-camera success rate is claimed.

No STOP condition was hit: no silently wrong reconstruction, no accepted hash mismatch, no state divergence between replicas holding the same events.

---

## Test A — Transport correctness (automated) — **PASS**

Pipeline now exercised end to end, with **no text shortcut**:
bytes → `packPayload` (deflate-raw, bounded inflate) → chunked fountain → frame text (Base45) → **real QR encode** (`qr` 0.7.2) → **rasterise to RGBA pixels** → **real QR decode** (`qr/decode.js`) → receiver → SHA-256 integrity → `unpackPayload` → bytes.

Test file: `packages/ferry-transport-qr/src/__tests__/pixel-pipeline.test.ts` (19 tests, all pass). Kiro's text-level suite (`pipeline.property.test.ts`, 16 tests) still passes unchanged.

| Property | Result | Evidence |
|---|---|---|
| A1 Exactness | PASS | S, M, L, R-M byte-exact through pixels; reordered frames exact; a forged block with the right session id is caught by SHA-256 → `error`, never `complete` |
| A2 Loss / duplication / reordering | PASS | M at 20 %, 40 % (Fast) and 60 % + every frame duplicated (Careful) completes byte-exact |
| A3 No false recovery | PASS | k−1 distinct blocks each delivered 5× stays incomplete; progress reports `k−1 of k` (duplicates not counted — Opus fixed a Kiro bug that counted them) |
| A4 Hostile input | PASS | garbage, truncated, 5 000-char, wrong protocol byte, oversized declared block count and **valid frames from another session** interleaved with a valid session: no error, session completes exact (Opus fixed a Kiro bug where a foreign-session frame wiped valid progress) |
| A5 Encoding | PASS | Base45 and Base64 frame text → QR → pixels → decode returns identical text (property, 25 runs); blank image decodes to nothing |
| Envelope limits | PASS | decompression bomb (2 MiB zeros) refused at a 64 KiB cap; lying length and bad magic refused |

### Measurements (real QR encode → raster 3 px/module + 4-module quiet zone → real decode, every delivered frame)

Command: `npx vite-node scripts/measure-transport.ts` · raw data: [`docs/kill-test/A-pixel-measurements.json`](kill-test/A-pixel-measurements.json) · loss is simulated with a seeded PRNG, 5 seeds per cell. ECC level M.

| Fixture | Profile | Raw B | Envelope B | Compression | QR ver | Chars/frame | Source blocks | Frames shown @0 % | @20 % median / max | @40 % median / max | Encode+raster ms/frame | Decode ms/frame | All exact |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S | fast | 183 | 152 | deflate-raw | v9 | 255 | 1 | 1 | 1 / 1 | 1 / 1 | 0.33 | 1.59 | yes |
| S | careful | 183 | 152 | deflate-raw | v7 | 177 | 2 | 2 | 2 / 6 | 4 / 6 | 0.35 | 0.9 | yes |
| **M** | **fast** | **4594** | **621** | deflate-raw | **v11** | 327 | **4** | **4** | 6 / 16 | 10 / 16 | 0.22 | 0.43 | yes |
| M | careful | 4594 | 621 | deflate-raw | v7 | 177 | 7 | 7 | 12 / 18 | 18 / 20 | 0.14 | 0.29 | yes |
| L | fast | 35837 | 2866 | deflate-raw | v11 | 327 | 15 | 15 | 28 / 40 | 49 / 59 | 0.2 | 0.44 | yes |
| L | careful | 35837 | 2866 | deflate-raw | v7 | 177 | 29 | 29 | 55 / 81 | 134 / 168 | 0.12 | 0.27 | yes |
| XL (info) | fast | 144340 | 10443 | deflate-raw | v11 | 327 | 53 | 53 | 170 / 308 | 295 / 309 | 0.2 | 0.41 | yes |
| R-M | fast | 4096 | 4104 | stored | v11 | 327 | 21 | 21 | 47 / 62 | 79 / 126 | 0.19 | 0.4 | yes |
| R-M | careful | 4096 | 4104 | stored | v7 | 177 | 42 | 42 | 116 / 165 | 207 / 436 | 0.13 | 0.25 | yes |
| R-L | fast | 32768 | 32776 | stored | v11 | 327 | 164 | 164 | 608 / 976 | 1287 / 1337 | 0.17 | 0.39 | yes |
| R-L | careful | 32768 | 32776 | stored | v7 | 177 | 328 | 328 | 1396 / 1545 | 2172 / 2626 | 0.09 | 0.25 | yes |

What this shows: the signature fixture M (~20 realistic events) compresses 7.4× and fits **4 QR frames** in the Fast profile. Frame counts are software-pipeline numbers, **not camera numbers**. The chunked fallback (not a rateless fountain) degrades sharply for large incompressible payloads at high loss (R-L @40 % ≈ 1 300 frames) — the expected coupon-collector cost; see "Remaining work".

### Browser run of the simulated-camera path (Kill Test A, last paragraph)

`canvas → captureStream() → <video> → decoder` run in Edge 158 headless: E2E check **E15 PASS** — the two-device demo moved a bundle between two separate IndexedDB databases through the canvas stream; receiver reported "1 new change · 9 already here · 1 conflict needs a decision". Output: [`docs/e2e/E2E-RESULTS.json`](e2e/E2E-RESULTS.json).

## Test B — Cross-browser camera transfer — **BLOCKED**

| Sender → receiver | Browser | Fixture | Profile | Success /10 | Median time | Notes |
|---|---|---|---|---|---|---|
| Laptop screen → Android Chrome | — | S, M, L | Fast, Careful | BLOCKED | BLOCKED | no device in this environment |
| Laptop screen → iPhone Safari | — | S, M, L | Fast, Careful | BLOCKED | BLOCKED | no device |
| Phone screen → laptop webcam | — | S, M | Careful | BLOCKED | BLOCKED | no device |
| Phone → phone | — | M | Fast | BLOCKED | BLOCKED | no device |

Measured in automation instead (still not a substitute for B):
- **Cross-profile pixel transfer** (E07–E11, E14): two isolated Edge profiles; data passed only as PNG images of the sender's real QR canvas into the receiver's image importer. 3-frame and 6-frame packages, conflicts, duplicates and incremental sends all exact.
- **Camera states** (E17, E18): no camera → "Camera permission was denied…" message with working image/file fallbacks; fake camera device → permission granted, live frames reach the decoder.

Steps to run B are in `docs/FINAL-AUDIT.md` § "Real-device test script".

## Test C — Distributed convergence (automated) — **PASS**

Kiro's 12 C1–C8 tests still pass. Opus added tests against the **real public API** (`createFerry`) with durable storage and the **real app domains**:

| Property | Result | Evidence (test) |
|---|---|---|
| C1 Idempotence | PASS | `ferry.test.ts` "import is idempotent"; property runs re-import every bundle twice (`tools.test.ts`) |
| C2 Order independence | PASS | `tools.test.ts` "order independence": all permutations of duplicated bundles → identical state + conflicts |
| C3 Convergence (3 replicas) | PASS | `tools.test.ts` and `notes.test.ts` randomised schedules (40 runs each, up to 40 ops: lends/returns/edits/deletes, partial + duplicate syncs, restarts) → equal event sets, vectors, states, conflict ids |
| C4 Causal gating | PASS | `ferry.test.ts` "holds an out-of-order event as pending… vector never skips the gap" |
| C5 Concurrency exactness | PASS | Kiro's C5 tests |
| C6 Conflict durability | PASS | `tools.test.ts`: open on every replica, survives unrelated events, closes only with a covering resolution, **reopens when a third concurrent loan arrives**, and **two concurrent different decisions become a new conflict** (both bugs found and fixed by Opus during this run) |
| C7 Persistence | PASS | close/reopen inside property runs (MemoryStorage backing); `ferry.test.ts` on **IndexedDB** (`fake-indexeddb`) incl. a cross-tab seq collision detected by IDB `add` and retried; E2E E06/E16 in a real browser |
| C8 Fork detection | PASS | `ferry.test.ts` fork quarantined and still present after reopen |

## Test D — Offline reality — **PASS (automated) · BLOCKED (real phone)**

E2E **E16**: load production build → service worker reports every precache entry stored → `context.setOffline(true)` → reload → add a tool → reload → both tools present; **0 responses not served by the service worker** during the offline phase. E24: **0 requests to third-party origins** in the entire run. Real phone in airplane mode: BLOCKED (no device).

## Remaining work that would move this to GO

1. Run Test B on one Android Chrome and one iPhone Safari (script in `docs/FINAL-AUDIT.md`).
2. Replace the chunked loop with a rateless fountain (`luby-transform` is installed but its API was not verified here) if B shows large-payload stalls; keep chunked as the named fallback.
3. Tune `PROFILE_FAST` / `PROFILE_CAREFUL` from B's measurements (current values remain Kiro's placeholders: 100 ms/200-byte blocks and 200 ms/100-byte blocks).

---

## Update — 2026-11-21: RFC 9285 Base45, frame protocol v2

An independent verification found that the Spec 1 Base45 codec wrote the most-significant digit first, unlike RFC 9285, so 0 of 104 captured frames were readable by a standard decoder. It is fixed with explicit versioning: senders now write **frame protocol v2** (RFC 9285 text); **v1 frames are still accepted** (tested with real pre-fix screen captures); unknown newer protocols are reported as "update this device".

Re-run after the fix: `npm test` **179/179**; `measure-transport` all fixtures byte-exact, frame sizes and QR versions unchanged (same text length); browser E2E **25 PASS · 0 FAIL · 1 BLOCKED**; two-profile proof **4 PASS · 0 FAIL · 1 BLOCKED** (7 QR transfers via on-screen screenshots, decoded independently, SHA-256 verified, replicas converge, offline restart with 0 network responses). See `docs/verification/PROOF-REPORT.md`.

Verdict unchanged: **CONDITIONAL GO**. Test B (real cameras) remains **BLOCKED**.
