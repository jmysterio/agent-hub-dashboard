import { beforeEach, describe, expect, it } from 'vitest';
import { fixedClock } from '../clock';
import { migrate } from '../db/migrations';
import type { SqlDb } from '../db/sqldb';
import { openSqlJs } from '../db/sqljs';
import { pruneRawCache } from '../github/client';
import { FixtureTransport } from '../github/fixture-transport';
import { DEMO_NOW, demoWorld } from '../../fixtures/demo-world';
import { SyncService } from './service';
import { loadAgents, loadEvents, loadIssues, loadPulls, loadReleaseInfo, loadRepositories, loadStories, loadSyncStates, parseRepoName, registerRepository, removeRepository } from './store';

const REPOS = ['demo/agent-hub', 'demo/orbit-watch', 'demo/weather-loom', 'demo/clean-slate'];

async function setup(register = REPOS) {
  const db = await openSqlJs();
  await migrate(db);
  const clock = fixedClock(DEMO_NOW);
  const transport = new FixtureTransport(demoWorld(), clock);
  const service = new SyncService({ db, transport, clock });
  for (const r of register) await registerRepository(db, r, clock);
  return { db, clock, transport, service };
}

const story = async (db: SqlDb, repo: string, id: string) => (await loadStories(db, [repo])).find((s) => s.id === id)!;

describe('registry', () => {
  it('accepts owner/name and GitHub URLs, rejects the rest', () => {
    expect(parseRepoName('demo/orbit-watch')).toEqual({ owner: 'demo', name: 'orbit-watch' });
    expect(parseRepoName('https://github.com/demo/orbit-watch.git')).toEqual({ owner: 'demo', name: 'orbit-watch' });
    expect(parseRepoName('nonsense')).toBeNull();
    expect(parseRepoName('a/b/c')).toBeNull();
  });

  it('refuses duplicates in any letter case and bad names', async () => {
    const { db, clock } = await setup(['demo/orbit-watch']);
    await expect(registerRepository(db, 'DEMO/Orbit-Watch', clock)).rejects.toThrow(/already registered/);
    await expect(registerRepository(db, 'not a repo', clock)).rejects.toThrow(/not a repository/);
  });

  it('removes a repository and its data locally, without touching GitHub', async () => {
    const { db, service, transport } = await setup(['demo/clean-slate', 'demo/orbit-watch']);
    await service.syncAll();
    const callsBefore = transport.log.length;
    await removeRepository(db, 'demo/clean-slate');
    expect((await loadRepositories(db)).map((r) => r.id)).toEqual(['demo/orbit-watch']);
    expect(await loadStories(db, ['demo/clean-slate'])).toEqual([]);
    expect(await db.select("SELECT * FROM raw_cache WHERE repo_id = 'demo/clean-slate'")).toEqual([]);
    expect(transport.log.length).toBe(callsBefore);
  });
});

describe('a full sync of the demo world', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
    const outcomes = await ctx.service.syncAll();
    expect(outcomes.every((o) => o.ok), JSON.stringify(outcomes.filter((o) => !o.ok))).toBe(true);
  });

  it('syncs the hub first', async () => {
    expect(ctx.transport.log[0]).toBe('/repos/demo/agent-hub');
  });

  it('classifies orbit-watch: many active stories at every stage', async () => {
    const at = (id: string) => story(ctx.db, 'demo/orbit-watch', id);
    expect(await at('track-debris-field')).toMatchObject({ status: 'Done', mergedInto: 'release', linkedPr: 14, certainty: 'confirmed' });
    expect(await at('ground-station-uplink')).toMatchObject({ status: 'In progress', certainty: 'confirmed', roleInCharge: 'Jesse (Developer)' });
    expect(await at('orbit-decay-alerts')).toMatchObject({ status: 'Review ready', linkedPr: 21, needsApproval: true, roleInCharge: 'Hyma (QA)' });
    expect(await at('solar-storm-banner')).toMatchObject({ status: 'In progress', linkedPr: 22, priority: 'urgent' });
    expect(await at('tle-import')).toMatchObject({ status: 'Ready to build', certainty: 'confirmed' });
    expect(await at('satellite-pass-calendar')).toMatchObject({ status: 'Backlog' });
    expect(await at('eclipse-times')).toMatchObject({ status: 'Planning', featureLocation: 'open-pr', needsApproval: true });
    expect(await at('lunar-phase-overlay')).toMatchObject({ status: 'Planning', featureLocation: 'release-branch' });
    expect(await at('meteor-shower-feed')).toMatchObject({ status: 'Planning', featureLocation: 'feature-branch' });
  });

  it('skips files that start with an underscore', async () => {
    expect((await loadStories(ctx.db, ['demo/orbit-watch'])).some((s) => s.id.startsWith('_'))).toBe(false);
  });

  it('marks a story blocked by a "# Merge after:" line until what it names is Done', async () => {
    const s = await story(ctx.db, 'demo/orbit-watch', 'telemetry-export');
    expect(s.status).toBe('Ready to build');
    expect(s.blocked).toBe(true);
    expect(s.blockedReason).toContain('orbit-decay-alerts');
    expect((await story(ctx.db, 'demo/orbit-watch', 'tle-import')).blocked).toBe(false);
  });

  it('classifies weather-loom: conflicting, missing and odd evidence stays visible', async () => {
    const at = (id: string) => story(ctx.db, 'demo/weather-loom', id);
    const conflict = await at('storm-front-map');
    expect(conflict).toMatchObject({ status: 'Review ready', certainty: 'ambiguous' });
    expect(conflict.flags).toContain('row-contradicts-github');
    const closed = await at('rain-radar');
    expect(closed).toMatchObject({ status: 'Ready to build', certainty: 'confirmed' });
    expect(closed.flags).toContain('closed-unmerged');
    const wrong = await at('wind-shear-model');
    expect(wrong).toMatchObject({ status: 'In progress', certainty: 'ambiguous' });
    expect(wrong.flags).toContain('wrong-base');
    expect(await at('legacy-pressure-map')).toMatchObject({ status: 'Done' });
    expect((await at('legacy-pressure-map')).flags).toContain('legacy-row');
    const ghost = await at('ghost-story');
    expect(ghost.status).toBeNull();
    expect(ghost.certainty).toBe('unknown');
    expect(ghost.missing.join(' ')).toContain('where the story file lives');
    expect(await at('cloud-seeding-sim')).toMatchObject({ status: 'Ready to build', labels: ['sensitive-change'] });
  });

  it('classifies the clean repo and the hub', async () => {
    expect(await story(ctx.db, 'demo/clean-slate', 'first-light')).toMatchObject({ status: 'Done', mergedInto: 'main' });
    expect(await story(ctx.db, 'demo/agent-hub', 'adopt-in-one-run')).toMatchObject({ status: 'Done', mergedInto: 'main' });
    expect(await story(ctx.db, 'demo/agent-hub', 'dashboard-feed')).toMatchObject({ status: 'Ready to build' });
  });

  it('reads pull requests: kind, CI, QA, retry cap', async () => {
    const pulls = await loadPulls(ctx.db, ['demo/orbit-watch']);
    const pr = (n: number) => pulls.find((p) => p.number === n)!;
    expect(pr(21)).toMatchObject({ kind: 'build', ciState: 'failing', qaState: 'fail', state: 'open', draft: false });
    expect(pr(22)).toMatchObject({ kind: 'build', draft: true, retryCap: true });
    expect(pr(25)).toMatchObject({ kind: 'story', ciState: 'passing' });
    expect(pr(26)).toMatchObject({ kind: 'release', draft: true, baseRef: 'main' });
    expect(pr(14)).toMatchObject({ merged: true, state: 'closed', kind: 'build' });
    const loom = await loadPulls(ctx.db, ['demo/weather-loom']);
    expect(loom.find((p) => p.number === 9)!.kind).toBe('agent-hub-update');
    expect(loom.find((p) => p.number === 8)!.qaState).toBe('pass');
  });

  it('filters pull requests out of the issues list', async () => {
    const issues = await loadIssues(ctx.db, ['demo/orbit-watch']);
    expect(issues.map((i) => i.number).sort()).toEqual([30, 33, 34]);
  });

  it('works out Agent Hub adoption from authoritative evidence, never from a string difference alone', async () => {
    const repos = await loadRepositories(ctx.db);
    const by = (id: string) => repos.find((r) => r.id === id)!;
    expect(by('demo/agent-hub')).toMatchObject({ agentHubRole: 'hub', agentHubVersion: 'v2026.12.19' });
    expect(by('demo/orbit-watch')).toMatchObject({ adoptionState: 'current', agentHubVersion: 'v2026.12.19' });
    expect(by('demo/weather-loom')).toMatchObject({ adoptionState: 'behind', agentHubVersion: 'v2026.12.17d' });
    expect(by('demo/weather-loom').adoptionDetail).toContain('update pull request is open');
    expect(by('demo/clean-slate')).toMatchObject({ adoptionState: 'not-adopted', agentHubVersion: null });
  });

  it('reads agent definitions from the hub and release info', async () => {
    const agents = await loadAgents(ctx.db);
    expect(agents.map((a) => a.name).sort()).toEqual(['Dan', 'Hyma', 'Jesse', 'Justin', 'Marie', 'Okufre']);
    expect(agents.find((a) => a.name === 'Jesse')).toMatchObject({ role: 'Developer', model: 'sonnet' });
    const rel = await loadReleaseInfo(ctx.db, ['demo/agent-hub', 'demo/orbit-watch']);
    expect(rel.filter((r) => r.kind === 'tag').map((r) => r.name).sort()).toEqual(['v2026.12.17d', 'v2026.12.19']);
    expect(rel.some((r) => r.kind === 'release-branch' && r.name === 'release/2026-12-23')).toBe(true);
  });

  it('keeps raw responses with their ETags', async () => {
    const rows = await ctx.db.select<{ n: number; withEtag: number }>("SELECT COUNT(*) AS n, SUM(etag IS NOT NULL) AS withEtag FROM raw_cache WHERE repo_id = 'demo/orbit-watch'");
    expect(rows[0]!.n).toBeGreaterThan(20);
    expect(rows[0]!.withEtag).toBe(rows[0]!.n);
  });

  it('records sync state per repository', async () => {
    const states = await loadSyncStates(ctx.db);
    expect(states).toHaveLength(4);
    for (const s of states) expect(s).toMatchObject({ status: 'ok', lastError: null, consecutiveFailures: 0, lastSuccessAt: DEMO_NOW });
  });
});

describe('incremental sync', () => {
  it('asks again with ETags, gets 304 for everything unchanged, and the data stays identical', async () => {
    const { db, service } = await setup();
    await service.syncAll();
    const first = await loadStories(db, ['demo/orbit-watch']);
    const second = await service.syncAll();
    expect(second.every((o) => o.ok)).toBe(true);
    // Every request is answered 304 (free against the rate limit), except real 404s: clean-slate has no AGENT-HUB.md, and a 404 cannot be conditional.
    const expected404s: Record<string, number> = { 'demo/clean-slate': 1 };
    for (const o of second) expect(o.requests - o.notModified, o.repoId).toBe(expected404s[o.repoId] ?? 0);
    expect(await loadStories(db, ['demo/orbit-watch'])).toEqual(first);
  });

  it('notices a change, records events, and moves the story', async () => {
    const { db, service, transport } = await setup(['demo/agent-hub', 'demo/orbit-watch']);
    await service.syncAll();
    expect((await story(db, 'demo/orbit-watch', 'orbit-decay-alerts')).status).toBe('Review ready');
    // PR 21 merges into the release branch.
    const repo = transport.world.repos.find((r) => r.fullName === 'demo/orbit-watch')!;
    const pr = repo.pulls.find((p) => p.number === 21)!;
    Object.assign(pr, { state: 'closed', merged: true, closed: '2026-12-23T14:30:00Z', updated: '2026-12-23T14:30:00Z' });
    repo.pulls.push({ number: 40, title: 'Brand new PR', state: 'open', author: 'demo-owner', head: 'feature/other', base: 'release/2026-12-23', created: '2026-12-23T14:31:00Z', updated: '2026-12-23T14:31:00Z', files: ['src/x.ts'] });
    const out = await service.syncAll();
    expect(out.every((o) => o.ok)).toBe(true);
    expect(await story(db, 'demo/orbit-watch', 'orbit-decay-alerts')).toMatchObject({ status: 'Done', linkedPr: 21 });
    const kinds = (await loadEvents(db, ['demo/orbit-watch'], 100)).map((e) => e.kind);
    expect(kinds).toContain('pr-merged');
    expect(kinds).toContain('pr-opened');
    expect(kinds).toContain('story-moved');
    const moved = (await loadEvents(db, ['demo/orbit-watch'], 100)).find((e) => e.kind === 'story-moved')!;
    expect(moved.summary).toContain('Review ready → Done');
  });

  it('records one summary event on first sync, not one per story', async () => {
    const { db, service } = await setup(['demo/orbit-watch']);
    await service.syncAll();
    const kinds = (await loadEvents(db, ['demo/orbit-watch'], 100)).map((e) => e.kind);
    expect(kinds.filter((k) => k === 'story-new')).toHaveLength(0);
    expect(kinds).toContain('sync-ok');
  });
});

describe('a failed refresh never destroys the last known good data', () => {
  it('keeps everything after a server error, and says what failed', async () => {
    const { db, service, transport, clock } = await setup(['demo/agent-hub', 'demo/orbit-watch']);
    await service.syncAll();
    const before = await loadStories(db, ['demo/orbit-watch']);
    const pullsBefore = await loadPulls(db, ['demo/orbit-watch']);
    clock.advance(3_600_000);
    transport.failRepo('demo/orbit-watch', { kind: 'server' });
    const out = await service.syncAll();
    expect(out.find((o) => o.repoId === 'demo/orbit-watch')).toMatchObject({ ok: false, error: { kind: 'server' } });
    expect(out.find((o) => o.repoId === 'demo/agent-hub')!.ok).toBe(true);
    expect(await loadStories(db, ['demo/orbit-watch'])).toEqual(before);
    expect(await loadPulls(db, ['demo/orbit-watch'])).toEqual(pullsBefore);
    const state = (await loadSyncStates(db)).find((s) => s.repoId === 'demo/orbit-watch')!;
    expect(state).toMatchObject({ status: 'failed', lastErrorKind: 'server', consecutiveFailures: 1, lastSuccessAt: DEMO_NOW });
    expect(state.lastAttemptAt).not.toBe(DEMO_NOW);
    const repo = (await loadRepositories(db)).find((r) => r.id === 'demo/orbit-watch')!;
    expect(repo.lastSuccessAt).toBe(DEMO_NOW);
  });

  it('counts consecutive failures and recovers on the next good sync', async () => {
    const { db, service, transport } = await setup(['demo/agent-hub', 'demo/orbit-watch']);
    await service.syncAll();
    transport.failRepo('demo/orbit-watch', { kind: 'auth' });
    await service.syncAll();
    await service.syncAll();
    expect((await loadSyncStates(db)).find((s) => s.repoId === 'demo/orbit-watch')).toMatchObject({ consecutiveFailures: 2, lastErrorKind: 'auth' });
    transport.clearFailures();
    await service.syncAll();
    expect((await loadSyncStates(db)).find((s) => s.repoId === 'demo/orbit-watch')).toMatchObject({ status: 'ok', consecutiveFailures: 0, lastError: null });
  });

  it('survives going offline', async () => {
    const { db, service, transport } = await setup(['demo/orbit-watch']);
    await service.syncAll();
    transport.offline = true;
    const [o] = await service.syncAll();
    expect(o).toMatchObject({ ok: false, error: { kind: 'network' } });
    expect((await loadStories(db, ['demo/orbit-watch'])).length).toBeGreaterThan(5);
  });

  it('stops asking when the rate limit is nearly spent, and says when it lifts', async () => {
    const { db, service, transport } = await setup(['demo/orbit-watch']);
    transport.setRateLimitRemaining(3);
    const [o] = await service.syncAll();
    expect(o!.ok).toBe(false);
    expect(o!.error!.kind).toBe('rate-limit');
    const state = (await loadSyncStates(db))[0]!;
    expect(state.lastErrorKind).toBe('rate-limit');
    expect(state.rateLimitResetAt).not.toBeNull();
    expect(state.rateLimitRemaining).toBeLessThan(5);
  });

  it('treats a missing optional file as a warning, not a failure', async () => {
    const { db, service, transport } = await setup(['demo/agent-hub', 'demo/weather-loom']);
    transport.world.repos.find((r) => r.fullName === 'demo/weather-loom')!.broken = ['AGENT-HUB.md'];
    const out = await service.syncAll();
    expect(out.every((o) => o.ok)).toBe(true);
    const repo = (await loadRepositories(db)).find((r) => r.id === 'demo/weather-loom')!;
    expect(repo.adoptionState).toBe('unknown');
    expect((await loadSyncStates(db)).find((s) => s.repoId === 'demo/weather-loom')!.warnings.join(' ')).toContain('AGENT-HUB.md');
  });

  it('says "differs, not confirmed" when the pin differs but no update PR is open', async () => {
    const { db, service, transport } = await setup(['demo/agent-hub', 'demo/weather-loom']);
    const loom = transport.world.repos.find((r) => r.fullName === 'demo/weather-loom')!;
    loom.pulls = loom.pulls.filter((p) => p.number !== 9);
    await service.syncAll();
    expect((await loadRepositories(db)).find((r) => r.id === 'demo/weather-loom')!.adoptionState).toBe('differs-unconfirmed');
  });

  it('says Unknown when the hub has not been synced yet', async () => {
    const { db, service } = await setup(['demo/weather-loom']);
    await service.syncAll();
    expect((await loadRepositories(db))[0]!.adoptionState).toBe('unknown');
  });
});

describe('raw cache retention', () => {
  it('drops rows older than the age limit and trims to the size limit', async () => {
    const { db, service, clock } = await setup(['demo/orbit-watch']);
    await service.syncAll();
    const total = (await db.select<{ n: number }>('SELECT COUNT(*) AS n FROM raw_cache'))[0]!.n;
    expect((await pruneRawCache(db, clock.now())).removed).toBe(0);
    const future = new Date(new Date(DEMO_NOW).getTime() + 40 * 86_400_000);
    expect((await pruneRawCache(db, future)).removed).toBe(total);
    await service.syncAll();
    const small = await pruneRawCache(db, clock.now(), { maxBytes: 2000 });
    expect(small.removed).toBeGreaterThan(0);
    expect((await db.select<{ t: number }>('SELECT SUM(bytes) AS t FROM raw_cache'))[0]!.t).toBeLessThanOrEqual(2000);
  });
});
