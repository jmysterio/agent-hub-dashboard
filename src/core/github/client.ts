import type { Clock } from '../clock';
import type { SqlDb } from '../db/sqldb';
import { GitHubError, type GitHubResponse, type GitHubTransport } from './transport';

/** Bump when parsing changes in a way old cached payloads should be re-read. */
export const PARSER_VERSION = 1;

export interface RateLimit {
  remaining: number | null;
  resetAt: string | null;
}

export interface FetchResult<T> {
  body: T;
  /** True when GitHub said 304 and the cached copy was reused. */
  notModified: boolean;
  /** True when the body came from the local cache because the network failed. */
  fromCacheAfterFailure: boolean;
}

/** Below this many calls left, the client stops asking and waits for the reset. */
const RATE_LIMIT_FLOOR = 5;

/**
 * Conditional, cached GETs. Every successful response is stored in raw_cache with its ETag;
 * the next request sends If-None-Match, so unchanged data costs nothing against the rate limit.
 */
export class GitHubClient {
  rateLimit: RateLimit = { remaining: null, resetAt: null };
  requests = 0;
  /** Called after each request is counted, so a long sync can show how far it has got. */
  onRequest: (() => void) | null = null;
  notModifiedCount = 0;

  constructor(
    private readonly transport: GitHubTransport,
    private readonly db: SqlDb,
    private readonly clock: Clock,
  ) {}

  get mode() {
    return this.transport.mode;
  }

  /** Throws GitHubError('rate-limit') without calling GitHub when the budget is spent. */
  private guardRateLimit(): void {
    const { remaining, resetAt } = this.rateLimit;
    if (remaining !== null && remaining < RATE_LIMIT_FLOOR && resetAt && new Date(resetAt) > this.clock.now()) {
      throw new GitHubError('rate-limit', `GitHub rate limit nearly spent (${remaining} left). Waiting until ${resetAt}.`, 403, resetAt);
    }
  }

  private noteHeaders(h: Record<string, string>): void {
    if (h['x-ratelimit-remaining'] !== undefined) this.rateLimit.remaining = Number(h['x-ratelimit-remaining']);
    if (h['x-ratelimit-reset'] !== undefined) this.rateLimit.resetAt = new Date(Number(h['x-ratelimit-reset']) * 1000).toISOString();
  }

  private async cached(repoId: string, source: string, resource: string) {
    const rows = await this.db.select<{ etag: string | null; payload: string; parser_version: number }>(
      'SELECT etag, payload, parser_version FROM raw_cache WHERE repo_id = ? AND source = ? AND resource = ?',
      [repoId, source, resource],
    );
    return rows[0];
  }

  private async store(repoId: string, source: string, resource: string, etag: string | null, payload: string): Promise<void> {
    await this.db.batch([
      {
        sql: `INSERT INTO raw_cache (repo_id, source, resource, etag, retrieved_at, parser_version, bytes, payload)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(repo_id, source, resource) DO UPDATE SET
                etag = excluded.etag, retrieved_at = excluded.retrieved_at, parser_version = excluded.parser_version,
                bytes = excluded.bytes, payload = excluded.payload`,
        params: [repoId, source, resource, etag, this.clock.now().toISOString(), PARSER_VERSION, payload.length, payload],
      },
    ]);
  }

  /** Marks a cached copy as freshly confirmed after a 304. */
  private async touch(repoId: string, source: string, resource: string): Promise<void> {
    await this.db.batch([
      { sql: 'UPDATE raw_cache SET retrieved_at = ? WHERE repo_id = ? AND source = ? AND resource = ?', params: [this.clock.now().toISOString(), repoId, source, resource] },
    ]);
  }

  /**
   * GET one resource. `source` names the kind of thing (pulls, contents, ...) and `resource` is the path.
   * If the network fails but a cached copy exists, the caller can ask for it with allowStale.
   * `keep` trims the body before it is cached and returned, for responses far larger than what is read from them.
   */
  async getJson<T>(repoId: string, source: string, path: string, options: { allowStale?: boolean; keep?: (body: T) => T } = {}): Promise<FetchResult<T>> {
    const prior = await this.cached(repoId, source, path);
    const usable = prior && prior.parser_version === PARSER_VERSION ? prior : undefined;
    this.guardRateLimit();
    let res: GitHubResponse;
    try {
      this.requests++;
      this.onRequest?.();
      res = await this.transport.get(path, usable?.etag ? { etag: usable.etag } : undefined);
    } catch (error) {
      if (options.allowStale && usable) return { body: JSON.parse(usable.payload) as T, notModified: false, fromCacheAfterFailure: true };
      throw error instanceof GitHubError ? error : new GitHubError('network', error instanceof Error ? error.message : String(error));
    }
    this.noteHeaders(res.headers);

    if (res.status === 304 && usable) {
      this.notModifiedCount++;
      await this.touch(repoId, source, path);
      return { body: JSON.parse(usable.payload) as T, notModified: true, fromCacheAfterFailure: false };
    }
    if (res.status >= 200 && res.status < 300) {
      // `keep` trims a bulky response to the part the caller reads before it is stored. The ETag still matches the full response.
      const body = options.keep ? options.keep(res.body as T) : (res.body as T);
      await this.store(repoId, source, path, res.headers['etag'] ?? null, JSON.stringify(body));
      return { body, notModified: false, fromCacheAfterFailure: false };
    }
    throw this.errorFor(res);
  }

  /** Like getJson, but a 404 is an answer, not an error. */
  async getJsonOrNull<T>(repoId: string, source: string, path: string): Promise<FetchResult<T> | null> {
    try {
      return await this.getJson<T>(repoId, source, path);
    } catch (error) {
      if (error instanceof GitHubError && error.kind === 'not-found') return null;
      throw error;
    }
  }

  /** Follows page=1.. until a short page, up to maxPages. Returns every item. */
  async getAll<T>(repoId: string, source: string, path: string, maxPages = 5): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const sep = path.includes('?') ? '&' : '?';
      const { body } = await this.getJson<T[]>(repoId, source, `${path}${sep}per_page=100&page=${page}`);
      items.push(...body);
      if (body.length < 100) break;
    }
    return items;
  }

  private errorFor(res: GitHubResponse): GitHubError {
    const message = typeof (res.body as { message?: unknown })?.message === 'string' ? (res.body as { message: string }).message : `HTTP ${res.status}`;
    if (res.status === 401) return new GitHubError('auth', `GitHub did not accept the credential: ${message}`, 401);
    if (res.status === 404) return new GitHubError('not-found', message, 404);
    if (res.status === 429 || (res.status === 403 && (res.headers['x-ratelimit-remaining'] === '0' || /rate limit/i.test(message)))) {
      return new GitHubError('rate-limit', `GitHub rate limit reached: ${message}`, res.status, this.rateLimit.resetAt ?? undefined);
    }
    if (res.status === 403) return new GitHubError('forbidden', `GitHub refused access: ${message}`, 403);
    if (res.status >= 500) return new GitHubError('server', `GitHub had a problem (${res.status}): ${message}`, res.status);
    return new GitHubError('unexpected', `Unexpected response ${res.status}: ${message}`, res.status);
  }
}

/**
 * Retention for raw_cache. One row per resource already bounds growth, so this removes
 * what is no longer asked for: rows older than maxAgeDays, then the oldest rows until the total is under maxBytes.
 */
export async function pruneRawCache(db: SqlDb, now: Date, options: { maxAgeDays?: number; maxBytes?: number } = {}): Promise<{ removed: number }> {
  const maxAgeDays = options.maxAgeDays ?? 30;
  const maxBytes = options.maxBytes ?? 25 * 1024 * 1024;
  const cutoff = new Date(now.getTime() - maxAgeDays * 86_400_000).toISOString();
  const before = (await db.select<{ n: number }>('SELECT COUNT(*) AS n FROM raw_cache'))[0]!.n;
  await db.batch([{ sql: 'DELETE FROM raw_cache WHERE retrieved_at < ?', params: [cutoff] }]);
  let total = Number((await db.select<{ t: number | null }>('SELECT SUM(bytes) AS t FROM raw_cache'))[0]!.t ?? 0);
  if (total > maxBytes) {
    const oldest = await db.select<{ repo_id: string; source: string; resource: string; bytes: number }>(
      'SELECT repo_id, source, resource, bytes FROM raw_cache ORDER BY retrieved_at ASC',
    );
    const drop: { repo_id: string; source: string; resource: string }[] = [];
    for (const row of oldest) {
      if (total <= maxBytes) break;
      drop.push(row);
      total -= row.bytes;
    }
    await db.batch(drop.map((d) => ({ sql: 'DELETE FROM raw_cache WHERE repo_id = ? AND source = ? AND resource = ?', params: [d.repo_id, d.source, d.resource] })));
  }
  const after = (await db.select<{ n: number }>('SELECT COUNT(*) AS n FROM raw_cache'))[0]!.n;
  return { removed: before - after };
}
