import { readFileSync } from 'node:fs';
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

// Scenario names match docs/requirements/features/priorities-box-readable.feature.
describe('Priorities under headings', () => {
  // Agent Hub's own file as it was on 2026-12-28.
  const real = readFileSync('src/fixtures/priorities-2026-12-28.md', 'utf8');

  it('Each priority shows by name', () => {
    const { items } = parsePriorities(real);
    expect(items.map((i) => `${i.label} ${i.text}`)).toEqual([
      '1. Agent Hub — Build a dependable development ecosystem',
      '2. Obsidian — Plan its introduction into my workflow',
      '3. Become a more capable, creative AI developer',
      '4. Fieldnotes — Plan and create',
      '5. Create more. Learn more.',
    ]);
    expect(items.every((i) => i.heading)).toBe(true);
    expect(lines(items[1]!.items)).toEqual([
      ' Determine how Obsidian can meaningfully improve my personal knowledge management, development workflows, and collaboration with AI agents.',
      ' Focus on:',
      '1. Identify practical use cases.',
      '2. Start small. Establish value before expanding.',
      '3. Security first. Understand data handling, access, integrations, and privacy before introducing sensitive information.',
      '4. Identify opportunities for integration with Agent Hub and existing tools.',
      ' The immediate objective is to finish planning and establish an incremental adoption strategy, not to migrate everything at once.',
    ]);
    // The sections that aren't priorities, and the rules between them.
    expect(lines(items).join('\n')).not.toMatch(/Prioritize impact|Weekly Planning|Review these priorities|Ultimate objective|more than 30 days old|---/);
  });

  it('The date shows', () => expect(parsePriorities(real).updated).toBe('2026-12-19'));

  it('The older format still reads', () => {
    const { items } = parsePriorities('# Priorities\n\nUpdated: 2026-12-19\n\n1. One\n\n## Later\n\nNot now.\n\n2. Two\n');
    expect(items).toEqual([{ label: '1.', text: 'One', items: [] }, { label: '2.', text: 'Two', items: [] }]);
  });

  it('keeps a wrapped paragraph together, and a priority with nothing under it', () => {
    expect(parsePriorities('### 1. First\nOne line\nand its end.\n- a point\n  goes on\n\nAfter it.\n### 2) Second ###\n## Other\n- no\n').items).toEqual([
      { label: '1.', text: 'First', heading: true, items: [{ label: '', text: 'One line and its end.', items: [] }, { label: '•', text: 'a point goes on', items: [] }, { label: '', text: 'After it.', items: [] }] },
      { label: '2)', text: 'Second', heading: true, items: [] },
    ]);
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
