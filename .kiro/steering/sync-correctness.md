---
inclusion: always
---

# Sync correctness steering

These are invariants. Any implementation that violates them must be fixed before proceeding, regardless of cost.

## The four guarantees

### 1. Log convergence

Replicas that have exchanged all bundles hold the same event set. Set union of immutable events: idempotent, commutative. Importing the same bundle twice is the same as importing it once.

### 2. State convergence

`state = fold(reducer, sort(events))` where the sort is deterministic: `(lam ASC, replica ASC, seq ASC)`. Every replica with the same event set produces deep-equal state. The sort is applied on every replica and is never influenced by arrival order.

### 3. Business conflicts are derived, not injected

The reducer does **not** pick a winner when it detects a conflict. It materialises the entity as *conflicted* with all candidate events. A `ConflictRule` inspects the causal history and emits `Conflict` values. These are recomputed on every fold.

### 4. Explicit resolution only

A conflict is closed **only** by a `ferry/resolve` event whose causal past covers every conflicting event. If a new concurrent event arrives that also conflicts, the conflict reopens. Two concurrent resolution events are themselves a new conflict.

## Wall-clock time

`event.at` is a display hint. It is **never** used for ordering, causality, or conflict detection. Using `at` for any ordering decision is a correctness bug.

## No semantic rejection at import

An event that is structurally valid is **never rejected** on import because its payload is semantically odd (e.g. a loan for an unknown tool). The reducer handles it deterministically. Semantic rejection would break convergence.

## Contiguous-prefix vector

An event from `(replica R, seq S)` is applied only when:
1. `S === localVV[R] + 1` (or `localVV[R]` is undefined and `S === 1`).
2. All entries in `event.vv` are covered by the local version vector.

The advertised vector reports only the contiguous prefix. A gap in the sequence is never skipped.

## Fork detection

If two events share the same `(replica, seq)` but have different content, the bundle is quarantined. The existing event is never replaced. The error is surfaced visibly; nothing is silently discarded.

## Atomic import

A bundle is applied only after full reconstruction, structural validation, and SHA-256 integrity check, in one atomic operation. An interrupted receive leaves no partial state.
