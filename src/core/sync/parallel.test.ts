import { describe, expect, it } from 'vitest';
import { fixedClock } from '../clock';
import { migrate } from '../db/migrations';
import type { SqlDb, SqlValue } from '../db/sqldb';
import { openSqlJs } from '../db/sqljs';
import { DEFAULT_MAX_IN_FLIGHT, GitHubClient } from '../github/client';
import { FixtureTransport, type FixtureWorld } from '../github/fixture-transport';
import { GitHubError, type GitHubResponse, type GitHubTransport } from '../github/transport';
import { DEMO_NOW, demoWorld } from '../../fixtures/demo-world';
import { inOrder } from './inOrder';
import { SyncService } from './service';
import { loadSyncStates, registerRepository } from './store';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const ok = (body: unknown, headers: Record<string, string> = {}): GitHubResponse => ({ status: 200, headers, body });

/** A stand-in for the network: every answer takes a different time, so answers arrive in a different order than they were asked for. */
function slowNetwork(inner: GitHubTransport, override?: (path: string) => Promise<GitHubResponse | null> | GitHubResponse | null) {
  const log: string[] = [];
  let live = 0;
  const net = {
    mode: 'live' as const,
    log,
    peak: 0,
    async get(path: string, options?: { etag?: string }): Promise<GitHubResponse> {
      log.push(path);
      live++;
      net.peak = Math.max(net.peak, live);
      try {
        let h = 0;
        for (const c of path) h = (h * 31 + c.charCodeAt(0)) % 9973;
        await sleep(1 + (h % 7)); // 1 to 7 ms, the same for the same path
        return (await override?.(path)) ?? inner.get(path, options);
      } finally {
        live--;
      }
    },
  };
  return net;
}

/** The demo world, with many stories on main so there are plenty of requests to run together. */
function bigWorld(extra = 30): FixtureWorld {
  const world = demoWorld();
  const repo = world.repos.find((r) => r.fullName === 'demo/orbit-watch')!;
  for (let i = 0; i < extra; i++) {
    repo.files['main']![`docs/requirements/features/zz-extra-${String(i).padStart(2, '0')}.feature`] = `# Status: Ready to build\n# Epic: none\n# Labels: none\n# Branch: feature/zz-extra-${i}\n\nFeature: Extra ${i}\n`;
  }
  return world;
}

async function dump(db: SqlDb): Promise<Record<string, string[]>> {
  const tables = (await db.select<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map((t) => t.name);
  const out: Record<string, string[]> = {};
  for (const t of tables) out[t] = (await db.select<Record<string, SqlValue>>(`SELECT * FROM ${t}`)).map((r) => JSON.stringify(r)).sort();
  return out;
}

async function run(options: { maxInFlight: number; world?: FixtureWorld; override?: (path: string) => Promise<GitHubResponse | null> | GitHubResponse | null; repo?: string }) {
  const db = await openSqlJs();
  await migrate(db);
  const clock = fixedClock(DEMO_NOW);
  const net = slowNetwork(new FixtureTransport(options.world ?? bigWorld(), clock), options.override);
  const service = new SyncService({ db, transport: net, clock, maxInFlight: options.maxInFlight });
  await registerRepository(db, options.repo ?? 'demo/orbit-watch', clock);
  const [outcome] = await service.syncAll();
  const [state] = await loadSyncStates(db);
  return { db, service, net, outcome: outcome!, state: state! };
}

describe('inOrder', () => {
  it('returns results in item order, however they finished', async () => {
    const finished: number[] = [];
    const out = await inOrder([30, 1, 15, 5], async (ms, i) => {
      await sleep(ms);
      finished.push(i);
      return `r${i}`;
    });
    expect(out).toEqual(['r0', 'r1', 'r2', 'r3']);
    expect(finished).toEqual([1, 3, 2, 0]); // they really did finish out of order
  });

  it('lets every task finish before it throws, and throws the first failure to happen', async () => {
    let finished = 0;
    const err = new Error('first');
    await expect(
      inOrder([40, 1, 20, 2], async (ms, i) => {
        await sleep(ms);
        finished++;
        if (i === 1) throw err; // happens first in time, though it is not the first item
        if (i === 0 || i === 2) throw new Error(`later ${i}`);
        return i;
      }),
    ).rejects.toBe(err);
    expect(finished, 'nothing is left running when it throws').toBe(4);
  });
});

describe('the request limit', () => {
  async function client(maxInFlight: number | undefined, answer: (path: string) => Promise<GitHubResponse>) {
    const db = await openSqlJs();
    await migrate(db);
    const clock = fixedClock(DEMO_NOW);
    await registerRepository(db, 'o/r', clock);
    let live = 0;
    const seen = { peak: 0, calls: 0 };
    const transport: GitHubTransport = {
      mode: 'live',
      async get(path) {
        seen.calls++;
        live++;
        seen.peak = Math.max(seen.peak, live);
        try {
          return await answer(path);
        } finally {
          live--;
        }
      },
    };
    return { c: new GitHubClient(transport, db, clock, maxInFlight === undefined ? {} : { maxInFlight }), seen, clock };
  }

  it('never has more requests on the wire than the limit, and does use the whole limit', async () => {
    for (const limit of [1, 3]) {
      const { c, seen } = await client(limit, async () => {
        await sleep(3);
        return ok({});
      });
      await Promise.all(Array.from({ length: 14 }, (_, i) => c.getJson('o/r', 's', `/p${i}`)));
      expect(seen.calls).toBe(14);
      expect(seen.peak).toBe(limit);
      expect(c.peakInFlight).toBe(limit);
    }
  });

  it('is a small number by default, well under GitHub\'s hard cap of 100', async () => {
    expect(DEFAULT_MAX_IN_FLIGHT).toBeGreaterThan(1);
    expect(DEFAULT_MAX_IN_FLIGHT).toBeLessThanOrEqual(8);
    const { c } = await client(undefined, async () => ok({}));
    expect(c.maxInFlight).toBe(DEFAULT_MAX_IN_FLIGHT);
  });

  it('counts the requests already on the wire against the rate limit before the answers say so', async () => {
    // 7 calls left, a floor of 5: sequentially that is 3 requests (7, 6 and 5 left), and the 4th is refused.
    let answered = 0;
    const { c, seen } = await client(4, async () => {
      await sleep(3);
      answered++;
      return ok({}, { 'x-ratelimit-remaining': String(7 - answered), 'x-ratelimit-reset': String(Math.floor(new Date(DEMO_NOW).getTime() / 1000) + 3600) });
    });
    // The first answer is what tells the client the limit; until then nothing is known and 4 go out together.
    await c.getJson('o/r', 's', '/first');
    const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => c.getJson('o/r', 's', `/p${i}`)));
    const refused = results.filter((r) => r.status === 'rejected');
    expect(refused.length).toBeGreaterThan(0);
    for (const r of refused) expect((r as PromiseRejectedResult).reason).toMatchObject({ kind: 'rate-limit' });
    // 1 + the ones let through never take the budget below the floor: 7 left at the start means 2 more requests after the first.
    expect(seen.calls).toBeLessThanOrEqual(3);
  });

  it('keeps the lowest remaining count of a window, because answers can arrive out of order', async () => {
    const reset = String(Math.floor(new Date(DEMO_NOW).getTime() / 1000) + 3600);
    const { c } = await client(2, async (path) => {
      await sleep(path === '/slow-but-older' ? 20 : 1);
      return ok({}, { 'x-ratelimit-remaining': path === '/slow-but-older' ? '4990' : '4985', 'x-ratelimit-reset': reset });
    });
    await Promise.all([c.getJson('o/r', 's', '/slow-but-older'), c.getJson('o/r', 's', '/newer')]);
    expect(c.rateLimit.remaining).toBe(4985);
  });

  it('on a secondary rate limit waits as long as GitHub says, then goes one at a time', async () => {
    let limited = true;
    const { c, seen, clock } = await client(4, async () => {
      if (limited) return { status: 403, headers: { 'retry-after': '30' }, body: { message: 'You have exceeded a secondary rate limit.' } };
      await sleep(2);
      return ok({});
    });
    const first = await c.getJson('o/r', 's', '/a').catch((e: unknown) => e);
    expect(first).toBeInstanceOf(GitHubError);
    expect(first).toMatchObject({ kind: 'rate-limit' });
    expect((first as GitHubError).retryAt).toBe(new Date(new Date(DEMO_NOW).getTime() + 30_000).toISOString());
    expect(c.maxInFlight).toBe(1);

    // A new sync starts (which lifts the stop a fatal error leaves), but GitHub's pause still holds.
    c.resume();
    const callsBefore = seen.calls;
    await expect(c.getJson('o/r', 's', '/b')).rejects.toMatchObject({ kind: 'rate-limit', retryAt: (first as GitHubError).retryAt });
    expect(seen.calls, 'nothing is sent during the pause').toBe(callsBefore);

    limited = false;
    clock.advance(31_000);
    await Promise.all(Array.from({ length: 6 }, (_, i) => c.getJson('o/r', 's', `/after${i}`)));
    expect(seen.peak, 'after a secondary limit, one at a time').toBe(1);
  });

  it('stops queued requests when told to, and lets them through again on resume', async () => {
    const { c, seen } = await client(2, async () => {
      await sleep(3);
      return ok({});
    });
    const stop = new GitHubError('network', 'lost');
    const all = Promise.allSettled(Array.from({ length: 10 }, (_, i) => c.getJson('o/r', 's', `/p${i}`)));
    await sleep(1); // two are on the wire now, eight are waiting
    c.halt(stop);
    const results = await all;
    expect(seen.calls).toBe(2);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(8);
    c.resume();
    await c.getJson('o/r', 's', '/again');
    expect(seen.calls).toBe(3);
  });
});

describe('syncing with requests together', () => {
  it('stores exactly what one at a time stores, with answers arriving in a different order', async () => {
    const serial = await run({ maxInFlight: 1 });
    const together = await run({ maxInFlight: 4 });
    expect(serial.outcome.ok && together.outcome.ok).toBe(true);
    expect(serial.net.peak).toBe(1);
    expect(together.net.peak, 'it really did run requests together').toBeGreaterThan(1);
    expect(together.net.peak).toBeLessThanOrEqual(4);
    expect(together.outcome.requests).toBe(serial.outcome.requests);
    expect(together.net.log.slice().sort()).toEqual(serial.net.log.slice().sort()); // the same requests, in some other order
    expect(await dump(together.db)).toEqual(await dump(serial.db)); // every table, cache included
    expect((await dump(serial.db))['stories']!.length).toBeGreaterThan(30);
  });

  it('records what went wrong in branch order, not in the order the answers came back', async () => {
    // Two compares fail. The first branch\'s answer is the slow one, so the second fails first.
    const world = demoWorld();
    const branches = world.repos.find((r) => r.fullName === 'demo/orbit-watch')!.branches.map((b) => b.name);
    const unmerged = branches.filter((b) => !/^release\//.test(b)).slice(0, 2);
    expect(unmerged.length).toBe(2);
    const override = async (path: string) => {
      const target = unmerged.find((b) => path.includes(`...${encodeURIComponent(b)}`));
      if (!target) return null;
      await sleep(target === unmerged[0] ? 25 : 1);
      return { status: 500, headers: {}, body: { message: `boom ${target}` } };
    };
    const serial = await run({ maxInFlight: 1, world: demoWorld(), override });
    const together = await run({ maxInFlight: 4, world: demoWorld(), override });
    const compareNotes = (w: string[]) => w.filter((n) => n.startsWith('compare '));
    expect(compareNotes(serial.state.warnings)).toHaveLength(2);
    expect(compareNotes(together.state.warnings)).toEqual(compareNotes(serial.state.warnings));
    expect(together.state.warnings).toEqual(serial.state.warnings);
    expect(compareNotes(together.state.warnings)[0]).toContain(unmerged[0]!);
  });

  it('stops everything still queued when a request fails for good, and the next sync starts clean', async () => {
    let down = true;
    const override = (path: string) => {
      if (down && path.includes('/contents/docs/requirements/features/zz-extra-')) throw new Error('connection reset');
      return null;
    };
    const failed = await run({ maxInFlight: 3, override });
    expect(failed.outcome.ok).toBe(false);
    expect(failed.outcome.error?.kind).toBe('network');
    const storyReads = failed.net.log.filter((p) => p.includes('/contents/docs/requirements/features/zz-extra-')).length;
    expect(storyReads, 'at most the ones already on the wire, not all 30').toBeLessThanOrEqual(3);

    // Same service, network back: nothing is left stopped.
    down = false;
    const [again] = await failed.service.syncAll();
    expect(again!.ok).toBe(true);
  });

  it('asks once for a permission GitHub refuses, even with many pull requests to ask about', async () => {
    const hits = { n: 0 };
    const override = (path: string) => {
      if (path.includes('/check-runs')) {
        hits.n++;
        return { status: 403, headers: {}, body: { message: 'Resource not accessible by personal access token' } };
      }
      return null;
    };
    const r = await run({ maxInFlight: 4, override });
    expect(r.outcome.ok).toBe(true);
    expect(hits.n).toBe(1);
    expect(r.state.warnings.filter((w) => w.startsWith('check runs:'))).toHaveLength(1);
  });
});
