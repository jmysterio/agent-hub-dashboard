import type { Clock } from '../clock';
import type { SqlDb } from '../db/sqldb';
import { GitHubClient, pruneRawCache } from '../github/client';
import { GitHubError, type GitHubTransport } from '../github/transport';
import { collectRepo } from './collect';
import { loadRepositories, markSyncing, persistSnapshot, recordSyncFailure } from './store';

export interface SyncOutcome {
  repoId: string;
  ok: boolean;
  error?: { kind: string; message: string };
  requests: number;
  notModified: number;
}

/** How far a running sync has got. The total is not known in advance, so this is a count, not a percentage. */
export interface SyncProgress {
  repo: string;
  /** Requests made so far for this repository. */
  requests: number;
}

export interface SyncServiceOptions {
  db: SqlDb;
  transport: GitHubTransport;
  clock: Clock;
  /** How many GitHub requests may be on the wire at once. Defaults to the client's own default. */
  maxInFlight?: number;
}

/**
 * Runs syncs. It never throws for a GitHub problem: a failed sync is recorded and the last good data stays.
 * The hub repo syncs first, so every other repo can compare its pinned version against the hub's latest tag.
 */
export class SyncService {
  readonly client: GitHubClient;
  private readonly db: SqlDb;
  private readonly clock: Clock;
  private hub: { latestTag: string | null; adopters: string[] | null } | undefined;
  /** Set by the app to follow a sync. Called with null when a sync ends. */
  onProgress: ((progress: SyncProgress | null) => void) | null = null;
  private running = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(opts: SyncServiceOptions) {
    this.db = opts.db;
    this.clock = opts.clock;
    this.client = new GitHubClient(opts.transport, opts.db, opts.clock, { maxInFlight: opts.maxInFlight });
  }

  get mode() {
    return this.client.mode;
  }

  async syncRepo(repoId: string): Promise<SyncOutcome> {
    const repos = await loadRepositories(this.db);
    const repo = repos.find((r) => r.id === repoId);
    if (!repo) throw new Error(`Unknown repository ${repoId}.`);
    // Restore what the hub told us last time, so a lone adopter sync still compares against something.
    if (!this.hub) {
      const hub = repos.find((r) => r.agentHubRole === 'hub');
      if (hub) this.hub = { latestTag: hub.agentHubVersion, adopters: null };
    }
    const before = { requests: this.client.requests, notModified: this.client.notModifiedCount };
    const report = () => this.onProgress?.({ repo: repo.name, requests: this.client.requests - before.requests });
    this.client.onRequest = report;
    report();
    await markSyncing(this.db, repoId, this.clock);
    try {
      const snapshot = await collectRepo({ client: this.client, clock: this.clock, fullName: repo.fullName, hub: this.hub });
      if (snapshot.hub) this.hub = snapshot.hub;
      await persistSnapshot(this.db, snapshot, this.clock, this.client.rateLimit);
      return { repoId, ok: true, requests: this.client.requests - before.requests, notModified: this.client.notModifiedCount - before.notModified };
    } catch (error) {
      const e = error instanceof GitHubError ? { kind: error.kind, message: error.kind === 'forbidden' ? `${error.message}. The token is valid, but it is missing a permission this needs or cannot reach this repository. Check its repository access and its Contents, Pull requests, Issues and Actions permissions.` : error.message } : { kind: 'unexpected', message: error instanceof Error ? error.message : String(error) };
      await recordSyncFailure(this.db, repoId, e, this.clock, this.client.rateLimit);
      return { repoId, ok: false, error: e, requests: this.client.requests - before.requests, notModified: this.client.notModifiedCount - before.notModified };
    } finally {
      this.client.onRequest = null;
    }
  }

  /** Syncs the given repos (default: all), hub first. One repo failing does not stop the others. */
  async syncAll(ids?: string[]): Promise<SyncOutcome[]> {
    if (this.running) return [];
    this.running = true;
    try {
      const repos = await loadRepositories(this.db);
      const wanted = repos.filter((r) => !ids || ids.includes(r.id));
      const ordered = [...wanted].sort((a, b) => Number(b.name.toLowerCase() === 'agent-hub') - Number(a.name.toLowerCase() === 'agent-hub'));
      const out: SyncOutcome[] = [];
      for (const r of ordered) out.push(await this.syncRepo(r.id));
      await pruneRawCache(this.db, this.clock.now());
      return out;
    } finally {
      this.running = false;
      this.onProgress?.(null);
    }
  }

  /** Polls on an interval. Returns a stop function. */
  start(intervalMs: number, onTick?: (outcomes: SyncOutcome[]) => void): () => void {
    this.stop();
    this.timer = setInterval(() => void this.syncAll().then((o) => onTick?.(o)), intervalMs);
    return () => this.stop();
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
