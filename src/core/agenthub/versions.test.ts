import { beforeAll, describe, expect, it } from 'vitest';
import { demoWorld, DEMO_NOW } from '../../fixtures/demo-world';
import { fixedClock } from '../clock';
import { loadDashboard } from '../dashboard';
import { migrate } from '../db/migrations';
import type { SqlDb } from '../db/sqldb';
import { openSqlJs } from '../db/sqljs';
import { FixtureTransport } from '../github/fixture-transport';
import type { Repository } from '../model';
import { SyncService } from '../sync/service';
import { registerRepository } from '../sync/store';
import { hubVersions } from './versions';

// Scenario names match docs/requirements/features/releases-agent-hub-versions.feature.

const REPOS = ['demo/agent-hub', 'demo/orbit-watch', 'demo/weather-loom', 'demo/clean-slate'];
const clock = fixedClock(DEMO_NOW);
let db: SqlDb;
beforeAll(async () => {
  db = await openSqlJs();
  await migrate(db);
  for (const r of REPOS) await registerRepository(db, r, clock);
  await new SyncService({ db, transport: new FixtureTransport(demoWorld(), clock), clock }).syncAll();
});

type Bits = Pick<Repository, 'id' | 'agentHubRole' | 'agentHubVersion' | 'adoptionState' | 'lastSuccessAt'>;
const repo = (id: string, version: string | null, more: Partial<Bits> = {}): Bits => ({ id, agentHubRole: 'adopter', agentHubVersion: version, adoptionState: 'unknown', lastSuccessAt: DEMO_NOW, ...more });
const hub = repo('me/agent-hub', 'v2026.12.19', { agentHubRole: 'hub' });
const words = (repos: Bits[]) => hubVersions(repos, repos.map((r) => r.id)).map((v) => v.text);

describe('Agent Hub version per repo', () => {
  it('Each repo and its version', async () => {
    const { versions } = await loadDashboard(db, [], clock);
    expect(versions.map((v) => v.repoId).sort()).toEqual([...REPOS].sort());
    const text = (id: string) => versions.find((v) => v.repoId === id)!.text;
    expect(text('demo/orbit-watch')).toBe('v2026.12.19, newest');
    expect(text('demo/agent-hub')).toBe('Agent Hub itself, v2026.12.19');
    expect(text('demo/clean-slate')).toBe('Doesn’t follow Agent Hub');
  });

  it('Behind is easy to spot', async () => {
    const { versions } = await loadDashboard(db, [], clock);
    expect(versions[0]).toEqual({ repoId: 'demo/weather-loom', state: 'behind', text: 'v2026.12.17d, v2026.12.19 is out' });
    expect(versions.filter((v) => v.state === 'behind')).toHaveLength(1);
    // Showing one repo still compares it with the hub, which is off screen.
    expect((await loadDashboard(db, ['demo/weather-loom'], clock)).versions).toEqual([versions[0]]);
  });

  it('follows the hub at once, whatever each repo looked like when it last synced', () => {
    expect(words([hub, repo('me/a', 'v2026.12.17d', { adoptionState: 'differs-unconfirmed' })])).toEqual(['v2026.12.17d, v2026.12.19 is out', 'Agent Hub itself, v2026.12.19']);
    expect(words([hub, repo('me/a', 'v2026.12.19b')])[1]).toBe('v2026.12.19b, newest'); // the hub's own sync is the late one
  });

  it('says so when it cannot tell, instead of guessing', () => {
    expect(words([repo('me/a', 'v2026.12.19')])).toEqual(['v2026.12.19, can’t tell if a newer one is out']);
    expect(words([hub, repo('me/a', 'v-next')])[1]).toBe('v-next, can’t tell if a newer one is out');
    expect(words([hub, repo('me/a', null)])[1]).toBe('Version not known');
    expect(words([hub, repo('me/a', null, { lastSuccessAt: null, agentHubRole: 'none' })])[1]).toBe('Waiting for its first sync');
    expect(words([repo('me/agent-hub', null, { agentHubRole: 'hub' })])).toEqual(['Agent Hub itself, version not known']);
  });
});
