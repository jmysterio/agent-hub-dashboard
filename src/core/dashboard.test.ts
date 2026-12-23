import { beforeAll, describe, expect, it } from 'vitest';
import { deriveAttention } from './attention';
import { fixedClock } from './clock';
import { DEFAULT_POLL_MS, filterStories, loadDashboard, NO_FILTERS, resolveSelection, staleness, unsyncedCount, type Dashboard } from './dashboard';
import { migrate } from './db/migrations';
import type { SqlDb } from './db/sqldb';
import { openSqlJs } from './db/sqljs';
import { FixtureTransport } from './github/fixture-transport';
import { DEMO_NOW, demoWorld } from '../fixtures/demo-world';
import { SyncService } from './sync/service';
import { loadIssues, loadPulls, loadRuns, loadStories, registerRepository, type SyncState } from './sync/store';

const REPOS = ['demo/agent-hub', 'demo/orbit-watch', 'demo/weather-loom', 'demo/clean-slate'];

describe('attention and dashboard over the demo world', () => {
  let db: SqlDb;
  let clock: ReturnType<typeof fixedClock>;
  let transport: FixtureTransport;
  let service: SyncService;
  let all: Dashboard;

  beforeAll(async () => {
    db = await openSqlJs();
    await migrate(db);
    clock = fixedClock(DEMO_NOW);
    transport = new FixtureTransport(demoWorld(), clock);
    service = new SyncService({ db, transport, clock });
    for (const r of REPOS) await registerRepository(db, r, clock);
    await service.syncAll();
    all = await loadDashboard(db, [], clock);
  });

  it('lists what needs a human, actionable items first, each with a repo, reason, state and link', () => {
    const kinds = all.attention.map((a) => a.kind);
    expect(kinds.slice(0, 2)).toEqual(['release-approval', 'approval']);
    for (const a of all.attention) {
      expect(a.repoId).toBeTruthy();
      expect(a.reason.length).toBeGreaterThan(10);
      expect(a.state.length).toBeGreaterThan(2);
      if (a.kind !== 'unclear-story') expect(a.htmlUrl).toMatch(/^https:\/\/github\.com\//);
    }
    const ids = new Set(all.attention.map((a) => a.id));
    expect(ids.size).toBe(all.attention.length);
  });

  it('flags the release PR, the visual-change approval, the story approval, the decision issue, the retry cap, QA and CI failures', () => {
    const find = (kind: string, pr?: number) => all.attention.find((a) => a.kind === kind && (pr === undefined || a.prNumber === pr));
    expect(find('release-approval', 26)!.reason).toContain('release');
    expect(find('approval', 21)!.reason).toContain('visual change');
    expect(find('approval', 25)!.reason).toContain('story');
    expect(find('decision')!.issueNumber).toBe(30);
    expect(find('retry-cap', 22)).toBeTruthy();
    expect(find('qa-failed', 21)).toBeTruthy();
    expect(find('ci-failed', 21)).toBeTruthy();
  });

  it('does not double-report a failed run that an open pull request already carries', () => {
    expect(all.attention.some((a) => a.id.includes('/run/'))).toBe(false);
  });

  it('puts unclear stories last and says why', () => {
    const unclear = all.attention.filter((a) => a.kind === 'unclear-story');
    expect(unclear.length).toBeGreaterThanOrEqual(3);
    expect(all.attention.slice(-unclear.length).every((a) => a.kind === 'unclear-story')).toBe(true);
    expect(unclear.some((a) => a.title.includes('Hurricane') && a.state === 'Unclassified')).toBe(true);
  });

  it('reports a failed run on a branch with no pull request', async () => {
    const runs = await loadRuns(db, ['demo/orbit-watch']);
    const items = deriveAttention({ stories: [], pulls: [], issues: [], runs });
    expect(items.map((i) => i.title).sort()).toEqual(['Rulebook check on feature/solar-storm-banner', 'Rulebook check on release/2026-12-23']);
  });

  it('uses only the latest run per workflow and branch', async () => {
    const runs = await loadRuns(db, ['demo/orbit-watch']);
    const fixed = [...runs, { ...runs.find((r) => r.name === 'Rulebook check' && r.headBranch === 'release/2026-12-23')!, id: 99999, conclusion: 'success', updatedAt: '2026-12-23T13:00:00Z' }];
    const items = deriveAttention({ stories: [], pulls: [], issues: [], runs: fixed });
    expect(items.map((i) => i.title)).toEqual(['Rulebook check on feature/solar-storm-banner']);
  });

  it('shows a clean repository as healthy with nothing to do', () => {
    const clean = all.repos.find((r) => r.id === 'demo/clean-slate')!;
    expect(clean).toMatchObject({ health: 'healthy', attentionCount: 0, openPulls: 0, activeStories: 0 });
  });

  it('counts per repo: open PRs, active stories, attention', () => {
    const orbit = all.repos.find((r) => r.id === 'demo/orbit-watch')!;
    expect(orbit.openPulls).toBe(4);
    expect(orbit.activeStories).toBe(3);
    expect(orbit.attentionCount).toBeGreaterThanOrEqual(7);
    expect(orbit.health).toBe('needs-you');
    expect(all.repos.map((r) => r.id)[0]).toBe('demo/agent-hub');
  });

  it('counts every story in exactly one lifecycle column', () => {
    const total = Object.values(all.statusCounts).reduce((a, b) => a + b, 0);
    expect(total).toBe(all.stories.length);
    expect(all.statusCounts['Planning']).toBe(3);
    expect(all.statusCounts['Unclassified']).toBe(1);
    expect(Object.keys(all.statusCounts)).toEqual(['Planning', 'Backlog', 'Ready to build', 'In progress', 'Review ready', 'Done', 'Unclassified']);
  });

  it('shows one repository, or two combined, with every item naming its repository', async () => {
    const one = await loadDashboard(db, ['demo/orbit-watch'], clock);
    expect(one.mode).toBe('one');
    expect(new Set(one.stories.map((s) => s.repoId))).toEqual(new Set(['demo/orbit-watch']));
    const two = await loadDashboard(db, ['demo/orbit-watch', 'demo/weather-loom'], clock);
    expect(two.mode).toBe('two');
    expect(new Set(two.stories.map((s) => s.repoId))).toEqual(new Set(['demo/orbit-watch', 'demo/weather-loom']));
    expect(new Set(two.attention.map((a) => a.repoId))).toEqual(new Set(['demo/orbit-watch', 'demo/weather-loom']));
    expect(two.repos).toHaveLength(4); // the selector still lists every registered repo
  });

  it('keeps the same story id in two repositories apart', async () => {
    const stories = await loadStories(db, REPOS);
    const keys = stories.map((s) => `${s.repoId}/${s.id}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('filters stories by repo, agent, priority, status and search, and combines them', async () => {
    const s = all.stories;
    expect(filterStories(s, { ...NO_FILTERS, repo: 'demo/weather-loom' }).every((x) => x.repoId === 'demo/weather-loom')).toBe(true);
    expect(filterStories(s, { ...NO_FILTERS, agent: 'Hyma' }).every((x) => x.status === 'Review ready')).toBe(true);
    expect(filterStories(s, { ...NO_FILTERS, priority: 'urgent' }).map((x) => x.id)).toEqual(['solar-storm-banner']);
    expect(filterStories(s, { ...NO_FILTERS, status: 'Unclassified' }).map((x) => x.id)).toEqual(['ghost-story']);
    expect(filterStories(s, { ...NO_FILTERS, search: 'DECAY' }).map((x) => x.id)).toEqual(['orbit-decay-alerts']);
    expect(filterStories(s, { ...NO_FILTERS, search: 'sensitive-change' }).map((x) => x.id)).toEqual(['cloud-seeding-sim']);
    expect(filterStories(s, { ...NO_FILTERS, repo: 'demo/orbit-watch', status: 'Done' }).map((x) => x.id)).toEqual(['track-debris-field']);
  });

  it('resolves a selection to at most two known repositories', () => {
    expect(resolveSelection(REPOS, [])).toEqual({ mode: 'all', ids: REPOS });
    expect(resolveSelection(REPOS, ['demo/orbit-watch'])).toEqual({ mode: 'one', ids: ['demo/orbit-watch'] });
    expect(resolveSelection(REPOS, ['nope/x'])).toEqual({ mode: 'all', ids: REPOS });
    expect(resolveSelection(REPOS, REPOS).ids).toHaveLength(2);
  });

  it('reads the data back with nothing lost in storage', async () => {
    const pulls = await loadPulls(db, REPOS);
    expect(pulls.find((p) => p.repoId === 'demo/orbit-watch' && p.number === 21)!.files).toEqual(['src/alerts/decay.ts', 'src/ui/alerts.css']);
    expect((await loadIssues(db, REPOS)).length).toBe(3);
  });
});

describe('stale data and failure state', () => {
  const state = (over: Partial<SyncState>): SyncState => ({ repoId: 'x', status: 'ok', lastAttemptAt: null, lastSuccessAt: null, lastError: null, lastErrorKind: null, consecutiveFailures: 0, rateLimitRemaining: null, rateLimitResetAt: null, warnings: [], ...over });
  const now = new Date(DEMO_NOW);
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();

  it('is fresh within three poll intervals, stale after', () => {
    expect(staleness(state({ lastSuccessAt: ago(1) }), now, DEFAULT_POLL_MS)).toEqual({ freshness: 'fresh', ageMinutes: 1 });
    expect(staleness(state({ lastSuccessAt: ago(14) }), now, DEFAULT_POLL_MS).freshness).toBe('fresh');
    expect(staleness(state({ lastSuccessAt: ago(16) }), now, DEFAULT_POLL_MS).freshness).toBe('stale');
  });
  it('is never when nothing has synced, and failing when the last attempt failed', () => {
    expect(staleness(undefined, now, DEFAULT_POLL_MS)).toEqual({ freshness: 'never', ageMinutes: null });
    expect(staleness(state({ status: 'failed', lastSuccessAt: ago(5) }), now, DEFAULT_POLL_MS)).toEqual({ freshness: 'failing', ageMinutes: 5 });
    expect(staleness(state({ status: 'failed' }), now, DEFAULT_POLL_MS).freshness).toBe('failing');
  });

  it('turns a repo stale when time passes with no sync, and keeps showing its data', async () => {
    const db = await openSqlJs();
    await migrate(db);
    const clock = fixedClock(DEMO_NOW);
    const transport = new FixtureTransport(demoWorld(), clock);
    const service = new SyncService({ db, transport, clock });
    await registerRepository(db, 'demo/orbit-watch', clock);
    expect((await loadDashboard(db, [], clock)).repos[0]!.health).toBe('never-synced');
    await service.syncAll();
    expect((await loadDashboard(db, [], clock)).anyStale).toBe(false);
    clock.advance(60 * 60_000);
    const later = await loadDashboard(db, [], clock);
    expect(later.anyStale).toBe(true);
    expect(later.repos[0]).toMatchObject({ health: 'stale' });
    expect(later.stories.length).toBeGreaterThan(5);
    expect(later.oldestSuccessAt).toBe(DEMO_NOW);
  });

  it('reports a failing repo but keeps its last good data on screen', async () => {
    const db = await openSqlJs();
    await migrate(db);
    const clock = fixedClock(DEMO_NOW);
    const transport = new FixtureTransport(demoWorld(), clock);
    const service = new SyncService({ db, transport, clock });
    await registerRepository(db, 'demo/orbit-watch', clock);
    await service.syncAll();
    clock.advance(5 * 60_000);
    transport.failRepo('demo/orbit-watch', { kind: 'server' });
    await service.syncAll();
    const d = await loadDashboard(db, [], clock);
    expect(d.anyFailing).toBe(true);
    expect(d.repos[0]).toMatchObject({ health: 'sync-failing' });
    expect(d.repos[0]!.sync!.lastError).toContain('GitHub had a problem');
    expect(d.stories.length).toBeGreaterThan(5);
    expect(d.attention.length).toBeGreaterThan(3);
  });
});

describe('repositories with no successful sync yet', () => {
  const repo = (id: string, lastSuccessAt: string | null) => ({ id, lastSuccessAt }) as never;
  it('counts the visible ones, whether their first sync is still running or failed', () => {
    const dash = { repos: [repo('a/new', null), repo('a/old', '2026-12-23T10:00:00Z'), repo('a/hidden', null)], visibleIds: ['a/new', 'a/old'] };
    expect(unsyncedCount(dash)).toBe(1);
    expect(unsyncedCount({ ...dash, visibleIds: ['a/old'] })).toBe(0);
    expect(unsyncedCount({ repos: [], visibleIds: [] })).toBe(0);
  });
});
