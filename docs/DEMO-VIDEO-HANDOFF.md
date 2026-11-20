# Demo Video Handoff — under 3 minutes

*Opus, 2026-11-20. Shows live functionality, not mockups. Two independent replicas, a Tool Library double-lend conflict, Field Notes reusing the same kit, and the genuine Kiro artifacts.*

## Before recording (10 min, once)

1. `npm install` · `npm run site` · `node scripts/serve-site.mjs 4173` (or use your deployed HTTPS URL — phones need HTTPS for the camera; `localhost` only works on the laptop itself).
2. **Device A** = laptop browser window, `…/tool-library/`. **Device B** = either
   - **Real path:** a phone on the deployed HTTPS URL (rehearse first — Kill Test B has not been run; if it fails, use the next option and say so), or
   - **Offline rehearsal path:** a second browser **profile** (not a tab) on the same laptop, using *Receive → From images* with screenshots of A's QR, or the built-in **Two-device demo** route (simulated camera, labelled on screen).
3. On A: Settings → Appearance **Dark**. Open Two-device demo once and press **Load fixtures** on Device A only if you use the demo path (fixtures are labelled "Fixture T1").
4. Close notifications; screen brightness 100 %; zoom 100 %; window 1920×1080.

## Script (2:50)

| Time | On screen | Do exactly | Say (≈) |
|---|---|---|---|
| 0:00–0:12 | Splash (6 s loading bar) → Home (dark) | Reload A; let the bar fill. | "Pocket Ferry Kit moves app changes between devices with no network — just a screen and a camera. The start-up checks are real: storage, change history, a live QR self-test, offline copy." |
| 0:12–0:25 | Home | Point at Quick status (Network: Not required · Offline copy: Ready · **Encryption: Not used**). Click the sun/moon toggle → Light, then back to Dark. | "One component system, two themes; switching never reloads. And we're honest: frames are not encrypted — you share in person." |
| 0:25–0:45 | Tool Library | Tool Library → open *Laser level* → Check out to **Priya** → Check out tool. On B (already synced earlier with the same library), check the same laser level out to **Li**. | "Two volunteers, two devices, no signal. Both lend the same laser level." |
| 0:45–1:15 | Send (A) / Receive (B) | A: **Send Data** → choose device B → **Prepare transfer** → **Show QR codes** → **Start transfer**. B: **Receive Data** → **Start camera** (or From images / demo). Hold until B shows *Applied*. | "The bundle is compressed, split into QR frames, checked with SHA-256, and applied in one transaction. Progress counts real decoded blocks — it never moves on a timer." |
| 1:15–1:40 | Receive result (B) → Conflicts | Read the line: "1 new change · … · **1 conflict needs a decision**". Click **Review conflicts**. | "It doesn't pick a winner. The tool is never shown as available or lent to one person." |
| 1:40–2:00 | Resolve Conflict | Choose **Li has it**, type note "Checked the shed", **Record decision**. Then B → Send back to A; A receives. Show the tool on A: **On loan to Li**, no conflicts. | "The decision is an event too. After one more QR exchange both devices agree." |
| 2:00–2:25 | Field Notes | Sidebar → **Field Notes** (separate app, same kit, same theme). New note "Heron at the weir", count 2, Save. Send to B; on B edit *count*, on A edit *tags*; exchange. Show **Merged from two devices**. | "The second app reuses the same ferry core and QR transport. Different fields merge automatically; the same field would ask you." |
| 2:25–2:40 | Offline proof | DevTools → Network → **Offline** → reload. App opens; add a note; reload; still there. | "It works fully offline — the service worker cached every file and the data lives in IndexedDB." |
| 2:40–2:50 | Kiro artifacts | Show `.kiro/specs/01-kill-test/`, `.kiro/steering/`, `.kiro/hooks/` and `docs/KILL_TEST_RESULTS.md` (CONDITIONAL GO). | "Specs, steering and hooks drove the build in Kiro; the kill test is measured, and what we haven't tested on phones is marked BLOCKED, not passed." |

## On-screen captions to add in editing

- When using the demo route: **"Simulated camera. Real QR encoding and decoding. No network."** (the page shows this banner too).
- When using images: **"Second browser profile; data passed as QR images."**
- Never caption a real-phone success unless it happened in the take.

## Offline rehearsal with deterministic fixtures (no phone)

1. Open `…/tool-library/#/demo`. Device A and Device B are separate IndexedDB databases.
2. **Create the conflict for me** — the toast states exactly what it did, including that setup copied fixture *T1* to B as a bundle without QR.
3. **Send to B** → **Start transfer**. Pane B shows the simulated camera (canvas stream) and decodes frames; drag the **frame-loss slider** to 40 % to show recovery slowing but finishing.
4. Pane B reports "1 conflict needs a decision". Switch to the main app's Conflicts for the full decision screen, or repeat in the Field Notes demo (fixture *N1*).

## Strongest moments to keep

1. The receive line "N new · N already here · **1 conflict needs a decision**" — real numbers from the import.
2. The conflict screen with domain choices and a required note — no silent winner.
3. Airplane-mode reload that still works and keeps the data.
