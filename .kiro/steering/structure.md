---
inclusion: always
---

# Structure steering — Pocket Ferry Kit

## Directory layout

```
Pocket Ferry Kit/
├── .kiro/
│   ├── specs/
│   │   └── 01-kill-test/     requirements.md, design.md, tasks.md
│   ├── steering/             always-on context files
│   └── hooks/                automation hooks
├── apps/
│   ├── field-notes/          Vite + React; uses only kit public API
│   └── tool-library/         Vite + React; uses only kit public API
├── docs/
│   ├── BUILD_LOG.md          one entry per session; never edited retroactively
│   ├── kill-test/
│   │   └── RESULTS.md        only measured values; BLOCKED for untested rows
│   ├── KIRO-IMPLEMENTATION-REPORT.md
│   └── OPUS-HANDOFF.md
├── packages/
│   ├── ferry-core/           event log, causality, fold, conflicts, bundles
│   ├── ferry-transport-qr/   bytes ⇄ animated QR frames
│   └── ferry-ui/             sync wizard, scanner, conflict screen, tokens
├── planning/                 Fable 5.2 planning docs — DO NOT MODIFY
├── package.json              npm workspace root
├── tsconfig.json             project references
├── vitest.workspace.ts
├── eslint.config.js
├── .gitignore
└── README.md
```

## Authorship rules

- Files under `planning/` were written by Claude Code (Fable 5.2). Do not modify them.
- Files under `.kiro/` were created by Kiro IDE. Do not remove them.
- `docs/BUILD_LOG.md` grows by appending new entries. Do not rewrite history.
- `docs/kill-test/RESULTS.md` contains only measured values. Write BLOCKED for missing data.

## Kit boundary

Apps import from `packages/ferry-core`, `packages/ferry-transport-qr`, and `packages/ferry-ui` only through their public `index.ts` barrel exports. Deep imports into kit internals (e.g. `ferry-core/src/fold`) are forbidden. The hook `app-import-lint` enforces this.

The Field Notes app (Spec 6) must leave `packages/` entirely unchanged. A `git diff packages/` check at that point must be empty.

## Spec sequence

| # | Spec | Focus |
|---|------|-------|
| 1 | Kill test | Transport + convergence correctness |
| 2 | Sync core | Hardened ferry-core with IndexedDB |
| 3 | Optical exchange | ferry-transport-qr full pipeline |
| 4 | Sync and conflict UI | ferry-ui components |
| 5 | Tool Library | First application |
| 6 | Field Notes | Second application (kit unchanged) |
| 7 | Offline delivery | PWA, submission |
