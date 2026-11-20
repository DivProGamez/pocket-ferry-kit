/**
 * Tool Library — entry point.
 * Originally a Kiro shell (Spec 1); now mounts the full app on the shared kit (Opus).
 */

import { startFerryApp } from '@pocket-ferry/ferry-ui';
import { toolLibraryApp } from './definition.js';

startFerryApp(toolLibraryApp, { isDev: import.meta.env.DEV });
