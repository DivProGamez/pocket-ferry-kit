/**
 * Builds the small, sanitised public evidence sample in docs/verification/samples
 * from the full local evidence archive (which stays outside the repository).
 *
 *   node docs/verification/scripts/make-public-sample.mjs <full-evidence-dir> [<pre-fix-evidence-dir>]
 *
 * Sanitisation is limited to text replacement of machine-specific values:
 * absolute repository path, home directory, user name, camera model, OS build.
 * Nothing else in the copied files is changed. Traces and videos are never copied.
 * The script fails if any copied text still contains a private marker.
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, join, resolve } from 'node:path';
import { homedir, userInfo } from 'node:os';

const FULL = resolve(process.argv[2] ?? '');
const PRE = process.argv[3] ? resolve(process.argv[3]) : null;
const OUT = 'docs/verification/samples';
rmSync(OUT, { recursive: true, force: true });

const repo = resolve('.');
const variants = (p) => [p, p.replaceAll('\\', '/'), p.replaceAll('\\', '\\\\'), encodeURI(p.replaceAll('\\', '/')), p.replaceAll('\\', '/').replaceAll(' ', '%20')];
const replacements = [
  ...variants(repo).map((v) => [v, '<repo>']),
  ...variants(resolve('..')).map((v) => [v, '<workspace>']),
  ...variants(homedir()).map((v) => [v, '<home>']),
  [userInfo().username, '<user>'],
  [/MINGW64_NT-[\w.-]+ [\w.-]+/g, 'Windows 11 (MSYS2 shell)'],
];
// Machine-specific strings (camera model, e-mail, …) are supplied at run time and
// never stored in the repository: PFK_PRIVATE_MARKERS="first|second". Each is
// replaced with <redacted>, then every marker below must be absent from the output.
const extra = (process.env.PFK_PRIVATE_MARKERS ?? '').split('|').filter(Boolean);
for (const m of extra) replacements.push([m, '<redacted>']);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const markers = [userInfo().username, homedir(), resolve('..'), ...extra].filter(Boolean);
const PRIVATE = new RegExp(markers.flatMap((s) => [escapeRe(s), escapeRe(s.replaceAll('\\', '/'))]).join('|'), 'i');

function sanitize(text) {
  for (const [from, to] of replacements) text = typeof from === 'string' ? text.split(from).join(to) : text.replace(from, to);
  return text;
}
const copied = [];
function copyText(src, dest) {
  mkdirSync(join(OUT, dest, '..'), { recursive: true });
  let t = readFileSync(src);
  // Raw Windows logs may be UTF-16; normalise to UTF-8 text.
  const s = t[0] === 0xff && t[1] === 0xfe ? t.toString('utf16le').slice(1) : t.toString('utf8');
  const clean = sanitize(s);
  if (PRIVATE.test(clean)) throw new Error(`private marker left in ${dest}`);
  writeFileSync(join(OUT, dest), clean);
  copied.push(dest);
}
function copyBinary(src, dest) {
  mkdirSync(join(OUT, dest, '..'), { recursive: true });
  copyFileSync(src, join(OUT, dest));
  copied.push(dest);
}

// Unit tests (raw output + JSON report)
copyText(join(FULL, '01-unit-tests/vitest-raw-output.txt'), 'unit-tests/vitest-raw-output.txt');
copyText(join(FULL, '01-unit-tests/vitest-results.json'), 'unit-tests/vitest-results.json');
// E2E (raw console + results)
copyText(join(FULL, '02-e2e/e2e-raw-output.txt'), 'e2e/e2e-raw-output.txt');
copyText(join(FULL, '02-e2e/E2E-RESULTS.json'), 'e2e/E2E-RESULTS.json');
// Build + Kill Test A measurement output
copyText(join(FULL, '00-build-output.txt'), 'build/build-output.txt');
copyText(join(FULL, '00-measure-transport.txt'), 'build/measure-transport-output.txt');
// Two-profile proof: results, logs, decoded transfer 1, converged states
const P = join(FULL, '04-proof');
for (const f of ['proof-raw-output.txt', 'run-log.txt', 'proof-results.json', 'transfers.json', 'rfc9285-check.json']) copyText(join(P, f), `proof/${f}`);
copyText(join(P, 'decoded/01-tool-library-A-to-B.json'), 'proof/decoded/01-tool-library-A-to-B.json');
copyText(join(P, 'decoded/01-tool-library-A-to-B.bundle.json'), 'proof/decoded/01-tool-library-A-to-B.bundle.json');
for (const f of ['tl-3-A-converged.json', 'tl-3-B-converged.json', 'fn-A-converged.json', 'fn-B-converged.json', 'offline-A-tl.json', 'offline-B-tl.json']) copyText(join(P, 'state', f), `proof/state/${f}`);
// The exact v2 PNG frames delivered to profile B in transfer 1 (independently decodable)
const used = JSON.parse(readFileSync(join(P, 'decoded/01-tool-library-A-to-B.json'), 'utf8')).deliveredToReceiver;
for (const u of used) copyBinary(join(P, 'qr-frames/01-tool-library-A-to-B', basename(u)), `qr-frames-v2/${basename(u)}`);
// Key screenshots (UI only; no browser chrome)
for (const f of ['05-conflict-A-before-decision.png', '05-conflict-B-before-decision.png', '06-tools-A-converged.png', '06-tools-B-converged.png', '07-notes-A-converged.png', '07-notes-B-converged.png', '08-offline-A-tool-library.png', '08-offline-B-field-notes.png'])
  copyBinary(join(P, 'screens', f), `proof/screens/${f}`);
// Pre-fix (protocol v1) frames, for the compatibility claim
if (PRE) {
  const preUsed = JSON.parse(readFileSync(join(PRE, '04-proof/decoded/01-tool-library-A-to-B.json'), 'utf8')).deliveredToReceiver;
  for (const u of preUsed) copyBinary(join(PRE, '04-proof/qr-frames/01-tool-library-A-to-B', basename(u)), `qr-frames-v1-legacy/${basename(u)}`);
}

const sums = copied
  .sort()
  .map((f) => `${createHash('sha256').update(readFileSync(join(OUT, f))).digest('hex')}  ${f}`)
  .join('\n');
writeFileSync(join(OUT, 'SHA256SUMS.txt'), sums + '\n');
const bytes = copied.reduce((n, f) => n + statSync(join(OUT, f)).size, 0);
console.log(`${copied.length} files, ${(bytes / 1024).toFixed(0)} KB, no private markers`);
void readdirSync;
