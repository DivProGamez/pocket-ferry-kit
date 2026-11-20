# Prior Art and Feasibility

*Checked 2026-11-13. Labels: **[V]** read from the primary source today · **[S]** secondary source only · **[U]** unverified / from memory.*

## Hackathon rules

`https://kiroween.devpost.com/rules` returned **HTTP 403 (bot check)** to both fetch and browser, so the official text was **not read**. Everything below is [S] (search snippets of the Devpost page and a third-party guide dated 10 Nov 2026) and must be re-checked by a human:

- Deadline Fri 4 Dec 2026, 2:00 PM Pacific. New projects only, built 30 Oct–4 Dec 2026.
- Skeleton Crew: a reusable template proven by two distinct applications; **two separate repo folders**.
- Public GitHub repo with an OSI licence, `/.kiro` at the root and not git-ignored, working URL live through 29 Jan 2027, public YouTube video under 3 minutes, write-up of Kiro usage.
- Judging: five criteria at 20% each (impact, implementation, design, innovation, presentation).

## Prior art (none of this is ours)

| Project | What it is | Evidence | Relevance |
|---|---|---|---|
| **AirQR** (Thunzyy) | Air-gapped *file* transfer via looping animated QR; RaptorQ fountain code; Rust→WASM core, React/Vite web app, Flutter apps; MIT | [V] repo page: 4 commits, 1 star. Author states ~8 KB/s on an iPhone 12 — **their claim, not reproduced by us** | Closest competitor for transport. Moves files, not app state; no conflicts. |
| **Blockchain Commons UR / animated QR** | Interoperable multipart spec: CBOR payloads, Luby-transform fountain parts; used by air-gapped wallets | [V] page. States QR max 2,953 bytes binary and that practical capacity is lower | Proves the technique in production; a standard we could adopt. |
| **qifi-dev/qrs** | Stream data through QR sequences with LT codes; MIT, ~1.7k stars | [V] README warns "camera scanning may still miss frames" | Source of our fountain library. |
| **Automerge** | JSON CRDT with change DAG | [V] docs: concurrent writes to one property pick a deterministic winner by op ID (counter, then actorId); losers kept and readable via `getConflicts(doc, prop)`; **any later write clears the conflict** | See evaluation below. |

## Library evaluation (npm registry queried today) [V]

| Need | Choice | Version · licence | Notes |
|---|---|---|---|
| QR encode | `qr` (paulmillr) | 0.7.2 · MIT/Apache-2.0 | Zero deps, raw matrix output. Also has a pure-JS decoder (README: 57.5% on BoofCV vectors vs zxing-cpp 50–75%). |
| QR decode | `barcode-detector` → `zxing-wasm` | 3.2.3 → 3.1.6 · MIT | Barcode Detection API ponyfill. **WASM loads from jsDelivr by default** — must be self-hosted and precached. |
| Native decode | `BarcodeDetector` | — | MDN: experimental, limited availability, secure context. iOS Safari: not enabled by default [S]. Optional fast path only. |
| Fountain | `luby-transform` | 0.3.0 (2026-10-20) · MIT | Depends on `pako`; compresses by default; per-block checksum. Young (6 releases). |
| Fountain alt. | `@ngraveio/bc-ur` | 1.1.13 (2024-04) · MIT | UR-standard. npm `latest` is older than the API the GitHub README documents, and has Node-style deps. Backup only. |
| Storage | `idb` | 8.0.4 · ISC | Thin IndexedDB wrapper. |
| PWA | `vite-plugin-pwa` | 2.0.0 · MIT | Workbox precache. |
| Tests | `fast-check` | 4.10.2 · MIT | Property tests. |

Rejected: `jsqr` (no feature releases in years [U]), `qr-scanner` (last publish 2022).

## CRDT library or custom core?

Evaluated Automerge 3.5.0, Yjs 13.6.33, Loro 1.17.1 (all MIT, maintained).

**Decision: do not adopt a CRDT library; build a deliberately tiny event log.** Reasons:

1. **Conflict lifetime.** Automerge clears a conflict on the next write to that property. We require conflicts to stay open until an explicit resolution event exists.
2. **Cross-record invariants.** "One tool, one open loan" spans two different loan records. No CRDT library detects that; we would still write causal conflict rules on top.
3. **One-way medium.** Library sync protocols are interactive. QR needs "hello, then one delta", which a version vector gives directly.
4. **What remains is small.** Set union of immutable events, vector comparison, and a pure fold. No text merging, no tombstone GC, no novel algorithm.

Trade-off accepted: we own the correctness proof, so Kill Test C (property tests) gates everything. If C cannot be made green quickly, the fallback is Automerge as the change store with our conflict layer on top.

## Feasibility assessment

- **Core** — high confidence; standard techniques, fully testable without hardware.
- **QR pipeline in software** — high confidence; all pieces exist and are maintained.
- **Real camera throughput** — **unknown until measured.** We have zero measurements of our own.
- **Binary safety** — decoders and `BarcodeDetector.rawValue` return strings, so frames must be text-safe (Base45 in alphanumeric mode, or Base64). Raw bytes are not assumed safe.

## Assumptions to confirm

- [U] `canvas.captureStream()` can feed the simulated camera in Chrome, Firefox and Safari.
- [U] Camera access works inside an installed iOS home-screen web app.
- [U] Safari may evict storage for sites unused for 7 days unless installed.
- [U] Typical sync deltas are 1–20 KB after compression.
- [U] The rules permit non-Kiro tools for planning and review if disclosed.
