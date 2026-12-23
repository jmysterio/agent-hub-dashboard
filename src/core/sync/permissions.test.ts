import { describe, expect, it } from 'vitest';
import { fixedClock } from '../clock';
import { migrate } from '../db/migrations';
import { openSqlJs } from '../db/sqljs';
import { FixtureTransport } from '../github/fixture-transport';
import type { GitHubResponse, GitHubTransport } from '../github/transport';
import { DEMO_NOW, demoWorld } from '../../fixtures/demo-world';
import type { WorkflowRun } from '../model';
import { ciFromWorkflowRuns } from './collect';
import { SyncService } from './service';
import { loadPulls, loadSyncStates, registerRepository } from './store';

const NOT_ALLOWED = { message: 'Resource not accessible by personal access token' };
const refuse = (status: number, body: unknown = NOT_ALLOWED): GitHubResponse => ({ status, headers: {}, body });

/** The made-up GitHub, behaving like a fine-grained token that is missing some permissions. */
async function setup(rules: Record<string, GitHubResponse>) {
  const db = await openSqlJs();
  await migrate(db);
  const clock = fixedClock(DEMO_NOW);
  const inner = new FixtureTransport(demoWorld(), clock);
  const hits: Record<string, number> = {};
  const transport: GitHubTransport = {
    mode: 'live',
    async get(path, options) {
      for (const [needle, answer] of Object.entries(rules)) {
        if (path.includes(needle)) {
          hits[needle] = (hits[needle] ?? 0) + 1;
          return answer;
        }
      }
      return inner.get(path, options);
    },
  };
  const service = new SyncService({ db, transport, clock });
  await registerRepository(db, 'demo/orbit-watch', clock);
  return { db, service, hits };
}

const ciOf = async (db: Awaited<ReturnType<typeof setup>>['db']) => Object.fromEntries((await loadPulls(db, ['demo/orbit-watch'])).filter((p) => p.state === 'open').map((p) => [p.number, p.ciState]));

describe('a token that is valid but missing a permission', () => {
  it('cannot read check runs (GitHub lists no such permission for fine-grained tokens): the sync still succeeds, asks once, and takes CI from workflow runs', async () => {
    const full = await setup({});
    await full.service.syncAll();
    const truth = await ciOf(full.db);

    const limited = await setup({ '/check-runs': refuse(403) });
    const [outcome] = await limited.service.syncAll();
    expect(outcome!.ok, JSON.stringify(outcome)).toBe(true);
    expect(limited.hits['/check-runs'], 'asked once, not once per pull request').toBe(1);

    const [state] = await loadSyncStates(limited.db);
    expect(state!.warnings.filter((w) => /check runs/i.test(w))).toHaveLength(2); // what was refused, and what the app did instead
    expect(state!.warnings.join(' ')).toMatch(/workflow runs/i);

    const derived = await ciOf(limited.db);
    expect(Object.values(derived).some((s) => s === 'failing'), `derived ${JSON.stringify(derived)}`).toBe(true);
    // Wherever workflow runs have an opinion, it agrees with the check runs.
    for (const [n, s] of Object.entries(derived)) if (s !== 'none') expect(s, `PR #${n}`).toBe(truth[n]);
  });

  it('missing a permission for an optional section (issues) is a warning, not a failed sync', async () => {
    const { db, service } = await setup({ '/issues?': refuse(403) });
    const [outcome] = await service.syncAll();
    expect(outcome!.ok).toBe(true);
    const [state] = await loadSyncStates(db);
    expect(state!.warnings.some((w) => /^issues:/.test(w) && /not readable with this token/.test(w))).toBe(true);
    expect((await loadPulls(db, ['demo/orbit-watch'])).length).toBeGreaterThan(0); // everything else arrived
  });

  it('missing a permission for a required section (pull requests) fails the sync and says which permission to look at', async () => {
    const { db, service } = await setup({ '/pulls?': refuse(403) });
    const [outcome] = await service.syncAll();
    expect(outcome!.ok).toBe(false);
    expect(outcome!.error!.kind).toBe('forbidden');
    expect(outcome!.error!.message).toMatch(/missing a permission/);
    expect(outcome!.error!.message).toMatch(/Pull requests/);
    const [state] = await loadSyncStates(db);
    expect(state!.status).toBe('failed');
  });

  it('a credential GitHub rejects outright (401) still stops the whole sync', async () => {
    const { service } = await setup({ '/issues?': refuse(401, { message: 'Bad credentials' }) });
    const [outcome] = await service.syncAll();
    expect(outcome!.ok).toBe(false);
    expect(outcome!.error!.message).toMatch(/did not accept the credential/);
  });

  it('a rate limit on an optional section still stops the whole sync', async () => {
    const { service } = await setup({ '/issues?': { status: 403, headers: { 'x-ratelimit-remaining': '0' }, body: { message: 'API rate limit exceeded' } } });
    const [outcome] = await service.syncAll();
    expect(outcome!.ok).toBe(false);
    expect(outcome!.error!.kind).toBe('rate-limit');
  });
});

describe('CI state from workflow runs', () => {
  const run = (over: Partial<WorkflowRun>): WorkflowRun => ({ repoId: 'o/r', id: 1, name: 'CI', headBranch: 'b', headSha: 'abc', event: 'push', status: 'completed', conclusion: 'success', htmlUrl: '', createdAt: '', updatedAt: '', ...over });

  it('says nothing when there are no runs, rather than guessing', () => {
    expect(ciFromWorkflowRuns([])).toBe('none');
  });
  it('a re-run that passed replaces the failure it retried', () => {
    expect(ciFromWorkflowRuns([run({ id: 1, conclusion: 'failure' }), run({ id: 2, conclusion: 'success' })])).toBe('passing');
    expect(ciFromWorkflowRuns([run({ id: 2, conclusion: 'success' }), run({ id: 1, conclusion: 'failure' })])).toBe('passing');
  });
  it('a failure in any workflow fails the pull request; a run still going is pending', () => {
    expect(ciFromWorkflowRuns([run({ id: 1, name: 'CI' }), run({ id: 2, name: 'Lint', conclusion: 'failure' })])).toBe('failing');
    expect(ciFromWorkflowRuns([run({ id: 1, name: 'CI' }), run({ id: 2, name: 'Lint', status: 'in_progress', conclusion: null })])).toBe('pending');
  });
});
