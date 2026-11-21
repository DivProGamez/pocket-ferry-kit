/**
 * Verification preload (does NOT modify scripts/e2e.mjs or the app).
 *
 *   node --import ./docs/verification/scripts/record-e2e.mjs scripts/e2e.mjs
 *
 * Wraps playwright-core's chromium.launch so that EVERY browser context the
 * unmodified E2E suite creates also records a .webm video and a Playwright
 * trace (.zip, open with `npx playwright show-trace <zip>` or trace.playwright.dev).
 * Output: $PFK_REC_DIR/{videos,traces}.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const OUT = process.env.PFK_REC_DIR ?? 'docs/verification/02-e2e';
mkdirSync(`${OUT}/traces`, { recursive: true });
mkdirSync(`${OUT}/videos`, { recursive: true });
let n = 0;

const origLaunch = chromium.launch.bind(chromium);
chromium.launch = async (opts) => {
  const browser = await origLaunch(opts);
  const contexts = [];
  const stop = async (ctx) => {
    if (ctx.__stopped) return;
    ctx.__stopped = true;
    try {
      await ctx.tracing.stop({ path: `${OUT}/traces/context-${String(ctx.__id).padStart(2, '0')}.zip` });
    } catch (e) {
      console.error(`[record] trace ${ctx.__id} not saved: ${e.message}`);
    }
  };
  const origNew = browser.newContext.bind(browser);
  browser.newContext = async (o = {}) => {
    const id = ++n;
    const size = o.viewport ?? { width: 1440, height: 900 };
    const ctx = await origNew({ ...o, recordVideo: { dir: `${OUT}/videos/context-${String(id).padStart(2, '0')}`, size } });
    ctx.__id = id;
    await ctx.tracing.start({ screenshots: true, snapshots: true, title: `e2e context ${id}` });
    contexts.push(ctx);
    const origClose = ctx.close.bind(ctx);
    ctx.close = async (...a) => {
      await stop(ctx);
      return origClose(...a);
    };
    return ctx;
  };
  const origClose = browser.close.bind(browser);
  browser.close = async () => {
    for (const c of contexts) {
      await stop(c);
      await c.close().catch(() => undefined);
    }
    return origClose();
  };
  return browser;
};
console.log('[record] video + trace recording enabled for every browser context');
