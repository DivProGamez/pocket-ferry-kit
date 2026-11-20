/**
 * Kill Test fixtures.
 *
 * Generated deterministically from seed 0xDEADBEEF via mulberry32.
 * Import these values in tests; do not regenerate at test time.
 */

import { generateFixtures } from './generate.js';

// Generate once at module load time. These are deterministic.
const _fixtures = generateFixtures();

/** ~200 B synthetic hello message. Single-frame path. */
export const fixtureS: Uint8Array = _fixtures.S;

/** ~4 KB realistic events. Signature demo size. */
export const fixtureM: Uint8Array = _fixtures.M;

/** ~32 KB realistic events. First sync of a used device. */
export const fixtureL: Uint8Array = _fixtures.L;

/** ~128 KB large log. Stress / informational. */
export const fixtureXL: Uint8Array = _fixtures.XL;

/** ~4 KB incompressible random bytes. Worst-case compression. */
export const fixtureRM: Uint8Array = _fixtures.RM;

/** ~32 KB incompressible random bytes. Worst-case compression. */
export const fixtureRL: Uint8Array = _fixtures.RL;

/** All fixtures by name, for property-test iteration. */
export const ALL_FIXTURES: ReadonlyArray<{ name: string; bytes: Uint8Array }> = [
  { name: 'S', bytes: fixtureS },
  { name: 'M', bytes: fixtureM },
  { name: 'L', bytes: fixtureL },
  { name: 'RM', bytes: fixtureRM },
  { name: 'RL', bytes: fixtureRL },
];
