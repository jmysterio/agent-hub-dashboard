// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SqlDb } from '../../core/db/sqldb';
import { openSqlJs } from '../../core/db/sqljs';
import { inBrowser } from '../../testing/browser';
import { App } from '../App';

// Scenario names match docs/requirements/features/atmosphere-look.feature.

const wasm = readFileSync(resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'));
const wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer;

beforeAll(() => void openSqlJs({ wasmBinary }));
beforeEach(() => {
  // jsdom draws nothing, so these tests cover what the look says and does. The drawing itself is checked in a real browser.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  vi.stubGlobal('Image', class { onload?: () => void; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.look;
});

type Open = () => Promise<SqlDb>;
async function fresh(): Promise<Open> {
  const db = await openSqlJs({ wasmBinary });
  return () => Promise.resolve(db);
}
const LONG = { timeout: 15_000 };
const synced = () => waitFor(() => expect(screen.getAllByText(/Synced (just now|\d+ min ago)/).length).toBeGreaterThan(0), LONG);
const needs = () => screen.findByRole('region', { name: 'Needs you' }, LONG);

async function atmosphere(open?: Open) {
  const user = userEvent.setup();
  render(<App open={open ?? (await fresh())} />);
  await user.click(await screen.findByRole('button', { name: 'Atmosphere' }, LONG));
  await needs();
  await synced();
  return user;
}
/** Uses the fixture controls, then syncs. */
async function upstream(user: ReturnType<typeof userEvent.setup>, button: string) {
  if (!screen.queryByRole('region', { name: 'Fixture controls' })) await user.click(screen.getByRole('button', { name: 'Fixtures' }));
  await user.click(screen.getByRole('button', { name: button }));
  await user.click(screen.getByRole('button', { name: 'Refresh' }));
}
const layer = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}, \\d+ stor`) });
const count = (name: string) => Number(/(\d+) stor/.exec(layer(name).getAttribute('aria-label')!)![1]);
const weather = () => document.querySelector('.a-top .now span')!.textContent;
const news = () => document.querySelector('.atmo > .sr[role="status"]')!.textContent;
const pictures = () => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.stations [data-repo]')].map((li) => [li.dataset.repo!, li.querySelector<HTMLElement>('img')?.dataset.picture ?? null]));

describe('Atmosphere look', () => {
  it('Switch looks and keep the choice', async () => {
    const open = await fresh();
    const user = userEvent.setup();
    const first = render(<App open={open} />);
    await screen.findByRole('region', { name: 'Attention required' }, LONG);
    await synced();
    // Leave the classic look in a state worth remembering.
    await user.click(within(screen.getByRole('region', { name: 'System check' })).getByRole('button', { name: /Collapse|Expand/ }));
    const systemCheck = within(screen.getByRole('region', { name: 'System check' })).getByRole('button', { name: /Collapse|Expand/ }).textContent;
    const repos = [...document.querySelectorAll('.repolist .name')].map((x) => x.textContent);

    await user.click(screen.getByRole('button', { name: 'Atmosphere' }));
    await needs();
    expect(screen.queryByRole('region', { name: 'Attention required' })).toBeNull();
    expect(document.documentElement.dataset.look).toBe('atmosphere');
    expect([...document.querySelectorAll('.stations .name')].map((x) => x.textContent)).toEqual(repos);
    expect(['Planning', 'Backlog', 'Ready to build', 'In progress', 'Review ready', 'Done', 'Unclassified'].reduce((n, l) => n + count(l), 0)).toBe(19);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Atmosphere' }));
    first.unmount();

    render(<App open={open} />); // a restart that keeps its data
    await needs();
    expect(screen.getByRole('button', { name: 'Atmosphere' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Classic' }));
    for (const name of ['Horizon', 'Repositories', 'Attention required', 'Pull requests', 'Story lifecycle', 'Lifecycle spectrum', 'Pipeline health', 'Release monitor', 'Agent status', 'Priorities', 'System check']) expect(screen.getByRole('region', { name })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'System check' })).getByRole('button', { name: /Collapse|Expand/ }).textContent).toBe(systemCheck);
    expect(document.documentElement.dataset.look).toBe('classic');
  }, 40_000);

  // docs/requirements/features/atmosphere-title.feature
  it('The title follows the look', async () => {
    const user = userEvent.setup();
    render(<App open={await fresh()} />);
    await screen.findByRole('region', { name: 'Attention required' }, LONG);
    const title = () => screen.getByRole('heading', { level: 1 }).textContent;
    expect(title()).toBe('NEON//OPS');
    await user.click(screen.getByRole('button', { name: 'Atmosphere' }));
    await needs();
    expect(title()).toBe('Atmosphere');
    await user.click(screen.getByRole('button', { name: 'Classic' }));
    await screen.findByRole('region', { name: 'Attention required' }, LONG);
    expect(title()).toBe('NEON//OPS');
  }, 40_000);

  it('The weather follows what needs me', async () => {
    const user = await atmosphere();
    const list = within(await needs()).getAllByRole('listitem');
    expect(list.length).toBeGreaterThanOrEqual(8);
    expect(weather()).toBe('Storm');
    expect(screen.getByText(`${list.length} things need you`)).toBeTruthy();
    // clean-slate has nothing waiting. Showing only that repository clears the sky.
    await user.click(screen.getByRole('button', { name: /^clean-slate/ }));
    await waitFor(() => expect(weather()).toBe('Clear'));
    expect(screen.getByText('Clear skies. Nothing needs you.')).toBeTruthy();
    expect(news()).toBe(''); // choosing repositories is not news
    await user.click(within(screen.getByRole('region', { name: 'Repository monitors' })).getByRole('button', { name: 'Show all repositories' }));
    await waitFor(() => expect(weather()).toBe('Storm'));
  }, 40_000);

  it('Nothing is known yet', async () => {
    const user = await atmosphere();
    // Take GitHub away, remove everything, then add one repository that can never finish its first sync.
    await user.click(screen.getByRole('button', { name: 'Fixtures' }));
    await user.click(screen.getByRole('button', { name: 'Go offline' }));
    for (let left = 4; left > 0; left--) {
      await user.click(screen.getAllByRole('button', { name: /^Remove .* from this app$/ })[0]!);
      await user.click(screen.getByRole('button', { name: 'Confirm remove' }));
      await waitFor(() => expect(document.querySelectorAll('.stations [data-repo]').length).toBe(left - 1));
    }
    expect(weather()).toBe('Fog');
    expect(screen.getByText('Nothing watched yet')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Add a repository' }));
    await user.type(screen.getByRole('textbox', { name: 'Add a repository' }), 'demo/clean-slate{Enter}');
    await waitFor(() => expect(document.querySelectorAll('.stations [data-repo]').length).toBe(1), LONG);
    await waitFor(() => expect(screen.getByText('Waiting for the first sync')).toBeTruthy());
    expect(weather()).toBe('Fog');
    expect(pictures()).toEqual({ 'demo/clean-slate': null });
    expect(screen.queryByText(/Clear skies/)).toBeNull();
  }, 40_000);

  it('A story moves', async () => {
    const user = await atmosphere();
    const [ready, building] = [count('Ready to build'), count('In progress')];
    await upstream(user, 'Start building Telemetry export');
    await waitFor(() => expect(news()).toBe('Lightning. Work started on Telemetry export.'), LONG);
    expect([count('Ready to build'), count('In progress')]).toEqual([ready - 1, building + 1]);
    expect(within(layer('In progress')).getByRole('button', { name: 'Telemetry export' }).closest('li')!.className).toBe('fresh');
  }, 40_000);

  // docs/requirements/features/animations-wait-for-me.feature
  it('Hidden, the news waits, and it plays when I come back', async () => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const setHidden = (on: boolean) => act(() => { hidden = on; document.dispatchEvent(new Event('visibilitychange')); });
    try {
      const user = await atmosphere();
      const building = count('In progress');
      setHidden(true);
      expect(document.documentElement.hasAttribute('data-away')).toBe(true);
      await upstream(user, 'Start building Telemetry export');
      await waitFor(() => expect(count('In progress')).toBe(building + 1), LONG); // the facts never wait
      expect(news()).toBe('');
      setHidden(false);
      expect(document.documentElement.hasAttribute('data-away')).toBe(false);
      expect(news()).toBe('Lightning. Work started on Telemetry export.');
      await user.click(screen.getByRole('button', { name: 'Classic' }));
      setHidden(true);
      expect(document.documentElement.hasAttribute('data-away')).toBe(true);
    } finally {
      delete (document as { hidden?: boolean }).hidden;
      document.documentElement.removeAttribute('data-away');
    }
  }, 40_000);

  it('A task is completed', async () => {
    const user = await atmosphere();
    await waitFor(() => expect(Object.values(pictures()).every(Boolean)).toBe(true));
    const before = pictures();
    expect(new Set(Object.values(before)).size).toBe(4);
    await upstream(user, 'Merge orbit-watch PR #21');
    await waitFor(() => expect(news()).toBe('Orbit decay alerts settled on the sea floor. The orbit-watch monitor changed.'), LONG);
    const after = pictures();
    expect(after['demo/orbit-watch']).not.toBe(before['demo/orbit-watch']);
    expect({ ...after, 'demo/orbit-watch': null }).toEqual({ ...before, 'demo/orbit-watch': null });
    // Another sync with no news keeps the new picture.
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await synced();
    expect(pictures()).toEqual(after);
  }, 40_000);

  it('keeps each picture after a restart, and notices a story finished in the classic look', async () => {
    const open = await fresh();
    const user = await atmosphere(open);
    await waitFor(() => expect(Object.values(pictures()).every(Boolean)).toBe(true));
    const before = pictures();
    await user.click(screen.getByRole('button', { name: 'Classic' }));
    await upstream(user, 'Merge orbit-watch PR #21');
    await waitFor(() => expect(screen.getByRole('region', { name: /^Done/ }).querySelector('[data-story="orbit-decay-alerts"]')).toBeTruthy(), LONG);
    cleanup();
    render(<App open={open} />);
    await user.click(await screen.findByRole('button', { name: 'Atmosphere' }, LONG));
    await needs();
    await waitFor(() => expect(pictures()['demo/orbit-watch']).not.toBe(before['demo/orbit-watch']));
    expect({ ...pictures(), 'demo/orbit-watch': null }).toEqual({ ...before, 'demo/orbit-watch': null });
  }, 40_000);

  it('A repository is added', async () => {
    const user = await atmosphere();
    await user.click(screen.getByRole('button', { name: /^Remove demo\/weather-loom from this app$/ }));
    await user.click(screen.getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => expect(Object.keys(pictures()).length).toBe(3));
    const before = pictures();
    await user.click(screen.getByRole('button', { name: 'Add a repository' }));
    await user.type(screen.getByRole('textbox', { name: 'Add a repository' }), 'not a repository{Enter}');
    expect(screen.getByRole('alert').textContent).toContain('Use owner/name');
    await user.clear(screen.getByRole('textbox', { name: 'Add a repository' }));
    await user.type(screen.getByRole('textbox', { name: 'Add a repository' }), 'demo/weather-loom{Enter}');
    await waitFor(() => expect(pictures()['demo/weather-loom']).toBeTruthy(), LONG);
    expect(news()).toBe('weather-loom is on the air.');
    expect(new Set(Object.values(pictures())).size).toBe(4);
    expect(pictures()).toMatchObject(before);
  }, 40_000);

  it('The priorities show, read only', async () => {
    const user = await atmosphere();
    const box = screen.getByRole('region', { name: 'Priorities' });
    expect(within(box).getByText(/Updated 2026-12-19/)).toBeTruthy();
    const rows = within(box).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows[1]!.textContent).toBe('1.Fix the failing Rulebook check.');
    expect(rows[3]!.textContent).toBe('2.Weather Loom: move it to the newest Agent Hub.');
    expect(within(rows[3]!).getByText('Weather Loom').tagName).toBe('B');
    expect(rows[0]!.textContent).toContain('Orbit Watch (orbit-watch)'); // no stray marks
    expect(screen.queryByRole('region', { name: 'Activity' })).toBeNull();
    expect(box.textContent).not.toMatch(/First sync|Synced/); // the old feed
    // Read only
    const list = box.querySelector('.priorities')!;
    expect(list.querySelector('a, button, input, textarea, select, [contenteditable]')).toBeNull();
    const before = list.innerHTML;
    await user.click(rows[4]!);
    await user.keyboard('x');
    expect(list.innerHTML).toBe(before);
  }, 40_000);

  it('Reduced motion and no WebGL', async () => {
    // There is no WebGL in jsdom, and here the system asks for no motion too.
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
    const frames = vi.spyOn(window, 'requestAnimationFrame');
    const user = await atmosphere();
    await waitFor(() => expect(document.querySelector('.photos-still')).toBeTruthy());
    await act(() => new Promise((r) => setTimeout(r, 100)));
    frames.mockClear();
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(frames).not.toHaveBeenCalled(); // nothing moves by itself
    await upstream(user, 'Start building Telemetry export');
    await waitFor(() => expect(news()).toBe('Lightning. Work started on Telemetry export.'), LONG);
    expect(within(layer('In progress')).getByRole('button', { name: 'Telemetry export' })).toBeTruthy();
  }, 40_000);

  it('The releases box lists each repo and its Agent Hub version', async () => {
    await atmosphere();
    const box = screen.getByRole('region', { name: 'Releases' });
    const rows = within(within(box).getByRole('list', { name: 'Agent Hub version by repository' })).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual(['weather-loomv2026.12.17d, v2026.12.19 is out', 'agent-hubAgent Hub itself, v2026.12.19', 'clean-slateDoesn’t follow Agent Hub', 'orbit-watchv2026.12.19, newest']);
    expect(within(rows[0]!).getByRole('img', { name: 'Behind' }).className).toBe('lamp wait');
    expect(within(rows[3]!).getByRole('img', { name: 'On the newest' }).className).toBe('lamp ok');
    // The drawing still shows releases, so its facts stay readable to a screen reader.
    expect(within(within(box).getByRole('table', { name: 'Releases by repository' })).getByRole('row', { name: 'orbit-watch Release held' })).toBeTruthy();
  }, 40_000);

  it('Many repos scroll', async () => {
    await atmosphere();
    const list = screen.getByRole('list', { name: 'Agent Hub version by repository' });
    expect(list.tabIndex).toBe(0); // so the arrow keys scroll it too
    // The real list and its real styles, with 24 repos in it, in a real browser: jsdom has no layout.
    const row = list.querySelector('li')!;
    for (let n = list.children.length; n < 24; n++) {
      const more = row.cloneNode(true) as HTMLElement;
      more.querySelector('b')!.textContent = `repo-${n}`;
      list.append(more);
    }
    const seen = inBrowser<{ box: number; content: number; before: boolean; after: boolean }>({
      css: readFileSync(resolve(process.cwd(), 'src/ui/atmosphere/atmosphere.css'), 'utf8'),
      body: `<div class="atmo">${list.outerHTML}</div>`,
      script: `
        const list = document.querySelector('.rels');
        const shows = () => { const [l, r] = [list, list.lastElementChild].map((e) => e.getBoundingClientRect()); return r.top >= l.top && r.bottom <= l.bottom + 1; };
        const before = shows();
        list.scrollTop = list.scrollHeight;
        return { box: list.clientHeight, content: list.scrollHeight, before, after: shows() };`,
    });
    expect(seen.box).toBe(300);
    expect(seen.content).toBeGreaterThan(300);
    expect(seen).toMatchObject({ before: false, after: true }); // the last repo shows only after scrolling
  }, 60_000);

  it('opens a story from the list of things that need me, and says why it is there', async () => {
    const user = await atmosphere();
    await user.click(within(await needs()).getByRole('button', { name: /^Orbit decay alerts/ }));
    const card = screen.getByRole('region', { name: 'Story: Orbit decay alerts' });
    expect(within(card).getByText('QA failed this pull request, so it cannot merge.')).toBeTruthy();
    expect(within(card).getByText('Review ready')).toBeTruthy();
    expect(within(card).getByRole('link', { name: '#21' }).getAttribute('href')).toBe('https://github.com/demo/orbit-watch/pull/21');
    expect(within(layer('Review ready')).getByRole('button', { name: /Orbit decay alerts/ }).getAttribute('aria-pressed')).toBe('true');
    await user.click(within(card).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Story: Orbit decay alerts' })).toBeNull();
  }, 40_000);

  it('says when a sync failed instead of showing old data as new', async () => {
    const user = await atmosphere();
    await user.click(screen.getByRole('button', { name: 'Fixtures' }));
    await user.click(screen.getByRole('button', { name: 'Go offline' }));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.getAllByText(/Sync failed for 4 repositories/).length).toBeGreaterThan(0), LONG);
    expect(screen.getAllByText(/^sync failed/).length).toBe(4);
  }, 40_000);

  it('only links to github.com, safely, and never claims an agent is working', async () => {
    await atmosphere();
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')];
    expect(links.length).toBeGreaterThan(10);
    for (const a of links) {
      expect(a.href).toMatch(/^https:\/\/github\.com\//);
      expect(a.rel).toContain('noopener');
      expect(a.target).toBe('_blank');
    }
    expect(screen.getAllByText('No signal').length).toBe(document.querySelectorAll('.crew li').length - 1); // all but Jesse, who has a scope
    expect(document.querySelector('.crew')!.textContent).not.toMatch(/Status: (Working|Active|Busy)/i);
  }, 40_000);
});
