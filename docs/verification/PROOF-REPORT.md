# Pocket Ferry Kit — Verification Proof (after the RFC 9285 fix)

*2026-11-21. Code under test: the RFC 9285 / frame-protocol-v2 change on top of commit `5085a67`. Environment: Windows 11 x64, Node v24.11.0, Vitest 2.1.9, playwright-core 1.65.1, Microsoft Edge 158 (headless). This file and `samples/` are the **sanitised public summary**; the complete raw evidence (two runs, ≈1.7 GB including Playwright traces and videos) is kept by the maintainer outside the repository.*

## Verdicts

| # | Check | Kind of evidence | Result |
|---|---|---|---|
| 1 | Automated tests | Automated, Node — no browser, no camera | **PASS — 179/179, 13 files, exit 0** (`samples/unit-tests/`) |
| 2 | RFC 9285 conformance | Automated: official RFC vectors + an independent reference codec written from the RFC (500 random cross-checks) | **PASS** (`packages/ferry-transport-qr/src/__tests__/protocol-v2.test.ts`) |
| 3 | Old frames still readable | Automated, using **real v1 QR frames captured from the screen before the fix** | **PASS** — new build reconstructs them exactly (fixture `__tests__/fixtures/legacy-v1-frames.json`) |
| 4 | Newer protocol handled explicitly | Automated + UI | **PASS** — rejected with code `newer-protocol`, counted, shown as "update this device"; a valid session still completes |
| 5 | Kill Test A pixel measurements | Automated (synthetic raster, ideal pixels) | **PASS** — all fixtures byte-exact at 0/20/40 % loss; sizes unchanged (`samples/build/measure-transport-output.txt`) |
| 6 | Browser E2E suite (fresh browser, video + trace per context) | Browser automation, real build, **no camera** | **PASS — 25 PASS · 0 FAIL · 1 BLOCKED, exit 0** (`samples/e2e/`) |
| 7 | Two isolated profiles: QR transfer via on-screen screenshots, **independent decode outside the app**, SHA-256 integrity | Browser automation (two Edge processes, two profile folders) | **PASS** — 7 transfers; session id equal in sender UI, independent decoder and receiver history every time |
| 8 | Concurrent Tool Library double-lend → conflict on both → explicit decision → convergence | Same | **PASS** — both logs 9 events, identical SHA-256; both show "Laser level → On loan to Li" |
| 9 | Field Notes on the same path; different-field edits merge | Same | **PASS** — both logs 3 events, identical SHA-256 |
| 10 | Both profiles restarted offline (network cut before first request) | Same | **PASS** — 16 responses from the service worker, **0 from the network**, logs unchanged |
| 11 | Physical camera / real phones (Kill Test B) | — | **BLOCKED** — not performed. A built-in laptop webcam exists but no QR was presented to it; no phone available. |

**Not claimed:** camera optics, phone browsers (Safari/iOS, Android), airplane mode on a device, PWA install, battery or performance. Browser results above use either PNG images of the QR (screen screenshots or canvas pixels) or a simulated camera stream (E15). They are not camera evidence.

## Frame protocol change (wire format)

| | v1 (before) | v2 (now written) |
|---|---|---|
| Protocol byte | `0x01` | `0x02` |
| Base45 text | non-standard (most-significant digit first) | **RFC 9285** |
| Frame text starts with | `05W` / `05X` | `IB0` (data) / `JB0` (static) |
| Read by this build | **yes** (legacy) | yes |
| Readable by a standard RFC 9285 decoder | **0 / 3** sample frames | **170 / 170** captured frames |

Bundle format, envelope and session ids are unchanged, so a payload sent partly as v1 and partly as v2 frames still completes (tested). Builds made before this change read v2 frames as unreadable; they were never released.

## Proof numbers (run 2)

| # | Transfer | Frames | Events | Session (sender UI = independent decode = receiver) | SHA-256 prefix = session | Receiver |
|---|---|---|---|---|---|---|
| 1 | Tool Library A→B | 3 | 6 | `853391c397b75989` ✔ | ✔ | 6 new changes |
| 2 | conflict A→B | 3 | 7 | `b348474356457b55` ✔ | ✔ | 1 new · 6 already here · **1 conflict** |
| 3 | conflict B→A | 2 | 1 | `3da4cc93ab35656c` ✔ | ✔ | 1 new · **1 conflict** |
| 4 | decision A→B | 2 | 1 | `9085f7bb79ba5298` ✔ | ✔ | 1 new · 0 conflicts |
| 5–7 | Field Notes ×3 | 2 each | 1 each | ✔ | ✔ | 1 new change each |

170 on-screen screenshots decoded independently, **0 failures**, all v2.

## Honest notes

- **Verifier corrections, not app changes.** In verification run 1 (before the fix) two FAILs came from wrong expectations in the proof script (a hard-coded event count; comparing a device-relative "shared" badge). In run 2 the decoder's `rfc9285Readable` helper still accepted only protocol 1, so the per-transfer files report 0 readable. `samples/proof/rfc9285-check.json` is the corrected recount over the same PNGs: 170/170.
- **One Kiro test line changed**: `pipeline.property.test.ts` asserted that senders write protocol 1; it now expects 2, with a comment. All other Kiro tests are unchanged and pass. The legacy `PROTOCOL_BYTE` constant (0x01) is kept.
- **Sanitisation** (`scripts/make-public-sample.mjs`) replaced only the absolute repository/workspace/home paths, the user name, the webcam model and the OS build string, and refuses to write a file that still contains a private marker.

## Reproduce

```powershell
npm install
npm run site
node scripts/serve-site.mjs 4173
npx vitest run --reporter=verbose
node --import ./docs/verification/scripts/record-e2e.mjs scripts/e2e.mjs
node docs/verification/scripts/proof-two-profiles.mjs
node docs/verification/scripts/decode-qr-png.mjs docs/verification/samples/qr-frames-v2/screen-001.png
```
Run the server in its own terminal. Requires Microsoft Edge (or set `PFK_BROWSER_CHANNEL=chrome`) and Python with Pillow. To check the sample files: `cd docs/verification/samples && sha256sum -c SHA256SUMS.txt`.

## Physical camera test (still BLOCKED) — steps for a person
Open the app over HTTPS (or `http://localhost` on the same laptop). Device A: Send → Show QR. Device B (phone, or the laptop webcam pointed at a second screen): Receive → Start camera. Record success, seconds, distance, lighting and the session id in both Transfer Details; repeat 10× per browser and profile (`docs/FINAL-AUDIT.md`).
