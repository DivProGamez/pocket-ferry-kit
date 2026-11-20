import { defineWorkspace } from 'vitest/config';

export default defineWorkspace([
  'packages/ferry-core',
  'packages/ferry-transport-qr',
  // Opus: the sample apps' domain + integration tests run against the real kit.
  'apps/tool-library',
  'apps/field-notes',
]);
