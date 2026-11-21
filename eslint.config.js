import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // Disallow direct deep imports from kit packages
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['*/ferry-core/src/*', '*/ferry-transport-qr/src/*', '*/ferry-ui/src/*'],
              message:
                'Import from the package root (ferry-core, ferry-transport-qr, ferry-ui) not its src internals.',
            },
          ],
        },
      ],
    },
  },
  {
    // Opus: Node build/test scripts run in Node, not the browser.
    files: ['scripts/**/*.{mjs,ts}', 'docs/verification/scripts/**/*.mjs'],
    // e2e.mjs also contains page.evaluate() callbacks that run in the browser.
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // Opus: generated output (assembled site, E2E scratch) is not source.
    ignores: ['**/dist/**', '**/node_modules/**', '**/*.js.map', 'site/**', 'e2e-output/**'],
  }
);
