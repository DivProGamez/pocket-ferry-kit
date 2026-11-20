# Spec 01 — Kill Test: Requirements

*Created by Kiro IDE, 2026-11-20. Source of truth: `planning/KILL-TEST.md`.*

## Goal

Determine whether the core technical bets are viable before spending effort on the full application. The kill test answers two questions in automated tests and one in manual hardware tests:

1. Can the QR transport pipeline reliably reconstruct byte-exact payloads using real QR encode and decode?
2. Can three in-memory replicas converge deterministically, with correct causal gating and conflict semantics?
3. (Manual, not Kiro's milestone) Can real phones scan animated QR at demo-worthy speed and reliability?

## Fixtures

Deterministic fixtures generated from a seeded PRNG and committed to `packages/ferry-core/src/__fixtures__/`.

| ID | Approx. uncompressed size | Content | Role |
|----|--------------------------|---------|------|
| S  | ~200 B  | Synthetic hello message | Single-frame path |
| M  | ~4 KB   | ~20 realistic events    | **Signature demo size** |
| L  | ~32 KB  | ~150 realistic events   | First sync of a used device |
| XL | ~128 KB | Large log               | Stress / informational |
| R-M | ~4 KB  | Incompressible random bytes | Worst-case compression |
| R-L | ~32 KB | Incompressible random bytes | Worst-case compression |

## Test A — Transport correctness (automated, `packages/ferry-transport-qr`)

The pipeline under test runs the full chain:

```
bytes → compress → fountain blocks → frame text → real QR encode → rasterise to pixels → real QR decode → fountain decode → bytes
```

No shortcut from frame text to receiver is permitted.

### Acceptance criteria

| ID | Criterion |
|----|-----------|
| A1 | For any payload and any sequence of delivered frames, the receiver either reports *incomplete* or returns bytes identical to the input. It never completes with different bytes. |
| A2 | With random drop rates up to 60%, repeats and shuffles, the receiver eventually completes once it has received enough independent fountain blocks. |
| A3 | With fewer independent blocks than needed, the receiver stays incomplete — it never reports a false recovery. |
| A4 | Garbage text, truncated frames, frames from another session, wrong protocol byte, and oversized declared lengths are rejected without crashing or corrupting a valid session. |
| A5 | Base45 and Base64 frames round-trip through both the pure-JS and WASM decoders and return the exact frame text. |

### Measurements to record (not acceptance criteria for this milestone)

- Compressed bytes per fixture
- Bytes per QR frame, QR version, source block count
- Frames needed at 0 / 20 / 40% loss per fixture and profile
- Encode and decode time per frame

## Test B — Cross-browser camera transfer (manual hardware, NOT this milestone)

BLOCKED until real hardware is available. See `planning/KILL-TEST.md` section B for the test matrix.

## Test C — Distributed convergence (automated, `packages/ferry-core`)

Three replicas with independent in-memory IndexedDB instances and a minimal lending reducer.

### Acceptance criteria

| ID | Criterion |
|----|-----------|
| C1 | Importing a bundle twice equals importing it once (idempotence). |
| C2 | Any delivery order of the same bundles yields the same event set and deep-equal state (order independence). |
| C3 | After full exchange, all three replicas have equal version vectors, event sets, states, and conflict lists (convergence). |
| C4 | No event is applied before its causal dependencies arrive; the advertised vector never skips a gap; pending events drain when the gap fills. |
| C5 | The kit's concurrent/before determination matches the generator's ground truth of who had seen what at event creation time. |
| C6 | A concurrent double-lend is open on every replica after convergence, stays open across further unrelated events, closes only after a resolution event whose causal past covers both loans, and reopens if a new concurrent loan arrives. |
| C7 | Closing and reopening storage at any point produces identical state (persistence). |
| C8 | An event with an existing replica+seq but different content is quarantined and reported as a fork, never applied. |

## Test D — Offline shell (automated, Playwright Chromium)

| ID | Criterion |
|----|-----------|
| D1 | Both app shells load after service worker caches them. |
| D2 | After going offline, reload succeeds. |
| D3 | Edits made offline persist through reload. |
| D4 | Zero external network requests succeed during the offline phase. |

Manual: repeat on one real phone in airplane mode. BLOCKED if no device.

## Decision rules

**GO** — A and C fully green, B green on Android Chrome and iPhone Safari for fixture M in one fixed profile, D green in automation and on one real phone.

**CONDITIONAL GO** — A and C green, B passes on only one phone platform or only for S and M.

**NO-GO** — A1 or A3 fails and cannot be fixed; or C2, C3, or C6 fails and is not fixed within one working day; or B fails for fixture M on every available device after trying Careful profile, alternate decoder, and plain chunks.

## STOP conditions

- Any silently wrong reconstruction or accepted hash mismatch.
- Any state divergence between replicas holding the same events.
- Kill test not fully green by 2026-11-20 (today is Kiro's milestone deadline).
- A fallback that changes the product without human approval.
