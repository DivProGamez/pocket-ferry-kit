# Kiro Handoff

*Planning document, 2026-11-13. Kiro owns requirements.md, design.md and tasks.md for every spec, created through its Full Spec workflow. The seeds below are inputs, not specs.*

## Ownership

| Who | Does |
|---|---|
| Claude Code (Fable 5.2) | These planning files only. No code. |
| Kiro IDE | All specs, implementation, tests, both apps, `.kiro/` content. |
| Claude Opus 5.5 | Review of existing work at the checkpoints below. |
| Human builder | Real-device tests, rules check, video, submission. |

Record every contribution in `docs/BUILD_LOG.md` as it happens.

## Before spec 1

Run `git init`, add an OSI licence, create a public GitHub repo, enable Pages. **Read the official rules in a browser** (they could not be fetched during planning) and correct anything in these files that differs.

## Sequence and target dates

| # | Spec | Target | Gate |
|---|---|---|---|
| 1 | Kill test | 17 Nov | GO decision per KILL-TEST.md; hard stop 20 Nov |
| 2 | Sync core | 21 Nov | Review A |
| 3 | Optical exchange and retry | 24 Nov | |
| 4 | Sync and conflict UI | 26 Nov | Review B |
| 5 | Tool Library | 28 Nov | |
| 6 | Field Notes | 30 Nov | Review C |
| 7 | Offline delivery and submission | 2 Dec | Submit 3 Dec |

## Spec seeds

**1 · Kill test.** Build the smallest harness that answers KILL-TEST.md: a QR byte pipeline (encode, rasterise, decode, fountain) with property tests A1–A5; a three-replica event-log prototype with properties C1–C8; an HTTPS test page for real-camera measurement; a placeholder offline check. Produce `docs/kill-test/RESULTS.md` with measured values only and BLOCKED for missing devices. Throwaway UI is fine; correct library choices are the deliverable.

**2 · Sync core (`ferry-core`).** Harden the prototype into the public API in ARCHITECTURE.md: event log with per-event version vectors, contiguous-prefix gating and pending store, deterministic fold by full replay, derived conflicts, resolution events with causal coverage, hello and bundle formats with versioning, fork detection, IndexedDB persistence with atomic import. No transport or DOM imports. Golden vectors for protocol v1.

**3 · Optical exchange (`ferry-transport-qr`).** Sender and receiver for byte payloads: compression with bounded inflate, fountain frames, text-safe encoding, session id and SHA-256 verification, Fast and Careful profiles from kill-test data, static single-frame path, self-hosted WASM decoder with pure-JS fallback, camera lifecycle and permission errors, simulated camera source. No knowledge of events.

**4 · Sync and conflict UI (`ferry-ui`).** Design tokens and themeable components from UX-DESIGN.md: status bar, sync wizard with real progress, import report, troubleshooting, conflict card and resolution dialog driven by app-supplied labels and choices, file fallback, two-replica demo shell with frame-loss control. Keyboard accessible.

**5 · Tool Library (`apps/tool-library`).** Tools, borrowers, loans. Events: tool added, borrower added, lent, returned. Rule: at most one open loan per tool; concurrent lends are a double-lend conflict resolved by naming who holds the tool, or nobody. Workshop theme. `/demo` route.

**6 · Field Notes (`apps/field-notes`).** Observations with species or category, quantity, notes, time, optional coarse location. Events: created, field edited, deleted. Different-field concurrent edits merge with a badge; same-field edits and edit-versus-delete are conflicts. Notebook theme. **Constraint: public kit API only; no changes under `packages/`.** If the kit truly lacks something, stop and report instead of patching it quietly.

**7 · Offline delivery and submission.** PWA precache for both apps including WASM, offline end-to-end test, Pages deployment, README with measured limits and disclosed non-goals, licence, Kiro usage write-up drawn from the build log, demo script.

## Suggested steering (`.kiro/steering/`)

- `product.md`, `tech.md`, `structure.md` — condensed from the planning files; pin library names and versions.
- `sync-correctness.md` — the four guarantees; wall-clock time never orders events; no semantic rejection at import; a conflict needs a covering resolution event.
- `honesty.md` — no fake progress, no direct state copy between replicas, no unmeasured performance claims, BLOCKED is not PASSED.

## Suggested hooks (only these three)

Use shell-command hooks so they cost no agent turns. Check Kiro's current hook file format before writing them.

1. **Core property tests** — on save under `packages/ferry-core/src/`, run only the core unit and property tests.
2. **Protocol compatibility** — on save of bundle, hello or frame format files, run the golden-vector test.
3. **App template validation** — on save under `apps/`, run a lint rule forbidding deep imports into kit internals; during spec 6, also fail if `git diff` shows changes under `packages/`.

No MCP servers are needed.

## Review checkpoints (Opus 5.5)

- **A, after spec 2:** causality and conflict semantics against ARCHITECTURE.md; hunt for a schedule the property tests miss.
- **B, after spec 4:** transport robustness, error handling, accessibility of sync and conflict flows.
- **C, after spec 6:** is Field Notes really distinct, and is the `packages/` diff empty? Audit README claims against RESULTS.md.

## Credit-saving instructions

- One spec at a time; keep each requirements file short; do not regenerate specs to rephrase them.
- Give Kiro the relevant planning file as context instead of re-explaining.
- Ask for targeted test runs; avoid whole-suite or Playwright runs inside agent loops.
- Do not let Kiro build design polish before the kill test passes.
- Prefer existing libraries over generated algorithms; reject scope additions not in a seed.
- If a task fails twice, stop and get a review instead of retrying.
