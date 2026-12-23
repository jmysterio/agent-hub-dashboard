import type { Clock } from '../core/clock';
import { migrate } from '../core/db/migrations';
import type { SqlDb } from '../core/db/sqldb';
import { loadDashboard, NO_FILTERS, DEFAULT_POLL_MS, type Dashboard, type StoryFilters } from '../core/dashboard';
import { FixtureTransport } from '../core/github/fixture-transport';
import { DEMO_NOW, demoWorld } from '../fixtures/demo-world';
import { SyncService, type SyncOutcome } from '../core/sync/service';
import { loadRepositories, registerRepository, removeRepository } from '../core/sync/store';

export interface UiState {
  /** Up to two repository ids. Empty means all. */
  selected: string[];
  /** Panel id to expanded. Survives refresh and repository selection. */
  expanded: Record<string, boolean>;
  filters: StoryFilters;
  pollSeconds: number;
}

export const DEFAULT_UI: UiState = {
  selected: [],
  expanded: { horizon: true, attention: true, prs: true, repos: true, kanban: true, spectrum: true, pipeline: true, releases: true, agents: true, events: false, system: false },
  filters: NO_FILTERS,
  pollSeconds: DEFAULT_POLL_MS / 1000,
};

/** Fixture time: starts at the demo date and keeps running, so "2 h ago" means 2 h ago. Controls can jump forward. */
export class FixtureClock implements Clock {
  private offsetMs = 0;
  constructor(
    private readonly startFixtureMs: number,
    private readonly startRealMs: number,
    private readonly realNow: () => number = () => Date.now(),
  ) {}
  now(): Date {
    return new Date(this.startFixtureMs + (this.realNow() - this.startRealMs) + this.offsetMs);
  }
  advance(ms: number): void {
    this.offsetMs += ms;
  }
}

export interface Runtime {
  db: SqlDb;
  mode: 'fixture' | 'live';
  clock: Clock;
  service: SyncService;
  /** Only in fixture mode. */
  fixture: FixtureControls | null;
  loadUi(): Promise<UiState>;
  saveUi(state: UiState): Promise<void>;
  dashboard(selected: string[], pollSeconds: number): Promise<Dashboard>;
  refresh(ids?: string[]): Promise<SyncOutcome[]>;
  addRepository(input: string): Promise<{ id: string }>;
  removeRepository(id: string): Promise<void>;
  /** Repos GitHub would offer that are not registered yet. Fixture mode lists the demo world; live discovery needs the credential. */
  discover(): Promise<string[]>;
  persistClock(): Promise<void>;
  /** Deletes every stored row (registry, cache, UI state). The next start seeds the demo repositories again. */
  resetData(): Promise<void>;
}

export interface FixtureControls {
  transport: FixtureTransport;
  advanceClock(ms: number): Promise<void>;
  setOffline(on: boolean): void;
  failRepo(fullName: string, on: boolean): void;
  isFailing(fullName: string): boolean;
  isOffline(): boolean;
  /** Merge the open orbit-watch build PR, so the next refresh shows a real change and records events. */
  mergeDemoPullRequest(): boolean;
  clearFailures(): void;
}

const meta = async (db: SqlDb, key: string): Promise<string | undefined> => (await db.select<{ value: string }>('SELECT value FROM app_meta WHERE key = ?', [key]))[0]?.value;
const setMeta = (db: SqlDb, key: string, value: string, now: Date) =>
  db.batch([{ sql: 'INSERT INTO app_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', params: [key, value, now.toISOString()] }]);

export interface RuntimeOptions {
  db: SqlDb;
  /** Tests pass a clock; the app builds a FixtureClock. */
  clock?: Clock;
  realNow?: () => number;
}

/**
 * Builds the running app around a database. Fixture mode is the only mode in this build:
 * there is no credential, no network, and no live transport.
 */
export async function createRuntime({ db, clock: given, realNow }: RuntimeOptions): Promise<Runtime> {
  await migrate(db);
  const nowReal = realNow ?? (() => Date.now());
  const saved = await meta(db, 'fixture-clock');
  const anchor = saved ? (JSON.parse(saved) as { fixtureMs: number; realMs: number }) : { fixtureMs: new Date(DEMO_NOW).getTime(), realMs: nowReal() };
  const clock = given ?? new FixtureClock(anchor.fixtureMs + (saved ? nowReal() - anchor.realMs : 0), nowReal(), realNow);
  const transport = new FixtureTransport(demoWorld(), clock);
  const service = new SyncService({ db, transport, clock });

  // First run: register the demo repositories. After that the registry is the user's.
  if (!(await meta(db, 'seeded'))) {
    for (const r of transport.world.repos) await registerRepository(db, r.fullName, clock);
    await setMeta(db, 'seeded', '1', clock.now());
  }

  const fixtureClock = clock instanceof FixtureClock ? clock : null;
  const advanceClock = async (ms: number) => {
    if (fixtureClock) fixtureClock.advance(ms);
    else if ('advance' in clock && typeof clock.advance === 'function') (clock as unknown as { advance(n: number): void }).advance(ms);
  };

  const runtime: Runtime = {
    db, clock, service, mode: 'fixture',
    fixture: {
      transport,
      advanceClock: async (ms) => {
        await advanceClock(ms);
        await runtime.persistClock();
      },
      setOffline: (on) => void (transport.offline = on),
      failRepo: (name, on) => (on ? transport.failRepo(name, { kind: 'server', message: 'Server Error (fixture)' }) : void transport.failures.delete(name.toLowerCase())),
      isFailing: (name) => transport.failures.has(name.toLowerCase()),
      isOffline: () => transport.offline,
      clearFailures: () => transport.clearFailures(),
      mergeDemoPullRequest: () => {
        const repo = transport.world.repos.find((r) => r.fullName === 'demo/orbit-watch');
        const pr = repo?.pulls.find((p) => p.number === 21 && p.state === 'open');
        if (!pr) return false;
        const at = clock.now().toISOString();
        Object.assign(pr, { state: 'closed', merged: true, closed: at, updated: at });
        return true;
      },
    },
    async loadUi() {
      const raw = await meta(db, 'ui-state');
      if (!raw) return structuredClone(DEFAULT_UI);
      try {
        const v = JSON.parse(raw) as Partial<UiState>;
        return { ...structuredClone(DEFAULT_UI), ...v, expanded: { ...DEFAULT_UI.expanded, ...(v.expanded ?? {}) }, filters: { ...NO_FILTERS, ...(v.filters ?? {}) } };
      } catch {
        return structuredClone(DEFAULT_UI);
      }
    },
    saveUi: (state) => setMeta(db, 'ui-state', JSON.stringify(state), clock.now()),
    dashboard: (selected, pollSeconds) => loadDashboard(db, selected, clock, pollSeconds * 1000),
    refresh: (ids) => service.syncAll(ids),
    async addRepository(input) {
      const repo = await registerRepository(db, input, clock);
      await service.syncRepo(repo.id);
      return { id: repo.id };
    },
    removeRepository: (id) => removeRepository(db, id),
    async discover() {
      const have = new Set((await loadRepositories(db)).map((r) => r.id));
      return transport.world.repos.map((r) => r.fullName).filter((n) => !have.has(n.toLowerCase()));
    },
    async resetData() {
      const tables = await db.select<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
      await db.batch(tables.map((t) => ({ sql: `DELETE FROM "${t.name}"` })));
    },
    async persistClock() {
      if (!fixtureClock) return;
      await setMeta(db, 'fixture-clock', JSON.stringify({ fixtureMs: fixtureClock.now().getTime(), realMs: nowReal() }), clock.now());
    },
  };
  await runtime.persistClock();
  return runtime;
}
