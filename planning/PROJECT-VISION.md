# Pocket Ferry Kit — Project Vision

*Planning document. Written 2026-11-13 by Claude Code (Fable 5.2). No application code exists yet.*

## Product

Pocket Ferry Kit is a reusable foundation for offline-first web apps whose devices exchange structured changes **through screens and cameras**. Once an app is cached, two people can edit independently with no network, hold one screen up to the other's camera, and end with the same data — including an honest list of any conflicts that only a human can settle.

Tagline: *carry your changes across the dead zone.*

## User stories

1. As a volunteer in a shed with no signal, I record a tool loan and it is saved on my device immediately.
2. As a second volunteer, I record loans on my own device at the same time.
3. When we meet, we scan each other's screens and each device receives exactly the changes it was missing.
4. If we both lent the same drill, both records survive and the drill is shown as **in conflict**, not as "fine".
5. One of us resolves it explicitly; the resolution travels to other devices like any other change.
6. As a developer, I describe a new domain (events, rules, conflicts) and get sync, storage and conflict UI from the kit.

## Category fit: Skeleton Crew

The skeleton is three packages (`ferry-core`, `ferry-transport-qr`, `ferry-ui`). Two distinct apps are built on its public API, each in its own folder:

| | `apps/tool-library` | `apps/field-notes` |
|---|---|---|
| Domain | tools, borrowers, loans | observations, species, counts, notes |
| Core rule | a physical tool has at most one open loan | fields are edited independently |
| Conflict shape | exclusive-resource violation (double-lend) | same-field concurrent edit; edit vs delete |
| Resolution | decide who actually holds the tool | pick or merge field values |

Field Notes is built by Kiro from a short spec **without changing the kit**; a diff check on `packages/` is the evidence.

## Differentiation (stated honestly)

Animated-QR transfer, fountain codes and offline-first replication are all established prior art (see PRIOR-ART-AND-FEASIBILITY.md). We do not claim to have invented any of them. What this project contributes:

- A **transport-independent application framework**: the core emits and accepts opaque byte bundles; QR is one transport, file export another.
- **Business-level conflicts as first-class data**: conflicts are derived from causal history, stay open until a recorded resolution event covers them, and reopen if new concurrent evidence arrives.
- **Two apps from concise specs** on one unmodified kit.

## MVP

- Local event log in IndexedDB, deterministic state rebuild.
- Hello → bundle exchange over animated QR; file import/export fallback, clearly labelled.
- Real-camera scanning plus a one-laptop two-replica demo whose bytes pass through the real QR encoder and decoder.
- Conflict list and resolution screen.
- Installable PWA shell for both apps (works offline *after* a first online load).

## Exclusions

No backend, accounts, paid APIs or runtime LLM. No photos or attachments. No exact-location sharing. No encryption or signatures (so no confidentiality or authenticity claims). No log compaction. No real-time or network sync. No text-merging CRDT. No claim that first install works offline.

## 3-minute demo concept

- **0:00–0:30** — Two devices, airplane mode visible. Each lends the same drill to a different person. Both apps say "saved on this device".
- **0:30–1:15** — Sync: phone scans laptop; progress bar counts real decoded blocks; integrity check passes; roles swap.
- **1:15–1:50** — Both devices show the drill **in conflict** with both loans side by side. Resolve; resync; both agree.
- **1:50–2:30** — Field Notes: same kit, different look and rules; a same-field edit conflict is merged by hand.
- **2:30–3:00** — Kiro evidence: the short Field Notes spec, the empty `packages/` diff, property-test output, and the kill-test results table with real device rows.
