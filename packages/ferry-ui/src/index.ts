/**
 * ferry-ui public API (Opus, Spec 4). Originally a placeholder by Kiro.
 *
 * One dual-theme component system shared by both sample apps. Apps import
 * from here and from the ferry-core / ferry-transport-qr barrels only.
 */

import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/components.css';

export const DESIGN_TOKENS = {
  space: { 1: '4px', 2: '8px', 3: '12px', 4: '16px', 6: '24px', 8: '32px' },
  touchTarget: '44px',
} as const;

export { startFerryApp, Splash } from './root.js';
export { FerryProvider, useApp, useReplica } from './context.js';
export type { AppDefinition, DomainRoute, HomeStat } from './context.js';
export { Link, navigate, useLocation, matchPath } from './router.js';
export { useAppearance, useDraft, usePersistentState, setThemePreference, THEME_BOOT_SNIPPET } from './theme.js';
export type { ThemePreference } from './theme.js';
export {
  Badge,
  Callout,
  Card,
  Drawer,
  EmptyState,
  KeyValues,
  Modal,
  Progress,
  Stat,
  Stepper,
  ThemeToggle,
  useToast,
  formatBytes,
  formatDuration,
  formatWhen,
  shortId,
} from './primitives.js';
export type { Tone } from './primitives.js';
export { HeroScene, Logo, NotebookArt, ToolboxArt, ConflictArt, TransferArt } from './art.js';
export { ConflictCompare, kindLabel } from './pages/conflicts.js';
export type { Candidate } from './pages/conflicts.js';
export { QRCanvas } from './transfer.js';
