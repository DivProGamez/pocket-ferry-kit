# Pocket Ferry Kit — Dark Neon Maritime UI Reference Set

## Status and provenance
These **18 separate PNG images** were cropped from an AI-generated 18-screen visual reference sheet and enlarged for legibility. **They are visual mockups, not screenshots from the running application**, and enlargement does not restore original fine detail. The reference images may contain fictional sample data, decorative pseudo-QR codes, and features that the implementation has not verified.

## Palette (proposed design tokens; sample/estimate, verify against final graphics)
- Background: `#031326` (midnight navy)
- Raised surface: `#08253E`
- Surface hover: `#0F3754`
- Cyan primary: `#00E8F5`
- Teal success: `#1CE1C4`
- Violet secondary: `#8E45F6`
- Warm highlight: `#F6B94B`
- Error: `#FF607A`
- Main text: `#F5F9FF`
- Muted text: `#9FBDD0`

## Visual grammar
- Deep navy as background; aurora and ferry illustrations limited to splash/hero/empty states.
- Glowing cyan/violet accents for focus and primary actions, never indiscriminately on every element.
- Dark glossy cards with thin cyan borders, 12–18 px rounding, restrained shadows, and 8px spacing grid.
- UI icon set recommendation: Lucide icons. Typography recommendation: Inter (or a compatible local font).
- Clear difference among available, in-progress, conflict, warning, and unknown states; do not rely only on color.
- Preserve accessibility, readable text, sufficient contrast and motion-reduction support.
- Use fully functional QR codes generated from data in the application; image mockup QR patterns must **never** be used as functional codes.

## Important implementation constraints
- Use `planning/` as the source of truth for actual features and workflows.
- Both Tool Library and Field Notes must use the **same shared ferry kit** and genuine offline QR transfer mechanism.
- Do not advertise AES encryption, a completed transfer, device connectivity, or a synchronized state unless verified by actual implementation and state.
- A camera scanner requires camera permissions and appropriate device/browser support. Show clear fallback states.
- Dark/Light theme should be user-selectable and persist locally. Keep layout, actions and information architecture identical across themes; only theme tokens and themed decorative assets vary.
- Honor Fable's planning, preserve authentic Kiro artifacts, and attribute later implementation to Opus.

## Screens
- `01_Splash.png`
- `02_Home_Main_Menu.png`
- `03_Main_Dashboard.png`
- `04_Send_Data_Preparation.png`
- `05_QR_Transfer_Progress.png`
- `06_Receive_Data_Scanner.png`
- `07_Receive_Result.png`
- `08_Tool_Library_Inventory.png`
- `09_Tool_Library_Empty.png`
- `10_Tool_Checkout.png`
- `11_Field_Notes_List.png`
- `12_New_Note_Editor.png`
- `13_Sync_Status.png`
- `14_Sync_History.png`
- `15_Resolve_Conflict.png`
- `16_QR_Transfer_Landing.png`
- `17_Settings.png`
- `18_Transfer_Details.png`
