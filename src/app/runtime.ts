import { systemClock, type Clock } from '../core/clock';
import { migrate } from '../core/db/migrations';
import type { SqlDb } from '../core/db/sqldb';
import { loadDashboard, NO_FILTERS, DEFAULT_POLL_MS, type Dashboard, type StoryFilters } from '../core/dashboard';
import { FixtureTransport } from '../core/github/fixture-transport';
import type { GitHubTransport } from '../core/github/transport';
import { cleanOrder, type RepoOrder } from '../core/order';
import { cleanScales, FIT, type Scales } from '../core/scales';
import { DEMO_NOW, demoWorld } from '../fixtures/demo-world';
import { SyncService, type SyncOutcome, type SyncProgress } from '../core/sync/service';
import { loadRepositories, parseRepoName, PRIORITIES_KEY, registerRepository, removeRepository } from '../core/sync/store';

/** Which of the two dashboards is on screen. */
export type Look = 'classic' | 'atmosphere';

/** A repository's monitor in the Atmosphere look: which picture it shows, and how many finished stories it had when it got it. */
export interface Monitor {
  picture: number;
  /** Null when the repository was hidden at the time, so the count was not known. */
  done: number | null;
}

export interface UiState {
  look: Look;
  /** Repository id to its monitor. Kept, so a picture changes only when a story is finished or a repository is added. */
  monitors: Record<string, Monitor>;
  /** Up to two repository ids. Empty means all. */
  selected: string[];
  /** Panel id to expanded. Survives refresh and repository selection. */
  expanded: Record<string, boolean>;
  filters: StoryFilters;
  pollSeconds: number;
  /** The lifecycle spectrum's axis scales in the Classic look. */
  spectrum: Scales;
  /** The owner's order for the repository list, in both looks. */
  repoOrder: RepoOrder;
}

export const DEFAULT_UI: UiState = {
  look: 'classic',
  monitors: {},
  selected: [],
  expanded: { horizon: true, attention: true, prs: true, repos: true, kanban: true, spectrum: true, pipeline: true, releases: true, agents: true, priorities: true, connection: false, system: false },
  filters: NO_FILTERS,
  pollSeconds: DEFAULT_POLL_MS / 1000,
  spectrum: FIT,
  repoOrder: [],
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
  /** True when this build can reach GitHub (the desktop app). The browser build is fixture-only. */
  canGoLive: boolean;
  /**
   * Changes the data source. Clears the cached data (it is only a copy of GitHub, or of the demo),
   * remembers each mode's repository list, and resets the selection. The caller then builds a new runtime.
   */
  switchMode(next: 'fixture' | 'live'): Promise<void>;
  /** Follow a running sync. Returns a function that stops following. */
  onProgress(listener: (progress: SyncProgress | null) => void): () => void;
  loadUi(): Promise<UiState>;
  saveUi(state: UiState): Promise<void>;
  dashboard(selected: string[], pollSeconds: number): Promise<Dashboard>;
  refresh(ids?: string[]): Promise<SyncOutcome[]>;
  addRepository(input: string): Promise<{ id: string }>;
  removeRepository(id: string): Promise<void>;
  /** Repositories not added yet: the demo world in fixture mode, the ones the token can see in live mode. Never throws. */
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
  /** Push build work to the telemetry-export branch, so its story moves to In progress. */
  startDemoBuild(): boolean;
  /** Mark the draft solar-storm-banner pull request ready, so its story moves to Review ready. */
  readyDemoPullRequest(): boolean;
}

const meta = async (db: SqlDb, key: string): Promise<string | undefined> => (await db.select<{ value: string }>('SELECT value FROM app_meta WHERE key = ?', [key]))[0]?.value;
const setMeta = (db: SqlDb, key: string, value: string, now: Date) =>
  db.batch([{ sql: 'INSERT INTO app_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', params: [key, value, now.toISOString()] }]);

export interface RuntimeOptions {
  db: SqlDb;
  /** The desktop app passes the Rust-backed transport. Without it, only fixture mode exists. */
  liveTransport?: GitHubTransport;
  /** Tests pass a clock; the app builds a FixtureClock. */
  clock?: Clock;
  realNow?: () => number;
}

const metaSql = 'INSERT INTO app_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at';

/** Plain words for the one request that decides whether a repository can be added in live mode. */
function explainProbe(status: number, body: unknown, rateRemaining: string | undefined, fullName: string): string | null {
  if (status >= 200 && status < 300) return null;
  const said = typeof (body as { message?: unknown })?.message === 'string' ? (body as { message: string }).message : '';
  if (status === 404) return `GitHub can't see ${fullName} with this token. Check the spelling, and that the token is allowed to read it.`;
  if (status === 401) return 'GitHub does not accept the stored token. Open Connection and replace it.';
  if (status === 429 || (status === 403 && (rateRemaining === '0' || /rate limit/i.test(said)))) return "GitHub's request limit is used up for now. Try again after it resets.";
  if (status === 403) return `GitHub refused the request${said ? `: ${said}` : ''}. The token may lack permission for ${fullName}.`;
  return `GitHub answered ${status}${said ? `: ${said}` : ''}.`;
}

/**
 * Builds the running app around a database. Two modes share one set of tables:
 * fixture mode (made-up GitHub, a fixture clock) and live mode (the desktop app's Rust transport, the real clock).
 * The mode is a setting in app_meta. The credential is never in the database.
 */
export async function createRuntime({ db, liveTransport, clock: given, realNow }: RuntimeOptions): Promise<Runtime> {
  await migrate(db);
  const nowReal = realNow ?? (() => Date.now());
  const mode: 'fixture' | 'live' = (await meta(db, 'data-mode')) === 'live' && liveTransport ? 'live' : 'fixture';

  const saved = await meta(db, 'fixture-clock');
  const anchor = saved ? (JSON.parse(saved) as { fixtureMs: number; realMs: number }) : { fixtureMs: new Date(DEMO_NOW).getTime(), realMs: nowReal() };
  const clock = given ?? (mode === 'live' ? systemClock : new FixtureClock(anchor.fixtureMs + (saved ? nowReal() - anchor.realMs : 0), nowReal(), realNow));
  const fixtureTransport = mode === 'fixture' ? new FixtureTransport(demoWorld(), clock) : null;
  const transport: GitHubTransport = mode === 'live' ? liveTransport! : fixtureTransport!;
  const service = new SyncService({ db, transport, clock });
  const followers = new Set<(progress: SyncProgress | null) => void>();
  service.onProgress = (progress) => followers.forEach((f) => f(progress));

  // First run in a mode: restore the list this mode had, or (fixture only) register the demo repositories.
  // After that the registry is the user's.
  const seedKey = mode === 'live' ? 'seeded-live' : 'seeded';
  if (!(await meta(db, seedKey))) {
    const remembered = await meta(db, `repos:${mode}`);
    const wanted = remembered ? (JSON.parse(remembered) as string[]) : (fixtureTransport?.world.repos.map((r) => r.fullName) ?? []);
    for (const name of wanted) await registerRepository(db, name, clock);
    await setMeta(db, seedKey, '1', clock.now());
  }

  const fixtureClock = clock instanceof FixtureClock ? clock : null;
  const advanceClock = async (ms: number) => {
    if (fixtureClock) fixtureClock.advance(ms);
    else if ('advance' in clock && typeof clock.advance === 'function') (clock as unknown as { advance(n: number): void }).advance(ms);
  };

  const runtime: Runtime = {
    db, clock, service, mode,
    canGoLive: !!liveTransport,
    fixture: !fixtureTransport ? null : {
      transport: fixtureTransport,
      advanceClock: async (ms) => {
        await advanceClock(ms);
        await runtime.persistClock();
      },
      setOffline: (on) => void (fixtureTransport.offline = on),
      failRepo: (name, on) => (on ? fixtureTransport.failRepo(name, { kind: 'server', message: 'Server Error (fixture)' }) : void fixtureTransport.failures.delete(name.toLowerCase())),
      isFailing: (name) => fixtureTransport.failures.has(name.toLowerCase()),
      isOffline: () => fixtureTransport.offline,
      clearFailures: () => fixtureTransport.clearFailures(),
      mergeDemoPullRequest: () => {
        const repo = fixtureTransport.world.repos.find((r) => r.fullName === 'demo/orbit-watch');
        const pr = repo?.pulls.find((p) => p.number === 21 && p.state === 'open');
        if (!pr) return false;
        const at = clock.now().toISOString();
        Object.assign(pr, { state: 'closed', merged: true, closed: at, updated: at });
        return true;
      },
      startDemoBuild: () => {
        const repo = fixtureTransport.world.repos.find((r) => r.fullName === 'demo/orbit-watch');
        if (!repo || repo.branches.some((b) => b.name === 'feature/telemetry-export')) return false;
        repo.branches.push({ name: 'feature/telemetry-export', changed: ['src/telemetry/export.ts'] });
        return true;
      },
      readyDemoPullRequest: () => {
        const pr = fixtureTransport.world.repos.find((r) => r.fullName === 'demo/orbit-watch')?.pulls.find((p) => p.number === 22 && p.draft);
        if (!pr) return false;
        Object.assign(pr, { draft: false, updated: clock.now().toISOString() });
        return true;
      },
    },
    onProgress(listener) {
      followers.add(listener);
      return () => void followers.delete(listener);
    },
    async loadUi() {
      const raw = await meta(db, 'ui-state');
      if (!raw) return structuredClone(DEFAULT_UI);
      try {
        const v = JSON.parse(raw) as Partial<UiState>;
        return { ...structuredClone(DEFAULT_UI), ...v, look: v.look === 'atmosphere' ? 'atmosphere' : 'classic', expanded: { ...DEFAULT_UI.expanded, ...(v.expanded ?? {}) }, filters: { ...NO_FILTERS, ...(v.filters ?? {}) }, spectrum: cleanScales(v.spectrum), repoOrder: cleanOrder(v.repoOrder) };
      } catch {
        return structuredClone(DEFAULT_UI);
      }
    },
    saveUi: (state) => setMeta(db, 'ui-state', JSON.stringify(state), clock.now()),
    dashboard: (selected, pollSeconds) => loadDashboard(db, selected, clock, pollSeconds * 1000),
    refresh: (ids) => service.syncAll(ids),
    async addRepository(input) {
      const parsed = parseRepoName(input);
      if (mode === 'live' && parsed) {
        // Ask GitHub first: a repository it cannot show us should not become a permanently failing row.
        const fullName = `${parsed.owner}/${parsed.name}`;
        const res = await transport.get(`/repos/${parsed.owner}/${parsed.name}`);
        const problem = explainProbe(res.status, res.body, res.headers['x-ratelimit-remaining'], fullName);
        if (problem) throw new Error(problem);
      }
      const repo = await registerRepository(db, input, clock);
      await service.syncRepo(repo.id);
      return { id: repo.id };
    },
    removeRepository: (id) => removeRepository(db, id),
    async discover() {
      const have = new Set((await loadRepositories(db)).map((r) => r.id));
      if (fixtureTransport) return fixtureTransport.world.repos.map((r) => r.fullName).filter((n) => !have.has(n.toLowerCase()));
      try {
        const res = await transport.get('/user/repos?per_page=100&sort=pushed');
        if (res.status !== 200 || !Array.isArray(res.body)) return [];
        const found = (res.body as { full_name?: unknown }[]).map((r) => r.full_name).filter((n): n is string => typeof n === 'string');
        return found.filter((n) => !have.has(n.toLowerCase())).slice(0, 12);
      } catch {
        return []; // a convenience, never an error
      }
    },
    async switchMode(next) {
      if (next === mode) return;
      if (next === 'live' && !liveTransport) throw new Error('Live data needs the desktop app.');
      const now = clock.now();
      const names = (await loadRepositories(db)).map((r) => r.fullName);
      const ui = await runtime.loadUi();
      const tables = await db.select<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'app_meta'");
      // One atomic step: the old mode's data goes, its repository list is remembered, the new mode starts clean.
      await db.batch([
        ...tables.map((t) => ({ sql: `DELETE FROM "${t.name}"` })),
        { sql: metaSql, params: [`repos:${mode}`, JSON.stringify(names), now.toISOString()] },
        { sql: 'DELETE FROM app_meta WHERE key = ?', params: [next === 'live' ? 'seeded-live' : 'seeded'] },
        { sql: 'DELETE FROM app_meta WHERE key LIKE ?', params: [`${PRIORITIES_KEY}%`] },
        { sql: metaSql, params: ['data-mode', next, now.toISOString()] },
        { sql: metaSql, params: ['ui-state', JSON.stringify({ ...ui, selected: [], filters: NO_FILTERS }), now.toISOString()] },
      ]);
    },
    async resetData() {
      const tables = await db.select<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
      await db.batch(tables.map((t) => ({ sql: `DELETE FROM "${t.name}"` })));
    },
    async persistClock() {
      if (!fixtureClock || mode !== 'fixture') return;
      await setMeta(db, 'fixture-clock', JSON.stringify({ fixtureMs: fixtureClock.now().getTime(), realMs: nowReal() }), clock.now());
    },
  };
  await runtime.persistClock();
  return runtime;
}
