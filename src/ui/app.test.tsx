// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { openSqlJs } from '../core/db/sqljs';
import type { SqlDb } from '../core/db/sqldb';
import { fixedClock } from '../core/clock';
import { FixtureTransport } from '../core/github/fixture-transport';
import { DEMO_NOW, demoWorld } from '../fixtures/demo-world';
import type { ConnectionReport, Desktop } from '../app/platform';
import type { Dashboard } from '../core/dashboard';
import { App } from './App';
import earth from './atmosphere/art/earth.svg';
import { SyncBar } from './SyncBar';
import { fitName, smoothPath } from './SpectrumPanel';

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
    for (const name of ['Horizon', 'Repositories', 'Attention required', 'Pull requests', 'Story lifecycle', 'Lifecycle spectrum', 'Pipeline health', 'Release monitor', 'Agent status', 'Priorities', 'System check']) expect(region(name)).toBeTruthy();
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
    await user.click(within(region('System check')).getByRole('button', { name: 'Expand' }));
    cleanup();
    await boot(open);
    expect(within(region('Attention required')).getByRole('button', { name: 'Expand' })).toBeTruthy();
    expect(within(region('System check')).getByRole('button', { name: 'Collapse' })).toBeTruthy();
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

  it('shows what a sync could not read, under the repository it belongs to, so a missing permission is not silent', async () => {
    const { db, open } = await fresh();
    const user = await boot(open);
    const repos = region('Repositories');
    expect(within(repos).queryByText(/from the last sync/)).toBeNull(); // a clean sync says nothing
    const notes = ['check runs: not readable with this token (Resource not accessible by personal access token)', 'CI state comes from workflow runs instead of check runs.'];
    await db.batch([{ sql: "UPDATE sync_state SET warnings_json = ? WHERE repo_id = 'demo/orbit-watch'", params: [JSON.stringify(notes)] }]);
    await user.click(within(repos).getByRole('checkbox', { name: 'Show demo/orbit-watch' })); // any change reloads the view from the database
    const summary = await within(repos).findByText('2 notes from the last sync');
    expect(summary.closest('li')!.textContent).toContain('orbit-watch');
    for (const note of notes) expect(within(repos).getByText(note)).toBeTruthy();
    expect(within(repos).getAllByText(/from the last sync/)).toHaveLength(1); // only the repository that has notes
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

  it('notices an upstream change on the next refresh and moves the story', async () => {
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
    // The scene reports "no WebGL" from an effect, which React applies in a follow-up render. Wait for it instead of racing it.
    await waitFor(() => expect(stage.dataset.webgl).toBe('off'));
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

  it('The priorities show, read only', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    const box = region('Priorities');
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
  });

  // From docs/requirements/features/atmosphere-logo.feature.
  it('Atmosphere shows its Earth logo', async () => {
    const { open } = await fresh();
    const user = await boot(open);
    const logo = () => screen.getByRole('heading', { level: 1 }).querySelector('img')?.getAttribute('src');
    expect(logo()).toMatch(/icons\/128x128\.png/);
    await user.click(screen.getByRole('button', { name: 'Atmosphere' }));
    await screen.findByRole('heading', { level: 1, name: 'Atmosphere' });
    expect(logo()).toBe(earth);
    await user.click(screen.getByRole('button', { name: 'Classic' }));
    await screen.findByRole('heading', { level: 1, name: 'NEON//OPS' });
    expect(logo()).toMatch(/icons\/128x128\.png/);
  }, 40_000);

  it('shows the app clock in the header', async () => {
    const { open } = await fresh();
    await boot(open);
    expect(screen.getByTitle(/Fixture clock/).textContent).toMatch(/^\d\d:\d\d UTC$/);
  });

  it('Classic shows one row per repo', async () => {
    const { open } = await fresh();
    await boot(open);
    const releases = region('Release monitor');
    const rows = within(releases).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual(['weather-loomv2026.12.17d, v2026.12.19 is out', 'agent-hubAgent Hub itself, v2026.12.19', 'clean-slateDoesn’t follow Agent Hub', 'orbit-watchv2026.12.19, newest']);
    expect(within(rows[0]!).getByRole('img', { name: 'Behind' })).toBeTruthy();
    expect(within(rows[3]!).getByRole('img', { name: 'On the newest' })).toBeTruthy();
    expect(within(releases).getByText('1 behind', { selector: '.amber-text' })).toBeTruthy();
    expect(releases.textContent).not.toMatch(/latest tag|Release branches|#26|draft/); // the old list
  });

  it('shows pipeline health and agent status as Unknown with the reason', async () => {
    const { open } = await fresh();
    await boot(open);
    const pipeline = within(region('Pipeline health')).getAllByRole('listitem');
    expect(pipeline[0]!.textContent).toContain('Rulebook check'); // failures first
    expect(within(region('Pipeline health')).getByText(/failing/, { selector: '.amber-text' })).toBeTruthy();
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


/** A stand-in for the desktop bridge: a token store in memory and the made-up GitHub as the "live" transport. */
function fakeDesktop(options: { secure?: boolean; classicWrite?: boolean; /** Hold the Nth live request until release() is called, to look at a sync while it is still running. */ holdAt?: number } = {}) {
  let token: string | null = null;
  let calls = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const world = new FixtureTransport(demoWorld(), fixedClock(DEMO_NOW));
  const sent: string[] = [];
  const status = () => ({ store: options.secure === false ? 'in-memory (not secure, development only)' : 'Windows Credential Manager', secure: options.secure !== false, token_present: token !== null });
  const desktop: Desktop = {
    credentials: {
      status: async () => status(),
      setToken: async (t) => {
        sent.push(t);
        if (t.trim().length < 20) throw 'That does not look like a GitHub token. Tokens are 20 to 255 characters.';
        token = t.trim();
        return status();
      },
      clearToken: async () => {
        token = null;
        return status();
      },
      check: async (): Promise<ConnectionReport> => {
        const base = { token_present: token !== null, status: null, login: null, classic_scopes: null, can_write: false, expires: null, rate_remaining: null };
        if (token === null) return { ...base, ok: false, message: 'No token is stored.' };
        if (!token.startsWith('good')) return { ...base, ok: false, status: 401, message: 'GitHub does not accept this token. It may be mistyped, expired or revoked.' };
        return { ...base, ok: true, status: 200, login: 'tester', expires: '2027-03-01 00:00:00 UTC', rate_remaining: 4990, can_write: !!options.classicWrite, classic_scopes: options.classicWrite ? ['repo'] : null, message: 'Connected as tester.' };
      },
    },
    transport: {
      mode: 'live',
      get: async (path, o) => {
        if (options.holdAt && ++calls === options.holdAt) await gate;
        return world.get(path, o);
      },
    },
  };
  return { desktop, sent, token: () => token, release: () => release() };
}

async function bootWith(open: () => Promise<SqlDb>, desktop: Desktop | null) {
  const user = userEvent.setup();
  render(<App open={open} desktop={desktop} />);
  await screen.findByRole('region', { name: 'Attention required' }, { timeout: 10_000 });
  await waitFor(() => expect(screen.getByText(/Synced (just now|\d+ min ago)/)).toBeTruthy(), { timeout: 15_000 });
  return user;
}
const openConnection = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: /Open connection settings/ }));
  return region('Connection');
};
const GOOD = 'good_fake_token_for_tests_0123456789';

describe('Connection and live data', () => {
  it('in a browser, says why live needs the desktop app and offers no token field', async () => {
    const { open } = await fresh();
    const user = await bootWith(open, null);
    const panel = await openConnection(user);
    expect(within(panel).getByText(/needs the/i)).toBeTruthy();
    expect(within(panel).getByText('desktop app')).toBeTruthy();
    expect(panel.querySelector('input')).toBeNull();
    expect(within(panel).queryByText('Use live data')).toBeNull();
  });

  it('takes a token without ever showing it back, tests it, and only then offers live data', async () => {
    const { open } = await fresh();
    const { desktop, sent, token } = fakeDesktop();
    const user = await bootWith(open, desktop);
    const panel = await openConnection(user);

    const field = within(panel).getByLabelText('GitHub token') as HTMLInputElement;
    expect(field.type).toBe('password');
    expect(field.autocomplete).toBe('off');
    expect((within(panel).getByRole('button', { name: 'Use live data' }) as HTMLButtonElement).disabled).toBe(true);

    // A token that cannot be one is refused by Rust; the message shows, the field is emptied, nothing is stored.
    await user.type(field, 'short');
    await user.click(within(panel).getByRole('button', { name: 'Save and test' }));
    expect((await within(panel).findByRole('alert')).textContent).toMatch(/does not look like a GitHub token/);
    expect(field.value).toBe('');
    expect(token()).toBeNull();

    // A token GitHub rejects is stored but not usable: no live data yet.
    await user.type(field, 'bad_fake_token_for_tests_0123456789');
    await user.click(within(panel).getByRole('button', { name: 'Save and test' }));
    await within(panel).findByText(/does not accept this token/);
    expect((within(panel).getByRole('button', { name: 'Use live data' }) as HTMLButtonElement).disabled).toBe(true);

    // A good one connects.
    await user.type(within(panel).getByLabelText('Replace the token'), GOOD);
    await user.click(within(panel).getByRole('button', { name: 'Save and test' }));
    await within(panel).findByText('Connected as tester.');
    expect(within(panel).getByText('2027-03-01 00:00:00 UTC')).toBeTruthy();
    expect((within(panel).getByRole('button', { name: 'Use live data' }) as HTMLButtonElement).disabled).toBe(false);

    // The token went to the bridge and is nowhere on the page.
    expect(sent).toContain(GOOD);
    expect(document.body.innerHTML).not.toContain(GOOD);
    expect((within(panel).getByLabelText('Replace the token') as HTMLInputElement).value).toBe('');
  });

  it('switches to live data, starts empty, adds a repository GitHub can see, and goes back', async () => {
    const { open } = await fresh();
    const { desktop } = fakeDesktop();
    const user = await bootWith(open, desktop);
    expect(screen.getByText('Fixture mode')).toBeTruthy();
    expect(within(region('Story lifecycle')).getByText('19 stories in 4 repositories')).toBeTruthy();

    let panel = await openConnection(user);
    await user.type(within(panel).getByLabelText('GitHub token'), GOOD);
    await user.click(within(panel).getByRole('button', { name: 'Save and test' }));
    await within(panel).findByText('Connected as tester.');
    await user.click(within(panel).getByRole('button', { name: 'Use live data' }));
    expect(within(panel).getByRole('alertdialog').textContent).toMatch(/Nothing on GitHub changes/);
    await user.click(within(panel).getByRole('button', { name: 'Switch to live data' }));

    // Rebuilt in live mode: no fixtures, no invented data, honest empty states.
    await screen.findByRole('button', { name: /Live data. Open connection settings/ }, { timeout: 15_000 });
    expect(screen.queryByText('Fixtures')).toBeNull();
    expect(screen.queryByText('Fixture mode')).toBeNull();
    expect(within(region('Repositories')).getByText(/No repositories yet/)).toBeTruthy();
    expect(within(region('Attention required')).getByText(/No repositories are being watched yet/)).toBeTruthy();
    expect(within(region('Horizon')).getByText('Nothing watched yet')).toBeTruthy();

    // A repository GitHub cannot see is not added.
    const add = within(region('Repositories')).getByLabelText(/Add a repository/);
    await user.type(add, 'demo/not-a-real-one');
    await user.click(within(region('Repositories')).getByRole('button', { name: 'Add' }));
    expect((await within(region('Repositories')).findByRole('alert')).textContent).toMatch(/can.t see demo\/not-a-real-one/);

    // One it can see is added and synced.
    await user.clear(add);
    await user.type(add, 'demo/weather-loom');
    await user.click(within(region('Repositories')).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(within(region('Story lifecycle')).getByText('6 stories in 1 repository')).toBeTruthy(), { timeout: 15_000 });
    expect(within(region('Repositories')).queryByText(/No repositories yet/)).toBeNull();

    // And back: the demo list returns, the live list is remembered.
    panel = region('Connection');
    await user.click(screen.getByRole('button', { name: /Live data. Open connection settings/ }));
    await user.click(within(panel).getByRole('button', { name: 'Back to fixture data' }));
    await user.click(within(panel).getByRole('button', { name: 'Back to fixtures' }));
    await screen.findByText('Fixture mode', {}, { timeout: 15_000 });
    await waitFor(() => expect(within(region('Story lifecycle')).getByText('19 stories in 4 repositories')).toBeTruthy(), { timeout: 15_000 });
  });

  it('links to GitHub\'s own token form, pre-filled with read-only permissions and nothing that writes', async () => {
    const { open } = await fresh();
    const { desktop } = fakeDesktop();
    const user = await bootWith(open, desktop);
    const panel = await openConnection(user);
    const href = within(panel).getByRole('link', { name: /token form/ }).getAttribute('href')!;
    const url = new URL(href);
    expect(url.origin + url.pathname).toBe('https://github.com/settings/personal-access-tokens/new');
    const perms = Object.fromEntries([...url.searchParams].filter(([k]) => !['name', 'description', 'expires_in'].includes(k)));
    expect(perms).toEqual({ metadata: 'read', contents: 'read', pull_requests: 'read', issues: 'read', actions: 'read' });
    expect(Number(url.searchParams.get('expires_in'))).toBeGreaterThan(0); // a token that expires
    expect(url.searchParams.get('name')!.length).toBeLessThanOrEqual(40); // GitHub's limit
    expect(panel.textContent).not.toMatch(/\bChecks\b.*Read-only|Read-only.*\bChecks\b/);
  });

  it('shows how many requests a live sync has made while it runs, and nothing once it ends', async () => {
    const { open } = await fresh();
    const { desktop, release } = fakeDesktop({ holdAt: 8 });
    const user = await bootWith(open, desktop);
    const panel = await openConnection(user);
    await user.type(within(panel).getByLabelText('GitHub token'), GOOD);
    await user.click(within(panel).getByRole('button', { name: 'Save and test' }));
    await within(panel).findByText('Connected as tester.');
    await user.click(within(panel).getByRole('button', { name: 'Use live data' }));
    await user.click(within(panel).getByRole('button', { name: 'Switch to live data' }));
    await screen.findByRole('button', { name: /Live data. Open connection settings/ }, { timeout: 15_000 });

    await user.type(within(region('Repositories')).getByLabelText(/Add a repository/), 'demo/weather-loom');
    await user.click(within(region('Repositories')).getByRole('button', { name: 'Add' }));
    const header = document.querySelector('header.top') as HTMLElement;
    await within(header).findByText('Syncing weather-loom…', {}, { timeout: 10_000 });
    const detail = header.querySelector('.sync-detail') as HTMLElement;
    expect(detail.textContent).toMatch(/^\d+ requests?$/);
    expect(detail.getAttribute('aria-hidden')).toBe('true'); // the status region announces "Syncing weather-loom…", not every count
    expect(within(header).getByRole('status').textContent).toContain('Syncing weather-loom…');
    // Until the first sync lands, nothing may claim "all clear": the app knows nothing yet.
    expect(within(region('Attention required')).getByText(/Nothing is known yet: 1 repository has not finished a first sync/)).toBeTruthy();
    expect(within(region('Horizon')).getByText('Waiting for the first sync')).toBeTruthy();
    expect(within(region('Horizon')).queryByText('All clear')).toBeNull();
    expect(region('Horizon').querySelector('[role="img"]')!.getAttribute('aria-label')).toMatch(/waiting for the first sync/);

    release();
    await waitFor(() => expect(within(header).getByText(/Synced (just now|\d+ min ago)/)).toBeTruthy(), { timeout: 15_000 });
    expect(header.querySelector('.sync-detail')).toBeNull();
  }, 40_000);

  it('shows the request count only for live data: in fixture mode a sync is instant and a count would only flicker', () => {
    const dash = { mode: 'all', generatedAt: '2026-12-23T14:00:00.000Z', rateLimit: null, repos: [], visibleIds: [], oldestSuccessAt: null, anyStale: false } as unknown as Dashboard;
    const progress = { repo: 'agent-hub', requests: 87 };
    const bar = (fixtureMode: boolean) => (
      <SyncBar dash={dash} syncing now={new Date(dash.generatedAt)} fixtureMode={fixtureMode} progress={progress} onConnection={() => {}} fixturesOpen={false} onFixtures={() => {}} onRefresh={() => {}} onAll={() => {}} onLook={() => {}} />
    );
    const live = render(bar(false));
    expect(live.container.querySelector('.sync-detail')!.textContent).toBe('87 requests');
    expect(within(live.container as HTMLElement).getByText('Syncing agent-hub…')).toBeTruthy();
    live.unmount();
    const fixture = render(bar(true));
    expect(fixture.container.querySelector('.sync-detail')).toBeNull();
    expect(within(fixture.container as HTMLElement).getByText('Syncing…')).toBeTruthy(); // the plain label, as before
  });

  it('removes the token on request and says what that means in live mode', async () => {
    const { open } = await fresh();
    const { desktop, token } = fakeDesktop();
    const user = await bootWith(open, desktop);
    const panel = await openConnection(user);
    await user.type(within(panel).getByLabelText('GitHub token'), GOOD);
    await user.click(within(panel).getByRole('button', { name: 'Save and test' }));
    await within(panel).findByText('Connected as tester.');
    await user.click(within(panel).getByRole('button', { name: 'Remove token' }));
    await waitFor(() => expect(token()).toBeNull());
    expect(within(panel).queryByRole('button', { name: 'Remove token' })).toBeNull();
    expect(within(panel).getByLabelText('GitHub token')).toBeTruthy(); // back to "add a token"
  });

  it('warns when the token is a classic one that could write, and when the store is not secure', async () => {
    const { open } = await fresh();
    const { desktop } = fakeDesktop({ classicWrite: true, secure: false });
    const user = await bootWith(open, desktop);
    const panel = await openConnection(user);
    expect(within(panel).getByText(/keeps the token in memory only/)).toBeTruthy();
    await user.type(within(panel).getByLabelText('GitHub token'), GOOD);
    await user.click(within(panel).getByRole('button', { name: 'Save and test' }));
    expect((await within(panel).findByText(/classic token that can change your repositories/)).textContent).toMatch(/NEON\/\/OPS never writes/);
  });
});

describe('spectrum row names', () => {
  it('keep short names whole and shorten long real-world ones to the room they have', () => {
    expect(fitName('orbit-watch', 108)).toBe('orbit-watch');
    expect(fitName('agent-hub-dashboard', 150)).toBe('agent-hub-dashboard');
    const cut = fitName('a-very-long-repository-name-from-a-real-organisation', 108);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(Math.floor(108 / 6.9));
    expect(fitName('x'.repeat(40), 10).length).toBeGreaterThanOrEqual(6); // never collapses to nothing
  });
});
