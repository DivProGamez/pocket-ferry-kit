# Pocket Ferry Kit — Dual-Theme Landscape Design System (as implemented)

*Final version by Claude Opus, 2026-11-20. Replaces the pre-implementation contract supplied with the brief; every value below is what ships in `packages/ferry-ui`. Token values started from the brief's suggestions and were adjusted by eye against the reference PNGs and by measured contrast — they were **not** pixel-sampled from the mockups.*

## 1. Principles

- **One component system, two palettes.** Both sample apps render the same React components; only CSS custom properties change between `data-theme="dark"` (Neon Maritime) and `data-theme="light"` (Coastal). No duplicated routes, no theme-specific business logic. Light is its own coastal palette, not an inversion.
- **Landscape first.** Composed for 1920×1080 and 1280×720 (also checked at 1440×900, 1024×768 and 390×844 — no horizontal overflow on any route, E2E E22).
- **Nothing fake.** Every number, status and progress value is read from the replica, the receiver or a live self-test. Mockup claims that are not implemented (AES-256, "encrypted payload", "version-safe", file sizes in MB, photo attachments) are replaced with truthful labels.

## 2. Tokens (`packages/ferry-ui/src/styles/tokens.css`)

| Role | Dark · Neon Maritime | Light · Coastal |
|---|---|---|
| `--bg` | `#031326` | `#F6F9FC` |
| `--surface` (raised card) | `#08253E` (glass `rgba(8,37,62,.72)`) | `#FFFFFF` (glass `rgba(255,255,255,.86)`) |
| `--surface-strong` (hover) | `#0F3754` | `#E9F3F8` |
| `--text` | `#F5F9FF` | `#102D3E` |
| `--text-muted` | `#9FBDD0` | `#526675` |
| `--text-subtle` | `#7F9DB2` | `#5A6D7D` |
| `--accent` (primary) | `#00E8F5` cyan | `#0A7189` deep teal |
| `--accent-2` (secondary) | `#8E45F6` violet | `#E66E5E` coral |
| `--success` | `#1CE1C4` | `#167A69` |
| `--warning` | `#F6B94B` | `#925C10` |
| `--danger` | `#FF607A` | `#BA4656` |
| `--info` | `#6CB8FF` | `#2F6DB0` |
| `--border` | `#1B5274` | `#D3E1E9` |
| Primary button | gradient `#00E8F5 → #43C8F7 → #A57BFF`, ink `#031326`, cyan/violet glow | gradient `#0D7D96 → #0A6A80`, ink white, soft teal shadow |
| Alt CTA (New note) | violet gradient, white | coral `#D4604F → #C24E3E`, white |
| Focus ring | 2 px bg gap + 2 px cyan + cyan glow | 2 px white gap + 2 px teal |

Each status token also has a `-soft` translucent fill used for badges, icon tiles and callouts. Illustration tokens (`--ill-*`: sky, aurora ×3 + opacity, stars, clouds, mountains ×3, snow, sea, hull, stripe, cabin, windows + glow, lighthouse, lamp, beam) recolour the single scene per theme.

**Measured contrast** (`node scripts/contrast.mjs` → `docs/design/contrast-report.json`): all 29 measured text/fill pairs meet WCAG AA for normal text in both themes. Lowest: light white-on-coral CTA 4.72:1; light text-subtle 5.07:1; dark danger on surface 5.36:1.

Spacing: 8 px rhythm (`--sp-1…12` = 4, 8, 12, 16, 20, 24, 32, 40, 48). Radii: 8 / 12 / 16 / 20 px + pill. Touch target ≥ 44 px.

## 3. Typography and icons

- **Inter Variable**, self-hosted via `@fontsource-variable/inter` (woff2 subsets bundled and precached), fallback `Segoe UI Variable`, `system-ui`. Headings 700–850 with −0.015 to −0.035 em tracking; hero `clamp(34px, 3.4vw, 52px)`; body 15 px; mono for ids and session hashes.
- **Lucide** (`lucide-react` 0.460), one stroke family everywhere, 2 px stroke, 16–32 px.

## 4. Logo and artwork (original, in code)

All artwork is original SVG in `packages/ferry-ui/src/art.tsx` — no mockup crops are shipped.

| Asset | Used on | Notes |
|---|---|---|
| `Logo` | sidebar, splash, favicon/PWA icon (`apps/*/public/icon.svg`, PNG 192/512 rendered by `scripts/make-icons.mjs`) | Ferry on a cyan→violet wave + a decorative 3-square corner glyph (not a scannable code) |
| `HeroScene` | Home hero, Sync Status banner | Sky gradient, stars + aurora ribbons (dark only, via opacity tokens), clouds (light only), three mountain layers with snow, sea with glints, headland lighthouse with lamp glow and beam (dark), ferry with glowing windows (dark) / navy hull + coral stripe (light) |
| Splash image | Start-up splash, both themes | the maintainer-supplied splash artwork (`packages/ferry-ui/src/assets/splash.webp`, 1672×941, shown unchanged — never cropped or stretched, letterboxed on other aspect ratios) with a live loading bar drawn exactly over the bar painted in the artwork; it fills over 6 s (maintainer requirement), completes only after real start-up has finished (holds at 95 % otherwise), real steps are announced to screen readers, and it can be turned off in Settings → Startup screen. Supplied by the maintainer, who confirmed it should be shipped; it is the only raster artwork in the UI. |
| Hero ferry band (`assets/hero-ferry.webp`) | Home hero, dark theme only | A text-free band cropped from the maintainer's splash artwork (ferry with QR, aurora wave, lighthouse), masked into the right of the hero; Light keeps the coastal `HeroScene`. Added 2026-11-21 to match the maintainer's dark Home reference. |
| `CubeArt`, `NotepadArt` | Tool Library / Field Notes cards on Home (≥ 1500 px) | Original glossy cube and notepad + pencil, recoloured per theme via `--art-*` tokens |
| `LighthouseArt` | Bottom of the sidebar (tall desktop screens) | Small headland + lighthouse, recoloured by `--ill-*` tokens |
| `ToolboxArt`, `NotebookArt` | empty states | Neon outline in dark, soft teal/coral in light |
| `TransferArt` | QR Transfer landing | Two devices + arrows |
| `ConflictArt` | Conflict screen | Two documents + crossing amber arrows |

Rights note: the 25 reference PNGs were AI-generated mockups supplied by the user. They were never used in the build and are not published in this repository (kept privately by the maintainer); only the written specs in `Screen App/` remain.

## 5. Layout grid and breakpoints

| Width | Navigation | Content |
|---|---|---|
| ≥ 1200 px | Full branded sidebar 248 px + Quick status card | max 1480 px, 32 px gutters; 2–3 column splits (`pf-split` 1.55 : 1) |
| 900–1199 px | 76 px icon rail (labels as tooltips, counts as dots) | 24 px gutters |
| < 900 px | Drawer (hamburger, scrim, focus kept) | single column, 16 px gutters, sticky top bar, FAB for primary create action |
| < 1500 px | Top-bar offline chip hidden (still in sidebar Quick status); conflict chip shortened | — |

Top bar 64 px: page title, working search (Ctrl K; routes to the domain list with `?q=`), offline chip, conflict chip (links to decisions), theme quick-toggle menu (Light / Dark / System). Footer status bar (always true): "Saved on this device · time", unsent changes per last-met device, conflicts, pending, "Network: not required".

## 6. Components and states

AppShell · Sidebar · TopBar · ThemeToggle · StatusBar · HeroScene · ActionCard (`pf-action` with tone tiles send/receive/tools/notes) · Stat · Card · Badge (accent, violet, success, warning, danger, info, neutral — always icon + text, never colour alone) · Stepper (todo / current / done) · Progress (real `aria-valuenow`) · Milestones (todo / active / done / failed) · KeyValues · QRCanvas (white stage, cyan/teal corner brackets outside the code, never over modules) · CameraScanner (off / starting / on / error states, scan line, framing guide) · Callout · EmptyState · Modal & Drawer (focus trap, Escape, first field focused, focus restored) · Toast (ARIA live, 5 s / 9 s for errors) · Timeline · ConflictCompare (candidate cards, no default selection, required note) · Filters (`aria-pressed`) · Choice radios · Switch.

Interactive states: hover raises border to `--card-hover-border` + glow (dark) / shadow (light); active nudges 1 px; disabled 50 % with `not-allowed`; focus-visible ring on every control; route changes move focus to the page `<h1>` without drawing a ring.

## 7. Motion and effects

- Glows are reserved for primary buttons, focus, QR corner brackets, active nav, rings and the hero/splash art — not every card.
- Scan line animates only while the camera is live; the sender QR animates only after an explicit Start and has Pause.
- `prefers-reduced-motion` and the Settings "Reduce motion" option reduce all UI transitions/animations to ~0 (E2E E21 measured `1e-06s`). The QR frames still change — that is the data.

## 8. Theme mechanics

- Preference `pfk.theme` = `light | dark | system` in `localStorage`; inline boot script in each `index.html` applies `data-theme` before first paint (no flash); `prefers-color-scheme` changes are followed live in System mode; `storage` events sync both apps on the same origin.
- Switching never remounts the app: route, form drafts and transfers survive (E2E E03, E13). Drafts are also persisted per form (`pfk.draft.*`) and labelled "Unsaved draft restored".
- Storage access is guarded; blocked storage falls back to System.

## 9. Accessibility checklist (verified)

Skip link first in tab order (E20) · visible 2 px focus ring (E20) · Escape closes dialogs (E20) · ARIA live regions for toasts, transfer progress and the status bar · `role=progressbar` with real values · images/QR canvases labelled ("Animated QR code, frame 3 of 5") · decorative art `aria-hidden` · colour never the only signal · AA contrast (§2) · 44 px targets · reduced motion (E21).

## 10. Home layout update (2026-11-21)

Aligned with the maintainer's dark Home reference: art-backed hero with cyan subtitle and pill chips on one row; Send and Receive as full-colour teal / violet feature cards; Tool Library and Field Notes cards with illustrations and the app's real counts (the separate stats row was folded into the domain card); a solid blue active nav item; a single divided Recent-syncs card; a readiness card with a large ring and a horizontal checklist; the top-bar offline status as a green pill with a live dot. Reference claims that are not true were not copied (no "Encrypted payload", no user account / notifications).
