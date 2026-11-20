/** WCAG 2.x contrast ratios for the implemented token pairs (Opus). Reads tokens.css. */
import { readFileSync, writeFileSync } from 'node:fs';

const css = readFileSync('packages/ferry-ui/src/styles/tokens.css', 'utf8');
function block(selector) {
  const i = css.indexOf(selector);
  const s = css.indexOf('{', i);
  const e = css.indexOf('\n}', s);
  const out = {};
  for (const m of css.slice(s, e).matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2];
  return out;
}
const themes = { dark: block(":root[data-theme='dark'] {"), light: block(":root[data-theme='light'] {") };
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const pairs = [
  ['text', 'bg'], ['text', 'surface'], ['text-muted', 'bg'], ['text-muted', 'surface'], ['text-subtle', 'bg'],
  ['accent', 'bg'], ['accent-ink', 'accent'], ['accent-2-text', 'surface'], ['success', 'surface'], ['warning', 'surface'],
  ['danger', 'surface'], ['info', 'surface'], ['btn-primary-ink', 'accent'],
];
const rows = [];
for (const [name, t] of Object.entries(themes)) {
  for (const [fg, bg] of pairs) {
    if (!t[fg] || !t[bg]) continue;
    const r = ratio(t[fg], t[bg]);
    rows.push({ theme: name, pair: `${fg} on ${bg}`, fg: t[fg], bg: t[bg], ratio: +r.toFixed(2), AA_text: r >= 4.5, AA_large_ui: r >= 3 });
  }
}
// Explicit checks for fills that are not plain tokens.
rows.push({ theme: 'dark', pair: 'btn-primary-ink on gradient end #a57bff', fg: '#031326', bg: '#a57bff', ratio: +ratio('#031326', '#a57bff').toFixed(2), AA_text: ratio('#031326', '#a57bff') >= 4.5, AA_large_ui: true });
rows.push({ theme: 'light', pair: 'white on primary button #0a6a80', fg: '#ffffff', bg: '#0a6a80', ratio: +ratio('#ffffff', '#0a6a80').toFixed(2), AA_text: ratio('#ffffff', '#0a6a80') >= 4.5, AA_large_ui: true });
rows.push({ theme: 'light', pair: 'white on coral CTA #c24e3e', fg: '#ffffff', bg: '#c24e3e', ratio: +ratio('#ffffff', '#c24e3e').toFixed(2), AA_text: ratio('#ffffff', '#c24e3e') >= 4.5, AA_large_ui: true });
writeFileSync('docs/design/contrast-report.json', JSON.stringify(rows, null, 2));
for (const r of rows) console.log(`${r.theme.padEnd(5)} ${r.pair.padEnd(40)} ${String(r.ratio).padStart(5)}:1 ${r.AA_text ? 'AA' : r.AA_large_ui ? 'AA-large/UI only' : 'FAIL'}`);
