---
inclusion: always
---

# Product steering — Pocket Ferry Kit

## What this project is

A reusable foundation for offline-first web apps that exchange structured changes **through screens and cameras**. Two complete demo apps (Tool Library, Field Notes) are built on the public kit API without modifying shared packages.

**Category:** Kiroween 2026, Skeleton Crew.

## User-facing value

- Volunteers with no signal can record events independently and sync later by holding one screen up to another's camera.
- Conflicts that only a human can resolve are shown honestly, not hidden or auto-resolved.
- After syncing, every replica shows the same state and the same conflict list.

## Applications

| App | Domain | Core conflict shape |
|-----|--------|---------------------|
| `apps/tool-library` | Tools, borrowers, loans | Exclusive resource: at most one open loan per tool |
| `apps/field-notes` | Observations, species, counts, notes | Same-field concurrent edits; edit-vs-delete |

## Non-goals (MVP)

- No backend, accounts, or cloud sync.
- No encryption or signatures (trust model: you scan people next to you).
- No log compaction.
- No real-time or network sync.
- No text-merging CRDT.
- No exact location sharing.
- No binary attachments.

## Tagline

*Carry your changes across the dead zone.*
