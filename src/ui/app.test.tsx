// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { openSqlJs } from '../core/db/sqljs';
import type { SqlDb } from '../core/db/sqldb';
import { App } from './App';
import { smoothPath } from './SpectrumPanel';

const wasm = readFileSync(resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'));
const wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer;

afterEach(cleanup);
beforeAll(() => {
  // jsdom has no WebGL. Say so quietly, so the Horizon shows its plain fallback and the log stays clean.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  return void openSqlJs({ wasmBinary });
});

/** A fresh in-memory database and the opener App takes. The same opener returns the same runtime, like a restart that keeps its data. */
async function fresh(): Promise<{ db: SqlDb; open: () => Promise<SqlDb> }> {
  const db = await openSqlJs({ wasmBinary });
  return { db, open: () => Promise.resolve(db) };
}

const region = (name: string) => screen.getByRole('region', { name });
async function boot(open: () => Promise<SqlDb>) {
  const user = userEvent.setup();
  render(<App open={open} />);
  await screen.findByRole('region', { name: 'Attention required' }, { timeout: 10_000 });
  await waitFor(() => expect(screen.getByText(/Synced (just now|\d+ min ago)/)).toBeTruthy(), { timeout: 15_000 });
  return user;
}
const countText = () => within(region('Attention required')).getByLabelText(/items need you/).textContent!;

describe('NEON//OPS dashboard in fixture mode', () => {
  it('boots from the fixtures, syncs, and shows every panel with honest numbers', async () => {
    const { open } = await fresh();
    await boot(open);
    expect(screen.getByText('Fixture mode')).toBeTruthy();
    expect(screen.getByText(/Synced (just now|\d+ min ago)/)).toBeTruthy();
    expect(screen.getByText(/API [\d,]+ left/)).toBeTruthy();
    for (const name of ['Horizon', 'Repositories', 'Attention required', 'Pull requests', 'Story lifecycle', 'Lifecycle spectrum', 'Pipeline health', 'Release monitor', 'Agent status', 'Activity', 'System check']) expect(region(name)).toBeTruthy();
    const n = Number(countText());
    expect(n).toBeGreaterThan(5);
    expect(within(region('Horizon')).getByText(`${n} items need you`)).toBeTruthy();
    expect(within(region('Attention required')).getAllByRole('listitem').length).toBe(n);
    expect(within(region('Story lifecycle')).getByText('19 stories in 4 repositories')).toBeTruthy();
  });

  it('never asks for a credential or offers a way to enter one', async () => {
    const { open } = await fresh();
    await boot(open);
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.queryByText(/personal access token|paste.*token|enter.*token/i)).toBeNull();
  });

  it('only links to github.com, safely', async () => {
    const { open } = await fresh();
    await boot(open);
    const links = [...document.querySelectorAll('a[href]')] as HTMLAnchorElement[];
    expect(links.length).toBeGreaterThan(10);
    for (const a of links) {
      expect(a.href).toMatch(/^https:\/\/github\.com\//);
      expect(a.rel).toContain('noopener');
      expect(a.target).toBe('_blank');
    }
  });

  it('expands and collapses panels independently, and remembers it across a restart', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    const attention = () => region('Attention required');
    const kanban = () => region('Story lifecycle');
    await user.click(within(attention()).getByRole('button', { name: 'Collapse' }));
    expect(within(attention()).getByRole('button', { name: 'Expand' }).getAttribute('aria-expanded')).toBe('false');
    expect(within(kanban()).getByRole('button', { name: 'Collapse' }).getAttribute('aria-expanded')).toBe('true'); // others stay open
    await user.click(within(region('Activity')).getByRole('button', { name: 'Expand' }));
    cleanup();
    await boot(open);
    expect(within(region('Attention required')).getByRole('button', { name: 'Expand' })).toBeTruthy();
    expect(within(region('Activity')).getByRole('button', { name: 'Collapse' })).toBeTruthy();
    expect(within(region('Story lifecycle')).getByRole('button', { name: 'Collapse' })).toBeTruthy();
  });

  it('shows all, one, or two repositories combined, and a third pick replaces the oldest', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    const nav = screen.getByRole('navigation', { name: 'Dashboard mode' });
    const pick = (name: string) => user.click(screen.getByRole('checkbox', { name: `Show demo/${name}` }));
    await pick('orbit-watch');
    expect(within(nav).getByText('1 repository').className).toBe('on');
    expect(within(region('Story lifecycle')).getByText('10 stories in 1 repository')).toBeTruthy();
    await pick('weather-loom');
    expect(within(nav).getByText('2 selected').className).toBe('on');
    const kanban = region('Story lifecycle');
    expect(within(kanban).getByText('16 stories in 2 repositories')).toBeTruthy();
    for (const card of kanban.querySelectorAll('.card')) expect(card.querySelector('.meta .chip')!.textContent).toMatch(/orbit-watch|weather-loom/); // every card names its repo
    await pick('agent-hub');
    expect((screen.getByRole('checkbox', { name: 'Show demo/orbit-watch' }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('checkbox', { name: 'Show demo/weather-loom' }) as HTMLInputElement).checked).toBe(true);
    await user.click(within(nav).getByRole('button', { name: 'All repositories' }));
    expect(within(region('Story lifecycle')).getByText('19 stories in 4 repositories')).toBeTruthy();
  });

  it('keeps the selection across a restart and does not reset panel state when it changes', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    await user.click(within(region('Pull requests')).getByRole('button', { name: 'Collapse' }));
    await user.click(screen.getByRole('checkbox', { name: 'Show demo/weather-loom' }));
    expect(within(region('Pull requests')).getByRole('button', { name: 'Expand' })).toBeTruthy();
    cleanup();
    await boot(open);
    expect((screen.getByRole('checkbox', { name: 'Show demo/weather-loom' }) as HTMLInputElement).checked).toBe(true);
    expect(within(region('Story lifecycle')).getByText('6 stories in 1 repository')).toBeTruthy();
  });

  it('filters and searches stories, and opens a card to show the evidence behind its column', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    const kanban = () => region('Story lifecycle');
    await user.selectOptions(within(kanban()).getByRole('combobox', { name: 'Status' }), 'Unclassified');
    expect(within(kanban()).getByText('1 of 19 stories in 4 repositories')).toBeTruthy();
    const ghost = kanban().querySelector('[data-story="ghost-story"]') as HTMLElement;
    expect(ghost).toBeTruthy();
    await user.click(within(ghost).getByRole('button', { name: /Hurricane hall of fame/ }));
    expect(within(ghost).getByText('Evidence')).toBeTruthy();
    expect(within(ghost).getByText('Missing')).toBeTruthy();
    await user.click(within(kanban()).getByRole('button', { name: 'Clear filters' }));
    await user.type(within(kanban()).getByRole('searchbox', { name: 'Search stories' }), 'decay');
    expect(kanban().querySelectorAll('.card').length).toBe(1);
    expect(kanban().querySelector('[data-story="orbit-decay-alerts"]')).toBeTruthy();
    await user.clear(within(kanban()).getByRole('searchbox', { name: 'Search stories' }));
    await user.selectOptions(within(kanban()).getByRole('combobox', { name: 'Agent' }), 'Hyma');
    for (const card of kanban().querySelectorAll('.col .card')) expect(card.closest('.col')!.getAttribute('aria-label')).toMatch(/^Review ready/);
  });

  it('lists the six lifecycle columns and an Unclassified tray, with no seventh column', async () => {
    const { open } = await fresh();
    await boot(open);
    const kanban = region('Story lifecycle');
    const heads = [...kanban.querySelectorAll('.col h3')].map((h) => h.firstChild!.textContent!.trim());
    expect(heads).toEqual(['Planning', 'Backlog', 'Ready to build', 'In progress', 'Review ready', 'Done']);
    expect(within(kanban).getByRole('region', { name: /^Unclassified/ })).toBeTruthy();
  });

  it('shows failed sync honestly: keeps the last good data, says which repo, and recovers', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    const before = countText();
    await user.click(screen.getByRole('button', { name: 'Fixtures' }));
    const drawer = region('Fixture controls');
    await user.click(within(drawer).getByRole('button', { name: 'orbit-watch' }));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.getByText(/Sync failed for 1 repository\. Showing last good data/)).toBeTruthy(), { timeout: 10_000 });
    expect(countText()).toBe(before); // data did not vanish
    const repos = region('Repositories');
    expect(within(repos).getByText(/sync failed \(GitHub had a problem/)).toBeTruthy();
    expect(within(repos).getByText(/Showing last good data/)).toBeTruthy();
    await user.click(within(drawer).getByRole('button', { name: 'orbit-watch' }));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.getByText(/Synced (just now|\d+ min ago)/)).toBeTruthy(), { timeout: 10_000 });
    expect(screen.queryByText(/Sync failed for/)).toBeNull();
  });

  it('labels data stale when time passes, and when the network is offline', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    await user.click(screen.getByRole('button', { name: 'Fixtures' }));
    const drawer = region('Fixture controls');
    await user.click(within(drawer).getByRole('button', { name: '+1 hour' }));
    await waitFor(() => expect(screen.getByText(/Stale: last sync 1 h ago/)).toBeTruthy());
    expect(countText()).toMatch(/^\d\d$/); // still showing data
    await user.click(within(drawer).getByRole('button', { name: 'Go offline' }));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.getByText(/Sync failed for 4 repositories/)).toBeTruthy(), { timeout: 10_000 });
  });

  it('notices an upstream change on the next refresh, moves the story, and records the event', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    const attn = () => region('Attention required');
    expect(within(attn()).getAllByText(/Orbit decay alerts/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Fixtures' }));
    await user.click(within(region('Fixture controls')).getByRole('button', { name: 'Merge orbit-watch PR #21' }));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(within(attn()).queryAllByText(/#21 Orbit decay alerts/).length).toBe(0), { timeout: 10_000 });
    const col = (name: RegExp) => within(region('Story lifecycle')).getByRole('region', { name });
    expect(col(/^Done/).querySelector('[data-story="orbit-decay-alerts"]')).toBeTruthy();
    await user.click(within(region('Activity')).getByRole('button', { name: 'Expand' }));
    expect(within(region('Activity')).getAllByText(/orbit-decay-alerts|#21/).length).toBeGreaterThan(0);
  });

  it('adds a repository from the fixtures, rejects nonsense, and removes it only after confirmation', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    const repos = () => region('Repositories');
    await user.click(within(repos()).getByRole('button', { name: 'Remove demo/clean-slate from this app' }));
    expect(within(repos()).getByText(/Nothing changes on GitHub/)).toBeTruthy();
    expect(within(repos()).getByRole('checkbox', { name: 'Show demo/clean-slate' })).toBeTruthy(); // not gone yet
    await user.click(within(repos()).getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => expect(within(repos()).queryByRole('checkbox', { name: 'Show demo/clean-slate' })).toBeNull());
    await user.type(within(repos()).getByLabelText(/Add a repository/), 'not a repo');
    await user.click(within(repos()).getByRole('button', { name: 'Add' }));
    expect(await within(repos()).findByRole('alert')).toBeTruthy();
    await user.click(within(repos()).getByRole('button', { name: 'demo/clean-slate' }));
    await waitFor(() => expect(within(repos()).getByRole('checkbox', { name: 'Show demo/clean-slate' })).toBeTruthy());
  });

  it('shows the Horizon as a plain panel without WebGL, and its mood follows the attention count', async () => {
    const { open } = await fresh();
    await boot(open);
    const stage = region('Horizon').querySelector('.horizon-stage') as HTMLElement;
    expect(stage.dataset.mood).toBe('dusk');
    expect(stage.dataset.webgl).toBe('off');
    expect(stage.getAttribute('aria-label')).toContain('items need you');
    expect(region('Horizon').querySelector('canvas')).toBeNull();
  });

  it('draws the lifecycle spectrum from the same counts the Kanban columns show', async () => {
    const { open } = await fresh();
    await boot(open);
    const label = region('Lifecycle spectrum').querySelector('svg')!.getAttribute('aria-label')!;
    const kanban = region('Story lifecycle');
    for (const h of kanban.querySelectorAll('.col h3')) {
      const name = h.firstChild!.textContent!.trim();
      const n = h.querySelector('b')!.textContent!;
      expect(label).toContain(`${name} ${n},`.replace(/,$/, ''));
    }
    expect(label).toContain('Unclassified 1');
    expect(region('Lifecycle spectrum').querySelectorAll('.ridge').length).toBe(4); // one ridge per repository
    expect(smoothPath([[0, 0]])).toBe('');
    expect(smoothPath([[0, 10], [10, 0], [20, 10]])).toMatch(/^M0\.0 10\.0 C.* C.*$/);
  });

  it('shows the app clock in the header', async () => {
    const { open } = await fresh();
    await boot(open);
    expect(screen.getByTitle(/Fixture clock/).textContent).toMatch(/^\d\d:\d\d UTC$/);
  });

  it('shows pipeline health, the release waiting to ship, and agent status as Unknown with the reason', async () => {
    const { open } = await fresh();
    await boot(open);
    const pipeline = within(region('Pipeline health')).getAllByRole('listitem');
    expect(pipeline[0]!.textContent).toContain('Rulebook check'); // failures first
    expect(within(region('Pipeline health')).getByText(/failing/, { selector: '.amber-text' })).toBeTruthy();
    const releases = region('Release monitor');
    expect(within(releases).getByText('#26')).toBeTruthy();
    expect(within(releases).getByText('draft')).toBeTruthy();
    expect(within(releases).getByText('latest tag v2026.12.19')).toBeTruthy();
    const agents = region('Agent status');
    expect(within(agents).getAllByText('Status: Unknown')).toHaveLength(6);
    expect(within(agents).getByText(/No agent events yet/)).toBeTruthy();
  });

  it('gives every lamp a text label, so nothing is colour only', async () => {
    const { open } = await fresh();
    await boot(open);
    const lamps = [...document.querySelectorAll('.lamp')];
    expect(lamps.length).toBeGreaterThan(20);
    for (const l of lamps) expect(l.getAttribute('aria-label')?.length).toBeGreaterThan(1);
  });
});
