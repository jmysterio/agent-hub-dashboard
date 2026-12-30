import { latestVersion } from './agenthub/parse';
import { RUNS_LOADED, type AgentDefinition, type PullRequest, type ReleaseInfo, type RepoId, type WorkflowRun } from './model';

// ------------------------------------------------------------------ pipeline health

export type PipelineState = 'failing' | 'running' | 'passing' | 'unknown';

export interface PipelineRow {
  repoId: RepoId;
  name: string;
  branch: string | null;
  state: PipelineState;
  /** What GitHub reported, in its words. */
  detail: string;
  htmlUrl: string;
  updatedAt: string;
  /** Minutes from start to last update, to a tenth. A re-run counts from the first start. Null while it runs, or when GitHub gave no dates. */
  minutes: number | null;
  /** True when an open pull request already carries this branch, so the Attention panel does not list it twice. */
  onOpenPull: boolean;
}

const FAIL = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure']);
const minutesOf = (r: WorkflowRun): number | null => {
  const ms = new Date(r.updatedAt).getTime() - new Date(r.createdAt).getTime();
  return r.status !== 'completed' || Number.isNaN(ms) ? null : Math.max(0, Math.round(ms / 6000) / 10);
};
const ORDER: Record<PipelineState, number> = { failing: 0, running: 1, unknown: 2, passing: 3 };

/** The newest run of each workflow on each branch. Older runs are history, not health. */
export function pipelineHealth(runs: WorkflowRun[], pulls: PullRequest[]): PipelineRow[] {
  const latest = new Map<string, WorkflowRun>();
  for (const r of [...runs].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id - b.id)) latest.set(`${r.repoId}|${r.name}|${r.headBranch}`, r);
  const open = pulls.filter((p) => p.state === 'open');
  const rows = [...latest.values()].map((r): PipelineRow => {
    const state: PipelineState = r.status !== 'completed' ? 'running' : r.conclusion === 'success' ? 'passing' : r.conclusion && FAIL.has(r.conclusion) ? 'failing' : 'unknown';
    return {
      repoId: r.repoId, name: r.name, branch: r.headBranch, state,
      detail: r.status !== 'completed' ? r.status.replace('_', ' ') : (r.conclusion ?? 'no conclusion'),
      htmlUrl: r.htmlUrl, updatedAt: r.updatedAt, minutes: minutesOf(r), onOpenPull: open.some((p) => p.repoId === r.repoId && p.headRef === r.headBranch),
    };
  });
  return rows.sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.updatedAt.localeCompare(a.updatedAt) || a.repoId.localeCompare(b.repoId));
}

// ------------------------------------------------------------------ release monitor

export interface ReleaseSummary {
  repoId: RepoId;
  latestTag: string | null;
  /** Release branches the repository has right now, newest first. */
  releaseBranches: string[];
  /** Open pull requests from a release branch into the trunk: releases waiting to ship. */
  openReleasePulls: { number: number; title: string; draft: boolean; htmlUrl: string; headRef: string; baseRef: string; ciState: PullRequest['ciState'] }[];
}

export function releaseMonitor(repoIds: RepoId[], releases: ReleaseInfo[], pulls: PullRequest[]): ReleaseSummary[] {
  return repoIds.map((repoId) => {
    const mine = releases.filter((r) => r.repoId === repoId);
    return {
      repoId,
      latestTag: latestVersion(mine.filter((r) => r.kind === 'tag').map((r) => r.name)),
      releaseBranches: mine.filter((r) => r.kind === 'release-branch').map((r) => r.name).sort().reverse(),
      openReleasePulls: pulls
        .filter((p) => p.repoId === repoId && p.state === 'open' && p.kind === 'release')
        .map((p) => ({ number: p.number, title: p.title, draft: p.draft, htmlUrl: p.htmlUrl, headRef: p.headRef, baseRef: p.baseRef, ciState: p.ciState })),
    };
  });
}

// ------------------------------------------------------------------ retries

export interface RetryTrace {
  /** The first day, as YYYY-MM-DD in UTC: from here on, the runs of every repository are loaded. */
  since: string;
  /** Retries on each day, from the first day to today. */
  days: number[];
  total: number;
}

const DAY_MS = 86_400_000;
const RED = new Set(['failure', 'timed_out', 'startup_failure']);
/** Runs that say nothing about the push: skipped by a rule, or cancelled because a newer push came. */
const SILENT = new Set(['skipped', 'cancelled', 'neutral']);

/**
 * How often a build needed another go. A retry is a new push to a build branch (feature/...) after a red check on the push before it.
 * It only knows the runs that are loaded, so it says since when. Null when there are none, because that isn't the same as no retries.
 */
export function retryTrace(runs: WorkflowRun[], now: Date): RetryTrace | null {
  const dated = runs.filter((r) => !Number.isNaN(Date.parse(r.createdAt))).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
  if (!dated.length) return null;
  const dayOf = (iso: string) => Math.floor(Date.parse(iso) / DAY_MS);
  // A repository with a full load may have older runs that weren't loaded. The trace starts after the last such gap.
  const loaded = new Map<RepoId, WorkflowRun[]>();
  for (const r of dated) loaded.set(r.repoId, [...(loaded.get(r.repoId) ?? []), r]);
  const first = Math.max(dayOf(dated[0]!.createdAt), ...[...loaded.values()].filter((l) => l.length >= RUNS_LOADED).map((l) => dayOf(l[0]!.createdAt)));
  const days = Array<number>(Math.max(dayOf(now.toISOString()), dayOf(dated.at(-1)!.createdAt)) - first + 1).fill(0);

  /** Branch, then push in the order they came, then each check's newest result on that push. */
  const branches = new Map<string, Map<string, { at: string; checks: Map<string, string | null> }>>();
  for (const r of dated) {
    if (!r.headBranch?.startsWith('feature/') || !r.headSha) continue;
    const key = `${r.repoId}|${r.headBranch}`;
    const pushes = branches.get(key) ?? branches.set(key, new Map()).get(key)!;
    const push = pushes.get(r.headSha) ?? pushes.set(r.headSha, { at: r.createdAt, checks: new Map() }).get(r.headSha)!;
    if (!SILENT.has(r.conclusion ?? '')) push.checks.set(r.name, r.conclusion);
  }
  for (const pushes of branches.values()) {
    let red = false;
    for (const push of pushes.values()) {
      const day = dayOf(push.at) - first;
      if (red && day >= 0) days[day]!++;
      red = [...push.checks.values()].some((c) => c !== null && RED.has(c));
    }
  }
  return { since: new Date(first * DAY_MS).toISOString().slice(0, 10), days, total: days.reduce((a, b) => a + b, 0) };
}

// ------------------------------------------------------------------ agent status

export interface AgentStatus {
  name: string;
  role: string | null;
  model: string | null;
  /** Always Unknown until agents write events. See docs/agent-events.md. */
  status: 'Unknown';
  reason: string;
  /** Only for Jesse, whose build branches show his retries. Null when no runs are loaded. */
  retries?: RetryTrace | null;
}

/**
 * Agent Hub's agents come from the hub's own agents/*.md files. Execution cannot be confirmed from GitHub activity,
 * so the status is Unknown, and the panel says what would change that.
 */
export function agentStatuses(agents: (AgentDefinition & { repoId: RepoId })[], retries: RetryTrace | null = null): AgentStatus[] {
  const seen = new Set<string>();
  const out: AgentStatus[] = [];
  for (const a of agents) {
    const name = a.name ?? a.fileName.replace(/\.md$/, '');
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, role: a.role, model: a.model, status: 'Unknown', reason: 'No agent events yet. GitHub activity alone cannot confirm an agent is running.', ...(name.toLowerCase() === 'jesse' && { retries }) });
  }
  return out;
}
