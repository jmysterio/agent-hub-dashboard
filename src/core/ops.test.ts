import { describe, expect, it } from 'vitest';
import { agentStatuses, pipelineHealth, releaseMonitor, retryTrace } from './ops';
import type { PullRequest, ReleaseInfo, WorkflowRun } from './model';

const run = (over: Partial<WorkflowRun>): WorkflowRun => ({ repoId: 'a/b', id: 1, name: 'CI', headBranch: 'main', headSha: 'x', event: 'push', status: 'completed', conclusion: 'success', htmlUrl: 'https://github.com/a/b/actions/runs/1', createdAt: '2026-12-23T10:00:00Z', updatedAt: '2026-12-23T10:00:00Z', ...over });
const pr = (over: Partial<PullRequest>): PullRequest => ({ repoId: 'a/b', number: 1, title: 't', state: 'open', draft: false, merged: false, author: null, headRef: 'feature/x', baseRef: 'main', labels: [], htmlUrl: 'https://github.com/a/b/pull/1', createdAt: '', updatedAt: '', closedAt: null, mergedAt: null, storyId: null, kind: 'build', reviewState: 'none', ciState: 'none', qaState: 'none', retryCap: false, files: null, ...over });

describe('pipeline health', () => {
  it('keeps only the newest run of each workflow on each branch', () => {
    const rows = pipelineHealth([run({ id: 1, conclusion: 'failure', updatedAt: '2026-12-23T09:00:00Z' }), run({ id: 2, conclusion: 'success', updatedAt: '2026-12-23T11:00:00Z' })], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ state: 'passing', detail: 'success' });
  });
  it('recovered runs stop counting as failures, and a failure later than a pass does count', () => {
    const rows = pipelineHealth([run({ id: 1, conclusion: 'success', updatedAt: '2026-12-23T09:00:00Z' }), run({ id: 2, conclusion: 'failure', updatedAt: '2026-12-23T11:00:00Z' })], []);
    expect(rows[0]!.state).toBe('failing');
  });
  it('treats unfinished runs as running, and unknown conclusions as no result', () => {
    expect(pipelineHealth([run({ status: 'in_progress', conclusion: null })], [])[0]).toMatchObject({ state: 'running', detail: 'in progress' });
    expect(pipelineHealth([run({ conclusion: 'skipped' })], [])[0]!.state).toBe('unknown');
  });
  it('lists failures first, then running, then passing', () => {
    const rows = pipelineHealth([run({ name: 'A', conclusion: 'success' }), run({ id: 2, name: 'B', conclusion: 'failure' }), run({ id: 3, name: 'C', status: 'queued', conclusion: null })], []);
    expect(rows.map((r) => r.name)).toEqual(['B', 'C', 'A']);
  });
  it('keeps same-named workflows in different repositories apart', () => {
    expect(pipelineHealth([run({ repoId: 'a/b' }), run({ id: 2, repoId: 'c/d' })], [])).toHaveLength(2);
  });
  it('marks a run whose branch has an open pull request', () => {
    const rows = pipelineHealth([run({ headBranch: 'feature/x', conclusion: 'failure' })], [pr({ headRef: 'feature/x' })]);
    expect(rows[0]!.onOpenPull).toBe(true);
    expect(pipelineHealth([run({ headBranch: 'feature/x' })], [pr({ headRef: 'feature/x', state: 'closed' })])[0]!.onOpenPull).toBe(false);
  });
});

describe('release monitor', () => {
  const info = (over: Partial<ReleaseInfo>): ReleaseInfo => ({ repoId: 'a/b', name: 'v2026.12.17d', kind: 'tag', sha: null, observedAt: '', ...over });
  it('finds the newest tag by Agent Hub version order, not by text order', () => {
    const [r] = releaseMonitor(['a/b'], [info({ name: 'v2026.12.17d' }), info({ name: 'v2026.12.19' }), info({ name: 'v2026.12.9' }), info({ name: 'latest' })], []);
    expect(r!.latestTag).toBe('v2026.12.19');
  });
  it('lists release branches newest first and release pull requests waiting to ship', () => {
    const [r] = releaseMonitor(['a/b'], [info({ name: 'release/2026-12-22', kind: 'release-branch' }), info({ name: 'release/2026-12-23', kind: 'release-branch' })], [pr({ number: 26, kind: 'release', headRef: 'release/2026-12-23', draft: true }), pr({ number: 7, kind: 'build' }), pr({ number: 8, kind: 'release', state: 'closed' })]);
    expect(r!.releaseBranches).toEqual(['release/2026-12-23', 'release/2026-12-22']);
    expect(r!.openReleasePulls.map((p) => p.number)).toEqual([26]);
  });
  it('reports a repository with no tags and no release branch plainly', () => {
    expect(releaseMonitor(['a/b'], [], [])[0]).toEqual({ repoId: 'a/b', latestTag: null, releaseBranches: [], openReleasePulls: [] });
  });
});

describe('agent status', () => {
  const def = (name: string, repoId = 'a/hub') => ({ repoId, fileName: `${name.toLowerCase()}.md`, name, role: 'Developer', model: 'sonnet', modelNote: null, sections: [] });
  it('is Unknown for every agent, and says why, because no events exist', () => {
    const out = agentStatuses([def('Jesse'), def('Hyma')]);
    expect(out.map((a) => a.status)).toEqual(['Unknown', 'Unknown']);
    expect(out[0]!.reason).toMatch(/No agent events yet/);
  });
  it('lists an agent once even when several repositories carry its file', () => {
    expect(agentStatuses([def('Jesse', 'a/hub'), def('Jesse', 'a/other')])).toHaveLength(1);
  });
});

describe('pipeline run length', () => {
  it('gives minutes from start to last update for a finished run, and none for one still going', () => {
    const [done] = pipelineHealth([run({ createdAt: '2026-12-23T10:00:00Z', updatedAt: '2026-12-23T10:06:30Z' })], []);
    expect(done!.minutes).toBe(6.5);
    const [going] = pipelineHealth([run({ status: 'in_progress', conclusion: null, createdAt: '2026-12-23T10:00:00Z', updatedAt: '2026-12-23T10:06:00Z' })], []);
    expect(going!.minutes).toBeNull();
  });
  it('never reports a negative or made-up length', () => {
    expect(pipelineHealth([run({ createdAt: '2026-12-23T10:06:00Z', updatedAt: '2026-12-23T10:00:00Z' })], [])[0]!.minutes).toBe(0);
    expect(pipelineHealth([run({ createdAt: '' })], [])[0]!.minutes).toBeNull();
  });
});

// Scenario names match docs/requirements/features/agent-retry-graphs.feature.
describe("Jesse's screen shows his retries, like an oscilloscope", () => {
  const now = new Date('2026-12-23T14:00:00Z');
  let id = 0;
  /** A run for push `sha`, on day `day` of December. */
  const at = (day: number, sha: string, conclusion: string, over: Partial<WorkflowRun> = {}) => run({ id: ++id, headBranch: 'feature/x', headSha: sha, conclusion, createdAt: `2026-12-${day}T10:00:00Z`, updatedAt: `2026-12-${day}T10:05:00Z`, ...over });

  it('Retries show as a line', () => {
    // Red, red again, then green, all on one branch. Two pushes came after a red check.
    expect(retryTrace([at(20, 'a', 'failure'), at(20, 'b', 'timed_out', { createdAt: '2026-12-20T12:00:00Z' }), at(22, 'c', 'success')], now)).toEqual({ since: '2026-12-20', days: [1, 0, 1, 0], total: 2 });
  });
  it('No retries is a flat line', () => {
    expect(retryTrace([at(21, 'a', 'success'), at(22, 'b', 'success')], now)).toEqual({ since: '2026-12-21', days: [0, 0, 0], total: 0 });
  });
  it("No data isn't shown as zero", () => {
    expect(retryTrace([], now)).toBeNull();
    expect(retryTrace([at(21, 'a', 'success', { createdAt: '' })], now)).toBeNull();
  });
  it('starts where every repository is covered, so days nobody loaded are not drawn as zero', () => {
    const quiet = [at(10, 'q', 'success', { repoId: 'c/quiet' })];
    // The busy repository has as many runs as the app loads, so what came before the 21st is unknown.
    const busy = Array.from({ length: 50 }, (_, i) => at(i < 25 ? 21 : 22, i < 25 ? 'a' : 'b', i < 25 ? 'failure' : 'success', { name: `check ${i % 25}` }));
    expect(retryTrace([...quiet, ...busy], now)).toEqual({ since: '2026-12-21', days: [0, 1, 0], total: 1 });
    expect(retryTrace([...quiet, ...busy.slice(1)], now)!.since).toBe('2026-12-10'); // one fewer: everything it has is loaded
  });
  it('counts a push once, however many of its checks run', () => {
    expect(retryTrace([at(20, 'a', 'failure', { name: 'CI' }), at(20, 'a', 'failure', { name: 'Security' }), at(21, 'b', 'success', { name: 'CI' }), at(21, 'b', 'success', { name: 'Security' })], now)!.total).toBe(1);
  });
  it('only counts build branches, and keeps branches and repositories apart', () => {
    expect(retryTrace([at(20, 'a', 'failure', { headBranch: 'release/2026-12-20' }), at(21, 'b', 'success', { headBranch: 'release/2026-12-20' })], now)!.total).toBe(0);
    expect(retryTrace([at(20, 'a', 'failure'), at(21, 'b', 'success', { headBranch: 'feature/y' }), at(21, 'c', 'success', { repoId: 'c/d' })], now)!.total).toBe(0);
  });
  it("a skipped run doesn't hide a red check, and a cancelled one isn't red", () => {
    expect(retryTrace([at(20, 'a', 'failure'), at(20, 'a', 'skipped', { createdAt: '2026-12-20T11:00:00Z' }), at(21, 'b', 'success')], now)!.total).toBe(1);
    expect(retryTrace([at(20, 'a', 'cancelled'), at(21, 'b', 'success')], now)!.total).toBe(0);
  });
  it('a check that went green again on the same push needed no fix', () => {
    expect(retryTrace([at(20, 'a', 'failure'), at(20, 'a', 'success', { createdAt: '2026-12-20T11:00:00Z' }), at(21, 'b', 'success')], now)!.total).toBe(0);
  });
  it('The other agents stay as they are', () => {
    const def = (name: string) => ({ repoId: 'a/hub', path: '', fileName: `${name}.md`, name, role: null, model: null }) as unknown as Parameters<typeof agentStatuses>[0][number];
    const [jesse, marie] = agentStatuses([def('Jesse'), def('Marie')], null);
    expect(jesse!.retries).toBeNull();
    expect(marie).not.toHaveProperty('retries');
  });
});
