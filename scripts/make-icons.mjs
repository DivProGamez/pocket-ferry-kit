/** Renders apps/<app>/public/icon.svg to 192/512 PNGs using the system Edge/Chrome (Opus). */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const channel = process.env.PFK_BROWSER_CHANNEL ?? 'msedge';
const browser = await chromium.launch({ channel, headless: true });
const page = await browser.newPage();
for (const app of ['tool-library', 'field-notes']) {
  const svg = readFileSync(`apps/${app}/public/icon.svg`, 'utf8');
  for (const size of [192, 512]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    writeFileSync(`apps/${app}/public/icon-${size}.png`, await page.screenshot({ omitBackground: true }));
  }
}
await browser.close();
console.log('icons written');
