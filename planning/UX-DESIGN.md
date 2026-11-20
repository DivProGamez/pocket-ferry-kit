# UX Design

*Planning document, 2026-11-13. Direction for Kiro; exact values are refined during implementation.*

## Principles

1. **Useful in 30 seconds.** Each app opens on its working list with one obvious primary action. No splash, no tour.
2. **Nothing fake.** Every progress value, status label and success mark is driven by real state. No timed animations standing in for work.
3. **Conflicts are calm and unmissable.** Never red-alert, never hidden.
4. **Professional first.** A light seasonal nod (the ferry crossing a "dead zone") lives in the logo and empty states only.

## Shared design system (`ferry-ui`)

- **Tokens:** CSS custom properties for colour, spacing (4 px scale), radius, type scale, focus ring. Apps override a small theme set (accent, surface, heading font, radius).
- **Layout:** single column on phones, list-plus-detail from 900 px. Touch targets at least 44 px.
- **Components:** app shell, status bar, list row, form field, sync wizard, QR stage, scanner view, progress meter, import report, conflict card, resolution dialog, toast, empty state.
- **Accessibility:** full keyboard path through sync and conflict resolution, visible focus, ARIA live region for progress and import results, WCAG AA contrast, colour never the only signal, `prefers-reduced-motion` respected. The animated QR is unavoidable motion: it starts only on an explicit action and has a pause control.

### Status bar (always visible, always true)

- "Saved on this device" after each confirmed IndexedDB write.
- "N changes not yet shared with *peer*" computed from the peer's last known vector.
- "N conflicts need a decision" linking to the conflict list.
- "Works offline: ready" only when the service worker reports the shell cached.
- Network state is shown as "not required", because `navigator.onLine` is unreliable.

## Sync journey

1. **Start.** "Sync with a nearby device" → choose *I'll show first* or *I'll scan first*. A "Use a file instead" link is labelled as the fallback.
2. **Hello.** One device shows a static QR; the other scans it.
3. **Send.** The sender shows the animated QR at maximum comfortable size on a white stage, with a brightness tip, profile toggle (Fast / Careful) and pause.
4. **Receive.** Camera view with a framing guide. The meter shows *unique blocks decoded / blocks needed* from the fountain decoder, plus frames seen. It may stall; it never moves on a timer.
5. **Verify.** "Integrity check passed" appears only after the hash matches.
6. **Report.** "12 new changes · 3 already here · 1 conflict needs a decision · 0 waiting for earlier changes."
7. **Swap.** One tap reverses roles to send the return bundle. Done screen states exactly what each side now has.

**Troubleshooting, shown in context:** permission denied (how to re-enable per browser), no camera found, insecure origin, camera busy, no new blocks for several seconds (move closer, raise brightness, reduce glare, try Careful), payload too large (use file), version mismatch (update this device first).

## Conflict screen

- Header states the fact: "This drill was lent twice while devices were apart."
- Candidates side by side (stacked on phones), each showing who recorded it, on which device, and the device-reported time, marked as a hint.
- Choices are domain phrases supplied by the app, not "keep mine / keep theirs".
- A short note is required. Confirming records a resolution event, and the screen says so: "This decision will be shared at your next sync."
- Resolved conflicts remain in a history view with the decision trail.

## Tool Library — "workshop"

- **Identity:** warm neutral surfaces, amber accent, sturdy sans headings, squared tag-like chips.
- **Home:** tool list with status chips: *Available*, *On loan to Sam*, *Conflict*. Search and "Lend a tool".
- **Flows:** add tool, add borrower, lend, return. Lending a tool already on loan locally is blocked with an explanation.
- **Double-lend:** the tool is never shown as available or as lent to a single person. Choices: "Sam has it", "Priya has it", "Neither — it's on the shelf".

## Field Notes — "notebook"

- **Identity:** paper-white surfaces, moss green accent, serif headings, softer radius, timeline layout.
- **Home:** observations by day, each with species or category, count and note excerpt. "New observation" opens a fast form.
- **Flows:** create, edit individual fields, delete. Location is optional, off by default, and displayed as approximate.
- **Conflicts:** concurrent edits to different fields merge automatically and show a "merged from two devices" badge. Same-field edits show both values with *use this*, *use that* or *enter a combined value*. Edit versus delete asks *keep with edits* or *delete*.

## Judge-friendly demo (one laptop)

A `/demo` route in each app shows **two replicas side by side**, each with its own database. A banner states: "Simulated camera. Real QR encoding and decoding. No network and no shared memory between panes."

- Sender pane renders QR frames to a canvas; the receiver pane decodes that pixel stream through the same scanner code used for a real camera.
- A **frame-loss slider** drops a chosen share of frames so judges can watch recovery slow down and still finish.
- A scripted "Create the conflict for me" button performs the two offline lends, so the story is reachable in three clicks.
- "Try it with your phone" shows the URL as a QR for the real-camera path.
