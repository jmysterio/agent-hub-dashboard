import type { Clock } from '../clock';
import { GitHubError, type GitHubResponse, type GitHubTransport } from './transport';

// ---- The fixture world: a small, made-up GitHub, shaped like the real REST API.

export interface FixturePull {
  number: number;
  title: string;
  state: 'open' | 'closed';
  draft?: boolean;
  merged?: boolean;
  author: string;
  head: string;
  base: string;
  labels?: string[];
  created: string;
  updated: string;
  closed?: string;
  /** Paths the pull request changes. */
  files: string[];
  comments?: { body: string; created: string; user?: string }[];
  reviews?: { state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED'; user: string; at: string }[];
  /** Check runs on the head commit. */
  checks?: { name: string; status?: 'completed' | 'in_progress' | 'queued'; conclusion?: 'success' | 'failure' | 'neutral' | 'cancelled' | 'timed_out' | 'skipped' | null }[];
}

export interface FixtureIssue {
  number: number;
  title: string;
  author: string;
  labels?: string[];
  created: string;
  updated: string;
}

export interface FixtureRun {
  id: number;
  name: string;
  branch: string;
  /** Names an earlier push on the branch. Without it the run is on the branch's latest commit. */
  push?: string;
  event?: string;
  status?: 'completed' | 'in_progress' | 'queued';
  conclusion?: 'success' | 'failure' | 'cancelled' | null;
  created: string;
  updated: string;
}

export interface FixtureRepo {
  fullName: string;
  private?: boolean;
  defaultBranch: string;
  /** ref -> path -> text. A ref's files overlay the default branch's files. */
  files: Record<string, Record<string, string>>;
  /** Branches other than the default one. `changed` is what compare reports against the base. */
  branches: { name: string; changed?: string[]; ahead?: number }[];
  pulls: FixturePull[];
  issues: FixtureIssue[];
  runs: FixtureRun[];
  tags: string[];
  /** Paths whose contents request fails with a server error. */
  broken?: string[];
}

export interface FixtureWorld {
  repos: FixtureRepo[];
}

// ---- Failure injection, so tests and fixture controls can simulate a bad day.

export type Failure = { kind: 'server' | 'auth' | 'rate-limit' | 'network'; message?: string };

const hash = (text: string): string => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16).padStart(8, '0');
};
export const fakeSha = (seed: string): string => (hash(seed) + hash(seed + 'a') + hash(seed + 'b') + hash(seed + 'c') + hash(seed + 'd')).slice(0, 40);

const b64 = (text: string) => btoa(unescape(encodeURIComponent(text)));

export class FixtureTransport implements GitHubTransport {
  readonly mode = 'fixture' as const;
  offline = false;
  readonly failures = new Map<string, Failure>();
  readonly log: string[] = [];
  private remaining = 4990;

  constructor(
    public world: FixtureWorld,
    private readonly clock: Clock,
  ) {}

  failRepo(fullName: string, failure: Failure): void {
    this.failures.set(fullName.toLowerCase(), failure);
  }
  clearFailures(): void {
    this.failures.clear();
    this.offline = false;
    this.remaining = 4990;
  }
  setRateLimitRemaining(n: number): void {
    this.remaining = n;
  }

  async get(path: string, options?: { etag?: string }): Promise<GitHubResponse> {
    this.log.push(path);
    if (this.offline) throw new GitHubError('network', 'No network connection (fixture: offline).');
    const [pathname, query = ''] = path.split('?');
    const params = new URLSearchParams(query);
    const match = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(pathname!);
    if (!match) return this.json(404, { message: 'Not Found' });
    const full = `${match[1]}/${match[2]}`.toLowerCase();
    const rest = match[3] ?? '';

    const failure = this.failures.get(full);
    if (failure) {
      if (failure.kind === 'network') throw new GitHubError('network', failure.message ?? 'Connection reset (fixture).');
      if (failure.kind === 'auth') return this.json(401, { message: failure.message ?? 'Bad credentials' });
      if (failure.kind === 'rate-limit') {
        this.remaining = 0;
        return this.json(403, { message: failure.message ?? 'API rate limit exceeded' });
      }
      return this.json(502, { message: failure.message ?? 'Server Error' });
    }

    const repo = this.world.repos.find((r) => r.fullName.toLowerCase() === full);
    if (!repo) return this.json(404, { message: 'Not Found' });
    const body = this.route(repo, rest, params);
    if (body === 'missing') return this.json(404, { message: 'Not Found' });
    if (body === 'broken') return this.json(500, { message: 'Server Error' });

    const etag = `W/"${hash(JSON.stringify(body))}"`;
    if (options?.etag === etag) return { status: 304, headers: this.headers(etag, false), body: null };
    return { status: 200, headers: this.headers(etag, true), body };
  }

  private headers(etag: string, countsAgainstLimit: boolean): Record<string, string> {
    if (countsAgainstLimit) this.remaining = Math.max(0, this.remaining - 1);
    return {
      etag,
      'x-ratelimit-limit': '5000',
      'x-ratelimit-remaining': String(this.remaining),
      'x-ratelimit-reset': String(Math.floor(this.clock.now().getTime() / 1000) + 3600),
    };
  }

  private json(status: number, body: unknown): GitHubResponse {
    return { status, headers: { 'x-ratelimit-remaining': String(this.remaining), 'x-ratelimit-reset': String(Math.floor(this.clock.now().getTime() / 1000) + 3600) }, body };
  }

  private page<T>(items: T[], params: URLSearchParams): T[] {
    const per = Number(params.get('per_page') ?? 30);
    const page = Number(params.get('page') ?? 1);
    return items.slice((page - 1) * per, page * per);
  }

  private pullObject(repo: FixtureRepo, p: FixturePull) {
    return {
      number: p.number,
      title: p.title,
      state: p.state,
      draft: !!p.draft,
      merged_at: p.merged ? (p.closed ?? p.updated) : null,
      closed_at: p.closed ?? null,
      created_at: p.created,
      updated_at: p.updated,
      user: { login: p.author },
      head: { ref: p.head, sha: fakeSha(`${repo.fullName}/${p.head}`) },
      base: { ref: p.base },
      labels: (p.labels ?? []).map((name) => ({ name })),
      html_url: `https://github.com/${repo.fullName}/pull/${p.number}`,
    };
  }

  private effectiveFiles(repo: FixtureRepo, ref: string): Record<string, string> | null {
    if (ref !== repo.defaultBranch && !repo.branches.some((b) => b.name === ref) && !repo.files[ref]) return null;
    return { ...repo.files[repo.defaultBranch], ...(ref === repo.defaultBranch ? {} : repo.files[ref]) };
  }

  private route(repo: FixtureRepo, rest: string, params: URLSearchParams): unknown {
    let m: RegExpExecArray | null;
    if (rest === '') {
      return { full_name: repo.fullName, name: repo.fullName.split('/')[1], default_branch: repo.defaultBranch, private: !!repo.private, html_url: `https://github.com/${repo.fullName}`, pushed_at: '2026-12-23T08:00:00Z' };
    }
    if (rest === '/branches') {
      const names = [repo.defaultBranch, ...repo.branches.map((b) => b.name)];
      return this.page(names.map((name) => ({ name, commit: { sha: fakeSha(`${repo.fullName}/${name}`) } })), params);
    }
    if (rest === '/pulls') {
      const state = params.get('state') ?? 'open';
      const list = repo.pulls.filter((p) => state === 'all' || p.state === state).sort((a, b) => b.updated.localeCompare(a.updated));
      return this.page(list.map((p) => this.pullObject(repo, p)), params);
    }
    if ((m = /^\/pulls\/(\d+)\/files$/.exec(rest))) {
      const p = repo.pulls.find((x) => x.number === Number(m![1]));
      return p ? this.page(p.files.map((filename) => ({ filename })), params) : 'missing';
    }
    if ((m = /^\/pulls\/(\d+)\/reviews$/.exec(rest))) {
      const p = repo.pulls.find((x) => x.number === Number(m![1]));
      return p ? (p.reviews ?? []).map((r) => ({ state: r.state, user: { login: r.user }, submitted_at: r.at })) : 'missing';
    }
    if ((m = /^\/issues\/(\d+)\/comments$/.exec(rest))) {
      const p = repo.pulls.find((x) => x.number === Number(m![1]));
      return p ? (p.comments ?? []).map((c) => ({ body: c.body, created_at: c.created, user: { login: c.user ?? 'demo-owner' } })) : [];
    }
    if ((m = /^\/commits\/([0-9a-f]+)\/check-runs$/.exec(rest))) {
      const p = repo.pulls.find((x) => fakeSha(`${repo.fullName}/${x.head}`) === m![1]);
      const runs = (p?.checks ?? []).map((c) => ({ name: c.name, status: c.status ?? 'completed', conclusion: c.conclusion ?? null }));
      return { total_count: runs.length, check_runs: runs };
    }
    if (rest === '/commits') {
      // History reachable from `sha`: its own tip, plus the tip of every branch with nothing ahead of it (already merged).
      const ref = params.get('sha') ?? repo.defaultBranch;
      if (ref !== repo.defaultBranch && !repo.branches.some((b) => b.name === ref)) return 'missing';
      const mergedNames = repo.branches.filter((b) => (b.ahead ?? (b.changed?.length ? 1 : 0)) === 0).map((b) => b.name).filter((n) => n !== ref);
      return this.page([ref, ...mergedNames].map((name) => ({ sha: fakeSha(`${repo.fullName}/${name}`) })), params);
    }
    if ((m = /^\/compare\/(.+)\.\.\.(.+)$/.exec(rest))) {
      const head = decodeURIComponent(m[2]!);
      const branch = repo.branches.find((b) => b.name === head);
      if (!branch) return 'missing';
      return { ahead_by: branch.ahead ?? (branch.changed?.length ? 1 : 0), files: (branch.changed ?? []).map((filename) => ({ filename })) };
    }
    if ((m = /^\/contents\/(.*)$/.exec(rest))) {
      const path = decodeURIComponent(m[1]!).replace(/\/$/, '');
      const ref = params.get('ref') ?? repo.defaultBranch;
      const files = this.effectiveFiles(repo, ref);
      if (!files) return 'missing';
      if (repo.broken?.includes(path)) return 'broken';
      if (path in files) {
        return { type: 'file', name: path.split('/').pop(), path, sha: fakeSha(files[path]!), encoding: 'base64', content: b64(files[path]!), html_url: `https://github.com/${repo.fullName}/blob/${ref}/${path}` };
      }
      const children = Object.keys(files).filter((p) => p.startsWith(path + '/') && !p.slice(path.length + 1).includes('/'));
      if (children.length) return children.map((p) => ({ type: 'file', name: p.split('/').pop(), path: p, sha: fakeSha(files[p]!) }));
      return 'missing';
    }
    if (rest === '/issues') {
      const open = repo.issues.map((i) => ({ number: i.number, title: i.title, state: 'open', user: { login: i.author }, labels: (i.labels ?? []).map((name) => ({ name })), html_url: `https://github.com/${repo.fullName}/issues/${i.number}`, created_at: i.created, updated_at: i.updated }));
      // The real endpoint lists pull requests too; the app has to filter them out.
      const prs = repo.pulls.filter((p) => p.state === 'open').map((p) => ({ ...this.pullObject(repo, p), pull_request: {} }));
      return this.page([...open, ...prs], params);
    }
    if (rest === '/actions/runs') {
      const runs = [...repo.runs].sort((a, b) => b.updated.localeCompare(a.updated));
      return { total_count: runs.length, workflow_runs: this.page(runs, params).map((r) => ({ id: r.id, name: r.name, head_branch: r.branch, head_sha: fakeSha(`${repo.fullName}/${r.branch}${r.push ? `@${r.push}` : ''}`), event: r.event ?? 'push', status: r.status ?? 'completed', conclusion: r.conclusion === undefined ? 'success' : r.conclusion, html_url: `https://github.com/${repo.fullName}/actions/runs/${r.id}`, created_at: r.created, updated_at: r.updated })) };
    }
    if (rest === '/tags') return this.page(repo.tags.map((name) => ({ name, commit: { sha: fakeSha(`${repo.fullName}/tag/${name}`) } })), params);
    return 'missing';
  }
}
