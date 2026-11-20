# Kill Test Results

*Created 2026-11-20. Per BUILD_LOG.md rules: only measured values recorded here. BLOCKED for missing data.*

## Test A — Transport correctness (automated)

**Status: PARTIAL — text-level pipeline tested; pixel-level QR encode/decode NOT yet tested.**

The pipeline tested in Spec 1 is:

```
bytes → fountain encode → frame text → fountain decode → bytes
```

The full Kill Test A pipeline (`→ real QR encode → rasterise → real QR decode →`) requires the real `qr` library and `zxing-wasm` WASM loading, which are stubbed in Spec 1. See OPUS-HANDOFF.md.

| Property | Status | Notes |
|----------|--------|-------|
| A1 Exactness (text-level) | PASS — 20 runs | Arbitrary payloads reconstruct byte-exactly |
| A2 Loss, duplication, reorder | PASS — 20 runs | 0–40% drop, shuffles, duplicates |
| A3 No false recovery | PASS | Zero-frame and insufficient-block cases |
| A4 Hostile input | PASS — 50 runs | Garbage, truncated frames, wrong session do not crash |
| A5 Encoding | PASS — 50 runs | Base45 and Base64 frame texts round-trip |
| A1–A5 pixel-level | BLOCKED | Real QR encode/decode not implemented in Spec 1 |

**Measurements:** BLOCKED — no profiled runs. Values TBD after Spec 3 implementation.

| Fixture | Compressed bytes | Bytes/frame | QR version | Source blocks | Frames at 0% loss | Frames at 20% | Frames at 40% |
|---------|-----------------|-------------|------------|--------------|-------------------|----------------|----------------|
| S       | BLOCKED         | BLOCKED     | BLOCKED    | BLOCKED      | BLOCKED           | BLOCKED        | BLOCKED        |
| M       | BLOCKED         | BLOCKED     | BLOCKED    | BLOCKED      | BLOCKED           | BLOCKED        | BLOCKED        |
| L       | BLOCKED         | BLOCKED     | BLOCKED    | BLOCKED      | BLOCKED           | BLOCKED        | BLOCKED        |
| R-M     | BLOCKED         | BLOCKED     | BLOCKED    | BLOCKED      | BLOCKED           | BLOCKED        | BLOCKED        |

## Test B — Cross-browser camera transfer

**Status: BLOCKED — no hardware tested.**

| Sender → receiver | Browser | Fixture | Profile | Success /10 | Median time | Notes |
|-------------------|---------|---------|---------|-------------|-------------|-------|
| Laptop → Android  | BLOCKED | —       | —       | BLOCKED     | BLOCKED     | No device |
| Laptop → iPhone   | BLOCKED | —       | —       | BLOCKED     | BLOCKED     | No device |

## Test C — Distributed convergence (automated)

**Status: PASS — all 8 properties pass.**

Command: `node_modules\.bin\vitest.cmd run --reporter=verbose`  
Run: 2026-11-20T16:13:09

| Property | Runs | Status |
|----------|------|--------|
| C1 Idempotence | 50 | PASS |
| C2 Order independence | 50 | PASS |
| C3 Convergence | 50 | PASS |
| C4 Causal gating | 2 direct + 30 property | PASS |
| C5 Concurrency exactness | 2 | PASS |
| C6 Conflict durability | 2 | PASS |
| C7 Persistence (memory analogue) | 50 | PASS |
| C8 Fork detection | 2 | PASS |

Note: C7 is tested as a MemoryLog snapshot-restore analogue. Full IndexedDB persistence is Spec 2.

## Test D — Offline shell

**Status: BLOCKED — application shells not built yet; Playwright not set up.**

---

## Overall Kill Test decision

**BLOCKED — cannot issue GO/CONDITIONAL-GO/NO-GO.**

- Test A (automated, text-level): PASS
- Test A (pixel-level QR): BLOCKED (Spec 3)
- Test B (hardware): BLOCKED (no devices / Spec 3)
- Test C (automated): PASS
- Test D (Playwright): BLOCKED (Spec 7)

Proceed to Spec 2 (Sync Core) on the basis that C properties are green. A and B require Spec 3 completion and real hardware for a final GO decision.

---

## Update — Opus run, 2026-11-20 (appended; Kiro's content above is unchanged)

The pixel-level Test A, IndexedDB persistence for C7, and the automated part of Test D were implemented and run by Claude Opus. Results, measurements and the CONDITIONAL GO verdict are in [`docs/KILL_TEST_RESULTS.md`](../KILL_TEST_RESULTS.md). Raw data: [`A-pixel-measurements.json`](A-pixel-measurements.json). Test B (real phones) remains BLOCKED.
