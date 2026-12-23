import { describe, expect, it } from 'vitest';
import { fixedClock } from '../clock';
import { migrate } from '../db/migrations';
import { openSqlJs } from '../db/sqljs';
import { FixtureTransport, fakeSha } from '../github/fixture-transport';
import type { GitHubResponse, GitHubTransport } from '../github/transport';
import { DEMO_NOW, demoWorld } from '../../fixtures/demo-world';
import { SyncService } from './service';
import type { SqlValue } from '../db/sqldb';
import { loadSyncStates, registerRepository } from './store';

const REPO = 'demo/weather-loom';
const MERGED = 'release/2026-12-22'; // nothing ahead of main: already merged
const ok = (body: unknown): GitHubResponse => ({ status: 200, headers: {}, body });

/** The made-up GitHub, with every request logged and the commit-history request open to being replaced. */
async function setup(history?: (path: string) => GitHubResponse | null, extraBranches: string[] = []) {
  const db = await openSqlJs();
  await migrate(db);
  const clock = fixedClock(DEMO_NOW);
  const world = demoWorld();
  for (const name of extraBranches) world.repos.find((r) => r.fullName === REPO)!.branches.push({ name, changed: [] }); // merged: nothing ahead
  const inner = new FixtureTransport(world, clock);
  const log: string[] = [];
  const transport: GitHubTransport = {
    mode: 'live',
    async get(path, options) {
      log.push(path);
      if (path.includes('/commits?sha=')) {
        const replaced = history?.(path);
        if (replaced) return replaced;
      }
      return inner.get(path, options);
    },
  };
  const service = new SyncService({ db, transport, clock });
  await registerRepository(db, REPO, clock);
  const [outcome] = await service.syncAll();
  const branches = await db.select<Record<string, SqlValue>>('SELECT * FROM branches ORDER BY name');
  const stories = await db.select<Record<string, SqlValue>>('SELECT * FROM stories ORDER BY id');
  const [state] = await loadSyncStates(db);
  const compared = log.filter((p) => p.includes('/compare/')).map((p) => decodeURIComponent(p.split('...')[1]!));
  const historyPages = log.filter((p) => p.includes('/commits?sha='));
  return { db, service, outcome: outcome!, branches, stories, warnings: state!.warnings, compared, historyPages };
}

const fillers = (tag: string, page: number, extra: string[] = []) => [...extra, ...Array.from({ length: 100 - extra.length }, (_, i) => `${tag}-${page}-${i}`)].map((sha) => ({ sha }));
const pageOf = (path: string) => Number(new URL(`https://x${path}`).searchParams.get('page') ?? 1);
const refOf = (path: string) => new URL(`https://x${path}`).searchParams.get('sha')!;

describe('comparing branches', () => {
  it('skips a branch already in its base branch\'s history, and stores exactly what a compare would have', async () => {
    const skipped = await setup();
    const everything = await setup(() => ok([])); // history that proves nothing: every branch is compared, as before
    expect(skipped.outcome.ok && everything.outcome.ok).toBe(true);
    expect(everything.compared).toContain(MERGED);
    expect(skipped.compared).not.toContain(MERGED);
    expect(skipped.compared.length).toBe(everything.compared.length - 1);
    expect(skipped.branches).toEqual(everything.branches); // same ahead counts and changed files, stored for every branch
    expect(skipped.stories).toEqual(everything.stories);
    const row = skipped.branches.find((b) => b.name === MERGED)!;
    expect([row.ahead_by, row.changed_files_json]).toEqual([0, '[]']);
  });

  it('still compares a branch that is ahead, whatever the history says', async () => {
    const { compared, branches } = await setup();
    expect(compared).toContain('feature/storm-front-map');
    expect(branches.find((b) => b.name === 'feature/storm-front-map')!.changed_files_json).toBe('["src/map/storm.ts"]');
  });

  it('compares everything, with one note, when GitHub refuses to show history', async () => {
    const refused = await setup(() => ({ status: 403, headers: {}, body: { message: 'Resource not accessible by personal access token' } }));
    const normal = await setup();
    expect(refused.outcome.ok).toBe(true);
    expect(refused.historyPages).toHaveLength(1); // asked once, then not again for the other base branch
    expect(refused.warnings.filter((w) => /^history/.test(w))).toHaveLength(1);
    expect(refused.compared).toContain(MERGED);
    expect(refused.branches).toEqual(normal.branches);
  });
});

describe('what history costs to keep', () => {
  it('stores only the commit ids from a bulky page, and a repeat sync is fully cached', async () => {
    const bulky = (path: string) => ok(Array.from({ length: 100 }, (_, i) => ({ sha: `c-${pageOf(path)}-${i}`, commit: { message: 'x'.repeat(2000) }, author: { login: 'a' }, parents: [{ sha: 'p' }] })));
    const r = await setup(bulky);
    const rows = await r.db.select<{ payload: string; bytes: number }>("SELECT payload, bytes FROM raw_cache WHERE source = 'history'");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      for (const c of JSON.parse(row.payload) as Record<string, unknown>[]) expect(Object.keys(c)).toEqual(['sha']);
      expect(row.bytes).toBeLessThan(10_000); // 100 ids, not 100 commit objects
    }
    const [again] = await (await setup()).service.syncAll();
    expect(again!.requests).toBe(again!.notModified); // nothing changed, so every request is answered "not modified"
  });
});

describe('reading history is bounded', () => {
  const tip = fakeSha(`${REPO}/${MERGED}`);

  it('finds a merged tip on a later page, across one empty page', async () => {
    const r = await setup((path) => (refOf(path) === 'main' ? ok(fillers('m', pageOf(path), pageOf(path) === 2 ? [tip] : [])) : ok(fillers('o', pageOf(path)))));
    expect(r.compared).not.toContain(MERGED);
    expect(r.historyPages.filter((p) => refOf(p) === 'main')).toHaveLength(2);
  });

  it('gives up after two empty pages in a row, and then compares the branch instead of guessing', async () => {
    const r = await setup((path) => (refOf(path) === 'main' ? ok(fillers('m', pageOf(path), pageOf(path) === 3 ? [tip] : [])) : ok(fillers('o', pageOf(path)))));
    expect(r.compared).toContain(MERGED); // the tip was on page 3, behind two empty pages: compared, so still exact
    expect(r.historyPages.filter((p) => refOf(p) === 'main')).toHaveLength(2);
    expect(r.branches.find((b) => b.name === MERGED)!.ahead_by).toBe(0); // and the compare gave the same answer
  });

  it('never reads more than the page cap, even while every page still finds a merged branch', async () => {
    const old = Array.from({ length: 15 }, (_, i) => `feature/old-${i + 1}`);
    const base = 'release/2026-12-22'; // the base the feature branches are compared against
    const r = await setup((path) => (refOf(path) === base ? ok(fillers('b', pageOf(path), [fakeSha(`${REPO}/${old[pageOf(path) - 1]}`)])) : null), old);
    expect(r.historyPages.filter((p) => refOf(p) === base)).toHaveLength(10); // one new merged branch per page, and it still stops
    expect(r.compared).not.toContain('feature/old-10'); // found on the last page read
    expect(r.compared).toContain('feature/old-11'); // beyond the cap: compared, so still exact
    expect(r.branches.find((b) => b.name === 'feature/old-11')!.ahead_by).toBe(0);
  });
});
