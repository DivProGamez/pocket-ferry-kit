# Pocket Ferry Kit

> **Offline Sync. One QR Ferry at a Time.** Carry your changes across the dead zone.

Offline-first synchronization toolkit using QR transport, shared event histories, and explicit conflict resolution across two applications. **No cloud sync server is involved in a transfer:** one device shows animated QR codes, the other decodes them.

**Skeleton Crew structure — one kit, two apps:**

```
packages/ferry-core/           shared event log, version vectors, conflicts, IndexedDB storage
packages/ferry-transport-qr/   bytes ⇄ Base45 QR frames ⇄ pixels, SHA-256 integrity
packages/ferry-ui/             shared dual-theme UI: send/receive, scanner, history, conflicts
apps/tool-library/             App 1 — workshop tool lending (double-lends become conflicts)
apps/field-notes/              App 2 — field observations (same-field edits ask, others merge)
.kiro/                         Kiro specs, steering and hooks (genuine, kept at the root)
```

A reusable foundation for offline-first web apps that exchange structured changes **through screens and cameras**. Two volunteers with no network can edit independently, hold one screen up to the other's camera, and end with the same data — including an honest list of any conflicts that only a human can settle.

**Kiroween 2026 — Skeleton Crew category.** Two genuine sample apps share one kit:

| Package / App | Purpose |
|---|---|
| `packages/ferry-core` | Append-only event log, version vectors, causal gating, fold, derived conflicts + explicit resolutions, `createFerry` replica API, IndexedDB storage |
| `packages/ferry-transport-qr` | Bytes ⇄ compressed envelope ⇄ animated QR frames ⇄ pixels (real `qr` encode/decode), SHA-256 integrity |
| `packages/ferry-ui` | One dual-theme (Neon Maritime dark / Coastal light) component system: app shell, send/receive flows, scanner, history, status, settings, conflicts, two-device demo |
| `apps/tool-library` | Workshop tool lending — double-lends while apart become explicit conflicts |
| `apps/field-notes` | Field observations — different-field edits merge, same-field edits ask |

## Status — CONDITIONAL GO

Kill Tests A (transport, real QR pixels) and C (convergence) are green; D (offline) is green in automation; **B (real phone cameras) has not been run** and is BLOCKED. See [`docs/KILL_TEST_RESULTS.md`](docs/KILL_TEST_RESULTS.md) and [`docs/FINAL-AUDIT.md`](docs/FINAL-AUDIT.md).

Recorded on 2026-11-20/21 (not re-run for this publication) on Windows 11, Node 24.11, Edge 158: **179 unit/property tests**, **25/25 browser E2E checks** (two isolated profiles exchanging real QR frames, offline reload, camera states, both themes), typecheck and lint clean.

## Run it

```bash
npm install
npm test                 # 179 tests (Vitest)
npm run typecheck
npm run lint

npm run dev:tools        # Tool Library dev server  → http://localhost:5173
npm run dev:notes        # Field Notes dev server   → http://localhost:5174

npm run site             # production build of both apps → site/ (launcher + /tool-library/ + /field-notes/)
npm run serve            # serve site/ at http://localhost:4173 (secure context: camera + offline work)
npm run e2e              # browser acceptance run against :4173 (uses installed Edge; PFK_BROWSER_CHANNEL=chrome for Chrome)
npm run measure          # Kill Test A measurements (real QR encode → pixels → decode)
```

Offline copy and the service worker are active only in the production build (`npm run site` + `npm run serve`, or a deployment).

### Camera requirements

- The camera needs a **secure context**: `https://…` or `http://localhost`. A phone opening your laptop's LAN IP over plain `http://` cannot use the camera — deploy to HTTPS (below) or use *Receive → From images / From file*.
- The camera starts only when you press **Start camera**. Frames are decoded on the device; nothing is recorded or uploaded.
- Decoder: bundled pure-JS (`qr/decode.js`), so scanning works offline on every browser; the browser's own `BarcodeDetector` can be enabled in Settings where available.

## Deploy (static HTTPS, e.g. GitHub Pages)

1. `npm run site`
2. Publish the **contents of `site/`** (it contains `.nojekyll`) — e.g. push them to a `gh-pages` branch, or use a Pages workflow that uploads `site/` as the artifact.
3. Open `https://<you>.github.io/<repo>/` → choose an app. Both apps share the origin (so they share the appearance setting) but keep separate databases.

No deployment was performed from this environment (no credentials); no public URL is claimed.

## How it works

- **No CRDT library.** Immutable events with per-event version vectors; state = pure fold in a deterministic order; imports are idempotent set unions, validated whole and written in one IndexedDB transaction.
- **Conflicts are derived and stay open** until a `ferry/resolve` event that causally covers every conflicting event — and two different concurrent decisions are themselves a conflict. The apps phrase choices in their own words ("Sam has it", "use this value").
- **QR transport is a plugin.** The core emits/accepts `Uint8Array`; QR frames are RFC 9285 Base45 text (frame protocol v2; legacy v1 frames are still read) with a SHA-256 session id; files are an alternative transport.
- **Truthful UI.** Progress counts real decoded blocks; "received", "verified" and "applied" are separate milestones; a send is recorded as "receipt unconfirmed" because QR is one-way.

Architecture: [`planning/ARCHITECTURE.md`](planning/ARCHITECTURE.md). Design system: [`docs/design/DUAL-THEME-LANDSCAPE-DESIGN-SYSTEM.md`](docs/design/DUAL-THEME-LANDSCAPE-DESIGN-SYSTEM.md). Screen map: [`docs/design/SCREEN-IMPLEMENTATION-MAP.md`](docs/design/SCREEN-IMPLEMENTATION-MAP.md). Demo script: [`docs/DEMO-VIDEO-HANDOFF.md`](docs/DEMO-VIDEO-HANDOFF.md).

## Disclosed limitations

- **No encryption or signatures.** Anyone who sees the screen can read the frames; a crafted bundle could impersonate a device. Trust model: scan people standing next to you.
- Real-phone throughput and success rates are **not measured** (Kill Test B BLOCKED). Fast/Careful profile values are provisional.
- Chunked frames rather than a rateless fountain: large incompressible payloads at high loss need many frames. QR transfer warns above 64 KB and refuses above 256 KB (use a `.ferry` file).
- No backend, accounts, cloud sync or log compaction. Field Notes has no photos or location.

## Repository notes

- `.kiro/` holds Kiro's genuine specs, steering and hooks — keep it at the root.
- `Screen App/` keeps only the two written design specs (`DARK-UI-SPEC.md`, `LIGHT-UI-SPEC.md`). The 25 AI-generated reference mockup PNGs they describe are not published (rights unconfirmed, unused by the build); the maintainer keeps them privately. Real-app screenshots are in `docs/design/actual-screenshots/`.
- `site/`, `e2e-output/`, `node_modules/` and `dist/` are git-ignored build outputs.

## Attribution

Planning: Claude Code (Fable 5.2), 2026-11-13.
Initial implementation, specs, steering, hooks: Kiro IDE, 2026-11-20 — see [`docs/KIRO-IMPLEMENTATION-REPORT.md`](docs/KIRO-IMPLEMENTATION-REPORT.md).
Completion (persistence, real QR pipeline, dual-theme UI, both apps, offline shell, audit): Claude Opus 5.5, 2026-11-20 — see [`docs/OPUS-IMPLEMENTATION-REPORT.md`](docs/OPUS-IMPLEMENTATION-REPORT.md).
Human builder: real-device tests, deployment, submission.

## Licence

MIT — Copyright (c) 2026 DivProGamez. See [`LICENSE`](LICENSE). Bundled third-party packages keep their own licences (React MIT, Lucide ISC, Inter OFL-1.1, `qr` MIT/Apache-2.0).
