# Risks and Tests

*Planning document, 2026-11-13. Priority: P0 blocks the demo, P1 damages credibility, P2 is polish.*

## Failure modes

| # | Failure | Mitigation | Test | P |
|---|---|---|---|---|
| 1 | Real phone cannot decode animated frames reliably (moiré, focus, exposure, slow WASM on iOS) | Careful profile, larger modules, alternate decoder, plain chunks | Kill B | P0 |
| 2 | Reconstruction completes with wrong bytes | Block checksum plus full SHA-256 before import | Kill A1, A3 | P0 |
| 3 | Replicas with the same events show different state | Pure reducer, canonical sort, full replay | Kill C2, C3 | P0 |
| 4 | Conflict silently disappears or is auto-resolved | Derived conflicts; resolution must causally cover all events | Kill C6 | P0 |
| 5 | Decoder WASM fetched from CDN, breaks offline | Self-host and precache; test asserts no external requests | Kill D | P0 |
| 6 | Binary data corrupted by string-returning decoders | Text-safe frames only | Kill A5 | P0 |
| 7 | Sequence gap applied early or advertised as held | Contiguous-prefix vector, pending store | Kill C4 | P1 |
| 8 | Duplicate replica id (cloned profile, restored backup) | Content comparison on duplicate id; quarantine and warn | Kill C8 | P1 |
| 9 | Two tabs allocate the same `seq` | Allocation inside the write transaction | Integration, two pages | P1 |
| 10 | Semantically invalid event rejected on one replica only | Never reject on semantics; reducer flags anomaly | Property: fold total on any valid-shaped log | P1 |
| 11 | Schema mismatch between devices | Refuse newer bundles whole; upcast older events | Unit: version matrix | P1 |
| 12 | Interrupted scan leaves partial data | Atomic import after verification | Integration: abort mid-transfer | P1 |
| 13 | Storage evicted by the browser | `storage.persist()`, file backup, honest wording | Manual note | P2 |
| 14 | Oversized or hostile payload exhausts memory | Caps before allocation, bounded inflate | Kill A4 | P1 |
| 15 | Second app needs kit changes | Public-API-only imports; `packages/` diff check | Template validation | P1 |
| 16 | Schedule or credits run out | Kill test first; hard dates; narrow scope early | Review checkpoints | P0 |

## Test layers

- **Unit (Vitest):** version-vector comparison, canonical ordering, bundle encode/decode, frame header, Base45, validators, upcasters, each app's reducer and conflict rules.
- **Property (fast-check):** Kill A and C properties kept permanently in the suite; reducer totality; bundle and frame round-trips; "export for hello, then import" always leaves the receiver covering the sender's vector.
- **Golden vectors:** committed bundle and frame samples for protocol version 1. Any change that breaks them must bump the version.
- **Integration (Vitest with in-memory IndexedDB):** import transaction atomicity, pending drain, reopen.
- **End to end (Playwright):** two-replica demo page for each app — create conflict, sync through simulated camera, resolve, resync, reload offline. Keyboard-only pass through sync and resolution. Chromium is required; Firefox and WebKit if time allows.
- **Manual:** Kill B device matrix; airplane-mode run; screen-reader spot check of the conflict screen.

Keep the suites small and targeted. A full Playwright run happens at checkpoints, not on every change.

## Security and privacy risks

| Risk | Position |
|---|---|
| Shoulder-surfing: QR content readable by any camera in view | Accepted and disclosed. No confidentiality claim. |
| Forged bundle impersonating a replica | Accepted for the MVP and disclosed. Signatures are future work. |
| Script injection through scanned text | Text-only rendering, strict validation, CSP. Test with hostile strings. |
| Decompression or size bomb | Hard caps; test A4. |
| Location exposure in Field Notes | Optional, off by default, coarse rounding, shown in the sync report. |
| Borrower names are personal data | Stored locally only; README says so; demo uses invented names. |
| Supply chain | Few dependencies, pinned versions, lockfile committed. |

## Mitigation priority

1. Run Kill B on real phones as early as possible; it is the only risk that cannot be retired in software.
2. Lock conflict semantics with C6 before any UI exists.
3. Self-host the decoder WASM from day one.
4. Freeze protocol version 1 with golden vectors before building apps.
5. Submit a day early.
