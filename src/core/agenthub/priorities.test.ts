import { beforeEach, describe, expect, it } from 'vitest';
import { demoWorld, DEMO_NOW } from '../../fixtures/demo-world';
import { fixedClock } from '../clock';
import { loadDashboard } from '../dashboard';
import { migrate } from '../db/migrations';
import type { SqlDb } from '../db/sqldb';
import { openSqlJs } from '../db/sqljs';
import { FixtureTransport } from '../github/fixture-transport';
import { SyncService } from '../sync/service';
import { registerRepository, removeRepository } from '../sync/store';
import { parsePriorities, type PriorityItem } from './priorities';

// Scenario names match docs/requirements/features/priorities-in-activity.feature.

const clock = fixedClock(DEMO_NOW);
const HUB = 'demo/agent-hub';
let db: SqlDb;
let transport: FixtureTransport;
let service: SyncService;
beforeEach(async () => {
  db = await openSqlJs();
  await migrate(db);
  transport = new FixtureTransport(demoWorld(), clock);
  service = new SyncService({ db, transport, clock });
  for (const r of [HUB, 'demo/clean-slate']) await registerRepository(db, r, clock);
});

const files = () => transport.world.repos.find((r) => r.fullName === HUB)!.files['main']!;
const box = async (selected: string[] = []) => (await loadDashboard(db, selected, clock)).priorities;
const lines = (items: PriorityItem[], pad = ''): string[] => items.flatMap((i) => [`${pad}${i.label} ${i.text}`, ...lines(i.items, `${pad}  `)]);

describe('Agent Hub priorities', () => {
  it('The priorities show', async () => {
    await service.syncAll();
    const shown = await box();
    expect(shown).toMatchObject({ state: 'ok', updated: '2026-12-19' });
    expect(lines(shown.items)).toEqual([
      '1. **Orbit Watch** (`orbit-watch`): ship the decay alerts. In this order:',
      '  1. Fix the failing Rulebook check.',
      '  2. Merge the alerts.',
      '2. **Weather Loom**: move it to the newest [Agent Hub](https://github.com/demo/agent-hub).',
      '3. **Everything else** fits around those.',
    ]);
    expect(await box(['demo/clean-slate'])).toEqual(shown); // whichever repo is on screen
  });

  it('It stays current', async () => {
    await service.syncAll();
    files()['priorities.md'] = '# Priorities\n\nUpdated: 2026-12-23\n\n1. Something new\n';
    await service.syncAll();
    expect(await box()).toEqual({ state: 'ok', updated: '2026-12-23', items: [{ label: '1.', text: 'Something new', items: [] }] });
    delete files()['priorities.md'];
    await service.syncAll();
    expect(await box()).toEqual({ state: 'no-list', updated: null, items: [] });
  });

  it('keeps the last list when the file cannot be read, and says so in the notes', async () => {
    await service.syncAll();
    const before = await box();
    files()['priorities.md'] = '1. Newer';
    const get = transport.get.bind(transport);
    transport.get = (path, o) => (path.includes('priorities.md') ? Promise.resolve({ status: 500, headers: {}, body: { message: 'Server error' } }) : get(path, o));
    await service.syncAll();
    expect(await box()).toEqual(before);
    const [row] = await db.select<{ w: string }>("SELECT warnings_json AS w FROM sync_state WHERE repo_id = 'demo/agent-hub'");
    expect(row!.w).toContain('priorities.md');
  });

  it('says why there is no list', async () => {
    expect((await box()).state).toBe('not-read');
    await service.syncAll();
    await removeRepository(db, HUB);
    expect((await box()).state).toBe('no-hub');
    await registerRepository(db, HUB, clock);
    expect((await box()).state).toBe('not-read'); // nothing left over from before
  });
});

describe('parsePriorities', () => {
  it('keeps the file’s numbers, nesting and wrapped lines, and leaves everything else out', () => {
    const md = '# Priorities\r\n\r\nUpdated: 2026-12-19. If this date is old, ask me.\r\n\r\nOther repos: ready\r\n\r\n2. **First**: goes\r\n   on here\r\n   - a point\r\n     1) deep\r\n   - another\r\n\r\n   still another\r\n7. Second\r\n\r\nA closing thought.\r\n';
    const { updated, items } = parsePriorities(md);
    expect(updated).toBe('2026-12-19');
    expect(lines(items)).toEqual(['2. **First**: goes on here', '  • a point', '    1) deep', '  • another still another', '7. Second']);
  });
  it('has no list and no date for an empty file', () => expect(parsePriorities('')).toEqual({ updated: null, items: [] }));
});
