# Pocket Ferry Kit — Light / Coastal UI Reference

## Purpose
These seven PNG files are **individual crops of the user-supplied light-mode collage**, not independent high-resolution regenerations. Use them as visual reference images, not as implemented or validated application screens.

## Screens
1. Splash
2. Home / Main Menu
3. Send Data
4. Receive Data
5. Tool Library
6. Field Notes
7. Sync History

## Direction
Light theme: ivory / white background, pale ice-blue illustrations, deep teal navigation and CTAs, coral secondary accents, navy charcoal text, rounded 16–20 px cards, soft low-contrast shadows, crisp sans-serif headings. Ferry, lighthouse, mountain coastline artwork echoes the Dark Neon Maritime mode without duplicating dark visuals.

## Important implementation notes
- Implement ONE application with a user-selectable light/dark appearance mode; do not fork the project into two functional implementations.
- Components should share layout, navigation, accessibility, interactions, and data models, while swapping tokens and theme-specific illustrated assets.
- Some text, statuses, quantities, sizes, version numbers, encryption claims, and labels shown in these artwork mockups are illustrative. Verify all content and supported features against the existing planning documents and working code. Don't assert AES-256, encryption, or successful synchronization unless truly implemented and verified.
- Use genuine runtime data for statistics and transfer progress. Use actual QR generator output for QR codes (never artwork placeholders).
- User requested to preserve the existing original Kiro files and to document subsequent Claude work separately.
