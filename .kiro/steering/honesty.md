---
inclusion: always
---

# Honesty steering

Rules for what may be claimed in code, documentation, tests, and UI text.

## Kill test results

- Only values from an actually executed test run appear in `docs/kill-test/RESULTS.md`.
- Rows with no real measurement are written as **BLOCKED** with the reason (no device, test not run, etc.).
- **BLOCKED is not PASSED.** A row cannot change from BLOCKED to PASSED without a real run recorded.

## Test results in the build log

- Paste real output counts: `passed X, failed Y, skipped Z`.
- Do not write "tests pass" without running the tests in the current session.
- Do not omit failures.

## Fake progress

- No timed animations standing in for real work.
- No progress bar that fills on a timer.
- No "Synced successfully" unless the hash check actually passed.
- No `state = other.state` shortcut that copies state directly between replicas.

## Performance claims

- Do not state throughput, frame rate, or transfer time values that were not measured.
- Measurements from other projects (AirQR's ~8 KB/s claim) are attributed and labelled as their claim.

## Placeholder functions

- A function that is intentionally incomplete must be annotated with `// TODO(opus):` and a description of what is missing.
- A stubbed function that returns a hardcoded value must not be called complete or tested as if it were real.

## Attribution

- Keep the distinction between Fable's planning, Kiro's implementation, and Opus's future work visible in `docs/BUILD_LOG.md` and the handoff documents.
