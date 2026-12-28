import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../core/clock';
import type { SqlDb } from '../core/db/sqldb';
import { openSqlJs } from '../core/db/sqljs';
import { FixtureTransport } from '../core/github/fixture-transport';
import type { GitHubResponse, GitHubTransport } from '../core/github/transport';
import { loadRepositories } from '../core/sync/store';
import { DEMO_NOW, demoWorld } from '../fixtures/demo-world';
import { createRuntime } from './runtime';

const wasm = readFileSync(resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'));
const wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer;
beforeAll(() => void openSqlJs({ wasmBinary }));

/** The made-up GitHub, presented as a live transport, with a few extras a test can bend. */
function fakeLive(clock = fixedClock(DEMO_NOW)) {
  const inner = new FixtureTransport(demoWorld(), clock);
  const seen: string[] = [];
  const overrides = new Map<string, GitHubResponse | Error>();
  const transport: GitHubTransport = {
    mode: 'live',
    async get(path, options) {
      seen.push(path);
      for (const [prefix, answer] of overrides) {
        if (path.startsWith(prefix)) {
          if (answer instanceof Error) throw answer;
          return answer;
        }
      }
      return inner.get(path, options);
    },
  };
  return { transport, seen, overrides, clock };
}

async function newDb(): Promise<SqlDb> {
  return openSqlJs({ wasmBinary });
}
const names = async (db: SqlDb) => (await loadRepositories(db)).map((r) => r.fullName).sort();
const meta = async (db: SqlDb, key: string) => (await db.select<{ value: string }>('SELECT value FROM app_meta WHERE key = ?', [key]))[0]?.value;

describe('live mode: switching, adding repositories, discovery', () => {
  it('starts in fixture mode and cannot go live without a live transport', async () => {
    const rt = await createRuntime({ db: await newDb(), clock: fixedClock(DEMO_NOW) });
    expect(rt.mode).toBe('fixture');
    expect(rt.canGoLive).toBe(false);
    await expect(rt.switchMode('live')).rejects.toThrow(/desktop app/i);
  });

  it('switches to live: the demo data is cleared, nothing is invented, the mode survives a restart', async () => {
    const db = await newDb();
    const { transport, clock } = fakeLive();
    const first = await createRuntime({ db, clock, liveTransport: transport });
    expect(first.canGoLive).toBe(true);
    expect((await names(db)).length).toBe(4);
    await first.refresh();

    await first.switchMode('live');
    expect(await names(db)).toEqual([]);
    expect((await db.select('SELECT 1 FROM stories')).length).toBe(0);
    expect((await db.select('SELECT 1 FROM raw_cache')).length).toBe(0);
    expect(await meta(db, 'data-mode')).toBe('live');

    const live = await createRuntime({ db, clock, liveTransport: transport });
    expect(live.mode).toBe('live');
    expect(live.fixture).toBeNull();
    expect(await names(db)).toEqual([]); // not re-seeded with demo repositories
    const dash = await live.dashboard([], 300);
    expect(dash.repos).toEqual([]);
  });

  it('forgets live mode when the live transport is not there (a browser opening a desktop database)', async () => {
    const db = await newDb();
    const { transport, clock } = fakeLive();
    const a = await createRuntime({ db, clock, liveTransport: transport });
    await a.switchMode('live');
    const b = await createRuntime({ db, clock }); // no transport
    expect(b.mode).toBe('fixture');
  });

  it('keeps each mode’s repository list, so going back and forth loses nothing', async () => {
    const db = await newDb();
    const { transport, clock } = fakeLive();
    const rt = await createRuntime({ db, clock, liveTransport: transport });
    await rt.removeRepository('demo/clean-slate'); // the user trimmed the demo list
    await rt.switchMode('live');
    const live = await createRuntime({ db, clock, liveTransport: transport });
    await live.addRepository('demo/orbit-watch');
    expect(await names(db)).toEqual(['demo/orbit-watch']);

    await live.switchMode('fixture');
    const back = await createRuntime({ db, clock, liveTransport: transport });
    expect(back.mode).toBe('fixture');
    expect(await names(db)).toEqual(['demo/agent-hub', 'demo/orbit-watch', 'demo/weather-loom']); // minus clean-slate, as left

    await back.switchMode('live');
    const again = await createRuntime({ db, clock, liveTransport: transport });
    expect(await names(db)).toEqual(['demo/orbit-watch']);
    expect(again.mode).toBe('live');
  });

  it('clears the selection and filters on a switch but keeps which panels are open', async () => {
    const db = await newDb();
    const { transport, clock } = fakeLive();
    const rt = await createRuntime({ db, clock, liveTransport: transport });
    const ui = await rt.loadUi();
    await rt.saveUi({ ...ui, selected: ['demo/orbit-watch'], expanded: { ...ui.expanded, attention: false }, filters: { ...ui.filters, status: 'Backlog' } });
    await rt.switchMode('live');
    const live = await createRuntime({ db, clock, liveTransport: transport });
    const after = await live.loadUi();
    expect(after.selected).toEqual([]);
    expect(after.filters.status).toBe('all');
    expect(after.expanded.attention).toBe(false);
  });

  it('checks that GitHub can see a repository before adding it', async () => {
    const db = await newDb();
    const { transport, clock, seen } = fakeLive();
    const rt = await createRuntime({ db, clock, liveTransport: transport });
    await rt.switchMode('live');
    const live = await createRuntime({ db, clock, liveTransport: transport });

    await expect(live.addRepository('demo/nope-not-here')).rejects.toThrow(/can.t see demo\/nope-not-here/i);
    expect(await names(db)).toEqual([]); // a repository GitHub cannot see is not registered

    const added = await live.addRepository('https://github.com/demo/weather-loom');
    expect(added.id).toBe('demo/weather-loom');
    expect(await names(db)).toEqual(['demo/weather-loom']);
    expect(seen.some((p) => p.startsWith('/repos/demo/weather-loom/pulls'))).toBe(true); // and it was synced
    const dash = await live.dashboard([], 300);
    expect(dash.repos[0]!.lastSuccessAt).not.toBeNull();
  });

  it('explains a rejected token, a rate limit and a network failure when adding', async () => {
    const db = await newDb();
    const { transport, clock, overrides } = fakeLive();
    const rt = await createRuntime({ db, clock, liveTransport: transport });
    await rt.switchMode('live');
    const live = await createRuntime({ db, clock, liveTransport: transport });

    overrides.set('/repos/demo/x', { status: 401, headers: {}, body: { message: 'Bad credentials' } });
    await expect(live.addRepository('demo/x')).rejects.toThrow(/does not accept the stored token/i);
    overrides.set('/repos/demo/x', { status: 403, headers: { 'x-ratelimit-remaining': '0' }, body: { message: 'API rate limit exceeded' } });
    await expect(live.addRepository('demo/x')).rejects.toThrow(/request limit/i);
    overrides.set('/repos/demo/x', new Error('Could not connect to api.github.com.'));
    await expect(live.addRepository('demo/x')).rejects.toThrow(/Could not connect/);
    expect(await names(db)).toEqual([]);
  });

  it('offers the repositories the token can see, minus the ones already added', async () => {
    const db = await newDb();
    const { transport, clock, overrides } = fakeLive();
    const rt = await createRuntime({ db, clock, liveTransport: transport });
    await rt.switchMode('live');
    const live = await createRuntime({ db, clock, liveTransport: transport });
    overrides.set('/user/repos', { status: 200, headers: {}, body: [{ full_name: 'demo/orbit-watch' }, { full_name: 'demo/weather-loom' }, { nope: true }] });
    expect(await live.discover()).toEqual(['demo/orbit-watch', 'demo/weather-loom']);
    await live.addRepository('demo/orbit-watch');
    expect(await live.discover()).toEqual(['demo/weather-loom']);
    overrides.set('/user/repos', { status: 401, headers: {}, body: { message: 'Bad credentials' } });
    expect(await live.discover()).toEqual([]); // discovery is a convenience; it never throws
    overrides.set('/user/repos', new Error('offline'));
    expect(await live.discover()).toEqual([]);
  });

  it('uses the real clock in live mode and has no fixture controls', async () => {
    const db = await newDb();
    const { transport } = fakeLive();
    const rt = await createRuntime({ db, liveTransport: transport });
    await rt.switchMode('live');
    const live = await createRuntime({ db, liveTransport: transport });
    expect(live.fixture).toBeNull();
    expect(Math.abs(live.clock.now().getTime() - Date.now())).toBeLessThan(5000);
    expect(await meta(db, 'fixture-clock')).toBeDefined(); // the fixture clock is kept for the way back
  });

  it('stores no credential in the database', async () => {
    const db = await newDb();
    const { transport, clock } = fakeLive();
    const rt = await createRuntime({ db, clock, liveTransport: transport });
    await rt.switchMode('live');
    const rows = await db.select<{ key: string; value: string }>('SELECT key, value FROM app_meta');
    expect(rows.some((r) => /token|secret|password|authorization/i.test(r.key + r.value))).toBe(false);
  });

  it('leaves the demo priorities behind when it switches to live data', async () => {
    const db = await newDb();
    const { transport, clock } = fakeLive();
    const rt = await createRuntime({ db, clock, liveTransport: transport });
    await rt.service.syncAll();
    expect(await meta(db, 'priorities:demo/agent-hub')).toContain('Orbit Watch');
    await rt.switchMode('live');
    expect(await meta(db, 'priorities:demo/agent-hub')).toBeUndefined();
  });
});
