import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { addLast, cleanOrder, inOrder } from '../core/order';
import { browserPath } from '../testing/browser';

// Scenario names match docs/requirements/features/reorder-repos.feature.
// The whole app in a real browser: dragging needs a layout and a pointer, and jsdom has neither.

let server: ViteDevServer;
let browser: Browser;
beforeAll(async () => {
  server = await createServer({ logLevel: 'silent', server: { port: 0, strictPort: false } });
  await server.listen();
  browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox'] });
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

const LOOKS = {
  Classic: { rows: '.repolist > li', name: '.name' },
  Atmosphere: { rows: '.stations li', name: '.name' },
} as const;
type Look = keyof typeof LOOKS;

/** The app in its own window, closed when the test ends. The scenery holds still: drawing it in every window at once is too much for GitHub's small machine. */
async function app({ onTestFinished }: TestContext, look: Look, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  onTestFinished(() => context.close());
  const page = await context.newPage();
  await page.goto(server.resolvedUrls!.local[0]!);
  await show(page, look);
  return page;
}
async function show(page: Page, look: Look) {
  await page.getByRole('button', { name: look, exact: true }).click();
  await page.getByText(/Synced (just now|\d+ min ago)/).first().waitFor();
}
const names = (page: Page, look: Look) => page.locator(`${LOOKS[look].rows} ${LOOKS[look].name}`).allTextContents();
const row = (page: Page, look: Look, name: string) => page.locator(LOOKS[look].rows, { has: page.locator(LOOKS[look].name, { hasText: new RegExp(`^${name}$`) }) });

/** Atmosphere has both lists on its page, so a grip is found inside its own row. */
const grip = (page: Page, look: Look, name: string) => row(page, look, name).getByRole('button', { name: `Move ${name}` });

/** Takes `name` by its grip and holds it over the top or bottom part of `over`. */
async function drag(page: Page, look: Look, name: string, over: string, part: 'top' | 'bottom') {
  await row(page, look, name).scrollIntoViewIfNeeded();
  const to = (await row(page, look, over).boundingBox())!;
  await row(page, look, name).hover();
  await grip(page, look, name).hover();
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height * (part === 'top' ? 0.2 : 0.8), { steps: 8 });
}

const START = ['agent-hub', 'clean-slate', 'orbit-watch', 'weather-loom'];

describe.concurrent.each(['Atmosphere', 'Classic'] as const)('Put the repo list in my own order: %s', (look) => {
  it('Drag to reorder', async (test) => {
    const page = await app(test, look);
    expect(await names(page, look)).toEqual(START);
    await drag(page, look, 'orbit-watch', 'agent-hub', 'top');
    expect(await page.locator('.gap-before').count()).toBe(1); // where it will land
    await page.mouse.up();
    expect(await names(page, look)).toEqual(['orbit-watch', 'agent-hub', 'clean-slate', 'weather-loom']);
    await drag(page, look, 'orbit-watch', 'weather-loom', 'bottom');
    await page.mouse.up();
    expect(await names(page, look)).toEqual(['agent-hub', 'clean-slate', 'weather-loom', 'orbit-watch']);
    expect(await page.locator('.gap-before, .gap-after, .dragging').count()).toBe(0);
    expect(await page.locator('.stations [aria-pressed="true"], .repolist :checked').count()).toBe(0); // a drag doesn't also pick the repo
  }, 60_000);

  it('Escape puts it back, and the arrow keys move it', async (test) => {
    const page = await app(test, look);
    await drag(page, look, 'orbit-watch', 'agent-hub', 'top');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await names(page, look)).toEqual(START);
    const orbit = grip(page, look, 'orbit-watch');
    await orbit.focus();
    await page.keyboard.press('ArrowUp');
    expect(await names(page, look)).toEqual(['agent-hub', 'orbit-watch', 'clean-slate', 'weather-loom']);
    expect(await orbit.evaluate((g) => g === document.activeElement)).toBe(true);
    await page.keyboard.press('ArrowDown');
    expect(await names(page, look)).toEqual(START);
  }, 60_000);
});

describe.concurrent('Put the repo list in my own order', () => {
  it('The order is kept', async (test) => {
    const page = await app(test, 'Atmosphere');
    await drag(page, 'Atmosphere', 'weather-loom', 'agent-hub', 'top');
    await page.mouse.up();
    const mine = ['weather-loom', 'agent-hub', 'clean-slate', 'orbit-watch'];
    expect(await names(page, 'Atmosphere')).toEqual(mine);
    await page.waitForTimeout(1500); // the browser build writes its database to disk a moment later
    await page.reload(); // a restart
    await show(page, 'Atmosphere');
    expect(await names(page, 'Atmosphere')).toEqual(mine);
    await show(page, 'Classic');
    expect(await names(page, 'Classic')).toEqual(mine);
  }, 60_000);

  it('A new repo goes last', async (test) => {
    const page = await app(test, 'Classic');
    const add = async (name: string) => {
      await page.getByRole('textbox', { name: /Add a repository/ }).fill(name);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await row(page, 'Classic', name.split('/')[1]!).waitFor();
      await page.waitForTimeout(500);
    };
    const remove = async (name: string) => {
      await page.getByRole('button', { name: `Remove demo/${name} from this app` }).click();
      await page.getByRole('button', { name: 'Confirm remove' }).click();
      await row(page, 'Classic', name).waitFor({ state: 'detached' });
    };
    await drag(page, 'Classic', 'weather-loom', 'agent-hub', 'top');
    await page.mouse.up();
    // Both would sit higher by name, and one was in my order before.
    await remove('weather-loom');
    await remove('clean-slate');
    expect(await names(page, 'Classic')).toEqual(['agent-hub', 'orbit-watch']);
    await add('demo/weather-loom');
    await add('demo/clean-slate');
    expect(await names(page, 'Classic')).toEqual(['agent-hub', 'orbit-watch', 'weather-loom', 'clean-slate']);
  }, 60_000);

  it('A new repo goes last, also when my order was made in the demo', () => {
    const shown = ['b', 'c'].map((id) => ({ id }));
    const order = addLast(['demo/x'], shown, 'a');
    expect(inOrder([{ id: 'a' }, ...shown], order).map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(addLast([], shown, 'a')).toEqual([]); // no order of my own yet: the usual one stays
    expect(addLast(['a', 'b'], shown, 'a')).toEqual(['a', 'b']);
  });

  it('lands where the pointer is after the page scrolls during a drag', async (test) => {
    const page = await app(test, 'Atmosphere', { width: 1000, height: 700 }); // narrow, so the page scrolls and not the list
    await row(page, 'Atmosphere', 'orbit-watch').scrollIntoViewIfNeeded();
    await grip(page, 'Atmosphere', 'agent-hub').hover();
    const before = (await row(page, 'Atmosphere', 'agent-hub').boundingBox())!;
    await page.mouse.down();
    await page.evaluate(() => window.scrollBy({ top: 120, behavior: 'instant' }));
    const after = (await row(page, 'Atmosphere', 'agent-hub').boundingBox())!;
    expect(before.y - after.y).toBeGreaterThan(60); // it did scroll
    const last = (await row(page, 'Atmosphere', 'weather-loom').boundingBox())!;
    await page.mouse.move(last.x + last.width * 0.8, last.y + last.height * 0.6, { steps: 4 });
    await page.mouse.up();
    expect(await names(page, 'Atmosphere')).toEqual(['clean-slate', 'orbit-watch', 'weather-loom', 'agent-hub']);
  }, 60_000);

  it('keeps the usual order until I make my own, and ignores a saved order that makes no sense', () => {
    const repos = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(inOrder(repos, [])).toEqual(repos);
    expect(inOrder(repos, ['c', 'gone', 'a']).map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(cleanOrder('a')).toEqual([]);
    expect(cleanOrder(['a', 3, 'a', null, 'b'])).toEqual(['a', 'b']);
  });
});
