import { describe, expect, it } from 'vitest';
import { fixedClock } from '../clock';
import { migrate } from '../db/migrations';
import { openSqlJs } from '../db/sqljs';
import { FixtureTransport } from '../github/fixture-transport';
import { DEMO_NOW, demoWorld } from '../../fixtures/demo-world';
import { SyncService, type SyncProgress } from './service';
import { registerRepository } from './store';

async function run(repos: string[]) {
  const db = await openSqlJs();
  await migrate(db);
  const clock = fixedClock(DEMO_NOW);
  const service = new SyncService({ db, transport: new FixtureTransport(demoWorld(), clock), clock });
  for (const r of repos) await registerRepository(db, r, clock);
  const seen: (SyncProgress | null)[] = [];
  service.onProgress = (p) => seen.push(p && { ...p });
  const outcomes = await service.syncAll();
  return { seen, outcomes, service };
}

describe('sync progress', () => {
  it('counts requests up from zero for the repository being synced, and ends with null', async () => {
    const { seen, outcomes, service } = await run(['demo/orbit-watch']);
    expect(seen[0]).toEqual({ repo: 'orbit-watch', requests: 0 });
    const counts = seen.filter((p): p is SyncProgress => p !== null).map((p) => p.requests);
    const total = outcomes[0]!.requests;
    expect(total).toBeGreaterThan(10);
    expect(counts).toEqual(Array.from({ length: total + 1 }, (_, i) => i)); // 0 at the start, then 1, 2, 3 ... one report per request, never skipping or repeating
    expect(seen.at(-1)).toBeNull();
    expect(service.client.onRequest).toBeNull(); // nothing keeps reporting after the sync
  });

  it('starts again from zero for each repository, hub first', async () => {
    const { seen } = await run(['demo/orbit-watch', 'demo/agent-hub']);
    const starts = seen.filter((p) => p?.requests === 0).map((p) => p!.repo);
    expect(starts).toEqual(['agent-hub', 'orbit-watch']);
  });
});
