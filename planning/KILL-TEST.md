# Kill Test

*First implementation milestone. Purpose: find out whether the signature demo can work before spending credits on anything else. Results go in `docs/kill-test/RESULTS.md` (created by Kiro). Every number there must come from a recorded run. No estimates, no invented results.*

## Fixtures

Deterministic, generated from a seeded PRNG and committed.

| Name | Size (uncompressed) | Content | Role |
|---|---|---|---|
| S | ~200 B | hello message | single-frame path |
| M | ~4 KB | ~20 realistic events | **signature demo size** |
| L | ~32 KB | ~150 realistic events | first sync of a used device |
| XL | ~128 KB | large log | stress, informational only |
| R-M, R-L | 4 KB, 32 KB | incompressible random bytes | worst case for compression |

## Test A — Transport correctness (automated)

Pipeline under test: bytes → compress → fountain → frame text → **real QR encode → rasterise to pixels → real QR decode** → fountain decode → bytes. No shortcut from frame text to receiver.

Property checks (fast-check):

- **A1 Exactness.** For any payload and any sequence of delivered frames, the receiver either reports *incomplete* or returns bytes identical to the input. It never completes with different bytes.
- **A2 Loss, duplication, reordering.** With random drop rates up to 60%, repeats and shuffles, the receiver completes once it has been fed enough fresh fountain frames. A generous cap acts as a test timeout; the observed distribution is recorded, not the cap.
- **A3 No false recovery.** With fewer independent blocks than needed, the receiver must stay incomplete.
- **A4 Hostile input.** Garbage text, truncated frames, frames from another session, wrong protocol byte and oversized declared lengths are rejected without crashing or stalling a valid session.
- **A5 Encoding.** Base45 and Base64 frames round-trip; both QR decoders return the exact frame text.

Measure per fixture and profile: compressed bytes, bytes per frame, QR version, source block count, frames needed at 0/20/40% loss, encode and decode time per frame.

Also run once in a real browser (Playwright): canvas → `captureStream()` → `<video>` → decode. This is the simulated-demo path.

## Test B — Cross-browser camera transfer (manual, real hardware)

HTTPS test page on GitHub Pages. Ten attempts per cell. Record lighting, distance and screen brightness.

| Sender → receiver | Browser + exact version | Fixture | Profile | Success /10 | Median time | Notes |
|---|---|---|---|---|---|---|
| Laptop screen → Android Chrome | | S, M, L | Fast, Careful | | | |
| Laptop screen → iPhone Safari | | S, M, L | Fast, Careful | | | |
| Phone screen → laptop webcam | | S, M | Careful | | | |
| Phone → phone | | M | Fast | | | |

Also record what happens for: permission denied, permission dismissed, camera in use by another app, insecure (HTTP) origin, installed PWA mode.

Rules: a row with no device is **BLOCKED**, never PASSED. Success means the SHA-256 of the received bytes equals the fixture's. Report raw counts and times as measured.

## Test C — Distributed convergence (automated)

Three replicas with independent in-memory IndexedDB instances and a minimal lending reducer. fast-check generates random schedules of: local commits, exports, imports, dropped bundles, stale bundles delivered late, duplicate deliveries, single events delivered out of order, database close/reopen.

- **C1 Idempotence.** Importing a bundle twice equals importing it once.
- **C2 Order independence.** Any delivery order of the same bundles yields the same event set and deep-equal state.
- **C3 Convergence.** After full exchange, all three replicas have equal vectors, event sets, states and conflict lists.
- **C4 Causal gating.** No event is applied before its dependencies; the advertised vector never skips a gap; pending events drain when the gap fills.
- **C5 Concurrency exactness.** The kit's concurrent/before answer matches the generator's ground truth of who had seen what.
- **C6 Conflict durability.** A concurrent double-lend is open on every replica after convergence, stays open across further unrelated events, closes only after a resolution event that causally covers both loans, and reopens if a third concurrent loan arrives.
- **C7 Persistence.** Closing and reopening storage at any point changes nothing.
- **C8 Fork detection.** Same id with different content is quarantined and reported.

## Test D — Offline reality

Automated (Playwright, Chromium): load both app shells online; wait for the service worker; go offline; reload — the app still loads; make edits in two replicas; transfer through the simulated camera; reload; data persists. Assert zero network requests succeed during the offline phase.

Manual: repeat on one real phone in airplane mode with a real camera transfer. BLOCKED if no device.

The kill test may use placeholder pages. It does not need the final apps.

## Decision rules

Thresholds follow from one question: *can the presenter and a judge complete the signature sync reliably?* The time budget below is a demo-usability judgement, not a physical limit.

**GO** — all of:
- A and C fully green.
- B: fixture M completes byte-exact in at least 9 of 10 attempts on **both** an Android Chrome phone and an iPhone Safari phone, in one fixed profile, each within about 30 seconds.
- D green in automation and on one real phone.

**CONDITIONAL GO** — A and C green, and any of:
- B passes on only one phone platform, or only for S and M, or only in Careful profile, or only after switching decoder or chunking fallback.
- A physical device row is BLOCKED.

Proceed, but narrow every public claim to what was measured and list the gap in the README and submission.

**NO-GO** — any of:
- A1 or A3 fails and cannot be fixed by swapping the fountain library for plain looping chunks.
- C2, C3 or C6 fails and is not fixed within one working day.
- B fails for fixture M on every available real device after trying the Careful profile, the alternate decoder and plain chunks.

## STOP conditions (halt and report to the human)

- Any silently wrong reconstruction or accepted hash mismatch.
- Any state divergence between replicas holding the same events.
- Kill test not green by **20 Nov 2026**.
- A fallback would change the product (for example, dropping camera transfer). Report it; do not redesign silently.
- Kiro credits for this milestone exceed the budget the builder sets beforehand.
