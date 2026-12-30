import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { browserPath } from '../../testing/browser';

// Scenario names match docs/requirements/features/scene-keeps-growing.feature.
// The whole app in a real browser: the bug was between the page's layout and the drawing, and jsdom has neither.

let server: ViteDevServer;
let browser: Browser;
let url: string;

beforeAll(async () => {
  server = await createServer({ logLevel: 'silent', server: { port: 0, strictPort: false } });
  await server.listen();
  url = server.resolvedUrls!.local[0]!;
  browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox'] });
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

type Screen = { width: number; height?: number; scale: number };

/** Atmosphere, open and settled, plus a way to put the window on another screen. Closed when the test ends, so it stops drawing. */
async function atmosphere({ onTestFinished }: TestContext, first: Screen) {
  const context = await browser.newContext({ viewport: null });
  onTestFinished(() => context.close());
  const page = await context.newPage();
  const cdp = await page.context().newCDPSession(page);
  const moveTo = ({ width, height = 900, scale }: Screen) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await moveTo(first);
  await page.goto(url);
  await page.getByRole('button', { name: 'Atmosphere' }).click();
  await page.getByText(/Synced (just now|\d+ min ago)/).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  return { page, moveTo };
}

const measure = (page: Page) => page.evaluate(() => {
  const canvas = document.querySelector<HTMLCanvasElement>('.lattice .mid canvas')!;
  const box = canvas.getBoundingClientRect();
  return {
    height: box.height,
    /** How far the moon and sea start below the panels. Its own top margin is 40px. */
    gap: document.querySelector('.night')!.getBoundingClientRect().top - document.querySelector('.lattice')!.getBoundingClientRect().bottom,
    /** How far the drawing's size is from one dot per screen dot. */
    blur: Math.max(Math.abs(canvas.width - box.width * devicePixelRatio), Math.abs(canvas.height - box.height * devicePixelRatio)),
  };
});

/** The height now, after checking that it holds still for `ms`. */
async function settled(page: Page, ms = 1500) {
  await page.waitForTimeout(300);
  const { height } = await measure(page);
  await page.waitForTimeout(ms);
  expect((await measure(page)).height).toBe(height);
  return height;
}

describe.concurrent('The Atmosphere page stops growing on a scaled screen', () => {
  it('The page keeps its height at 150% scaling', async (test) => {
    // 1693 wide is a size where the old page never stopped changing. The fixtures' long lists beside the drawing
    // can hold it still, so they go, as on a day with few pull requests.
    const { page } = await atmosphere(test, { width: 1693, scale: 1.5 });
    await page.addStyleTag({ content: '.rods, .rels { display: none !important; }' });
    await page.waitForTimeout(300);
    const opened = await measure(page);
    await page.waitForTimeout(2000);
    const later = await measure(page);
    expect(later.height).toBe(opened.height);
    expect(later.gap).toBeCloseTo(40, 0);
  }, 60_000);

  it('Moving the window to the other monitor', async (test) => {
    const here = { width: 1440, scale: 1 };
    const there = { width: 1693, scale: 1.5 };
    const { page, moveTo } = await atmosphere(test, here);
    const first = await settled(page);
    await moveTo(there);
    const second = await settled(page);
    await moveTo(here);
    expect(await settled(page)).toBe(first);
    await moveTo(there);
    expect(await settled(page)).toBe(second);
  }, 60_000);

  it('Resizing the window still works', async (test) => {
    const { page, moveTo } = await atmosphere(test, { width: 1440, scale: 1.5 });
    const first = await settled(page);
    for (const size of [{ width: 1440, height: 600 }, { width: 1200, height: 600 }, { width: 1900, height: 1000 }]) {
      await moveTo({ ...size, scale: 1.5 });
      await settled(page, 500);
      expect((await measure(page)).blur).toBeLessThanOrEqual(1.5);
    }
    await moveTo({ width: 1440, scale: 1.5 });
    expect(await settled(page)).toBe(first);
  }, 60_000);
});
