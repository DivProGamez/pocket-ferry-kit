/**
 * Field Notes — entry point.
 * Originally a Kiro shell (Spec 1); now mounts the full app on the shared kit (Opus).
 */

import { startFerryApp } from '@pocket-ferry/ferry-ui';
import { fieldNotesApp } from './definition.js';

startFerryApp(fieldNotesApp, { isDev: import.meta.env.DEV });
