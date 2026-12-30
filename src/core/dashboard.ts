import type { Clock } from './clock';
import { prioritiesBox, prioritiesEditUrl, type PrioritiesBox } from './agenthub/priorities';
import type { SqlDb } from './db/sqldb';
import { hubVersions, type HubVersion } from './agenthub/versions';
import { deriveAttention, type AttentionItem } from './attention';
import { agentStatuses, pipelineHealth, releaseMonitor, retryTrace, type AgentStatus, type PipelineRow, type ReleaseSummary } from './ops';
import { STATUSES, type Status } from './lifecycle/types';
import type { Issue, PullRequest, Repository, Story } from './model';
import { loadAgents, loadIssues, loadPriorities, loadPulls, loadReleaseInfo, loadRepositories, loadRuns, loadStories, loadSyncStates, type SyncState } from './sync/store';

export const DEFAULT_POLL_MS = 5 * 60_000;
/** Data older than this many poll intervals counts as stale. */
export const STALE_FACTOR = 3;

export type Freshness = 'fresh' | 'stale' | 'never' | 'failing';
export type Health = 'healthy' | 'needs-you' | 'stale' | 'sync-failing' | 'never-synced';

export interface Staleness {
  freshness: Freshness;
  /** Whole minutes since the last good sync, or null if there has never been one. */
  ageMinutes: number | null;
}

export function staleness(state: SyncState | undefined, now: Date, pollMs: number): Staleness {
  const last = state?.lastSuccessAt ?? null;
  if (!last) return { freshness: state?.status === 'failed' ? 'failing' : 'never', ageMinutes: null };
  const age = now.getTime() - new Date(last).getTime();
  const ageMinutes = Math.max(0, Math.floor(age / 60_000));
  if (state?.status === 'failed') return { freshness: 'failing', ageMinutes };
  return { freshness: age > pollMs * STALE_FACTOR ? 'stale' : 'fresh', ageMinutes };
}

export interface RepoCard extends Repository {
  openPulls: number;
  activeStories: number;
  attentionCount: number;
  health: Health;
  sync: SyncState | undefined;
  staleness: Staleness;
}

export type SelectionMode = 'all' | 'one' | 'two';

export interface Dashboard {
  mode: SelectionMode;
  repos: RepoCard[];
  /** Repos the panels show. */
  visibleIds: string[];
  stories: Story[];
  pulls: PullRequest[];
  issues: Issue[];
  attention: AttentionItem[];
  pipeline: PipelineRow[];
  releases: ReleaseSummary[];
  /** Each repo on screen and its Agent Hub version, the ones that are behind first. */
  versions: HubVersion[];
  agents: AgentStatus[];
  statusCounts: Record<Status | 'Unclassified', number>;
  /** The list in the hub's priorities.md, whichever repos are on screen. */
  priorities: PrioritiesBox;
  /** GitHub's page for editing that file. Null when no hub is watched. */
  prioritiesEdit: string | null;
  /** The oldest last-good-sync among visible repos, so the header never overstates freshness. */
  oldestSuccessAt: string | null;
  anyFailing: boolean;
  anyStale: boolean;
  rateLimit: { remaining: number | null; resetAt: string | null } | null;
  generatedAt: string;
}

/** Picks the repos to show. Empty or unknown selection means all registered repositories. At most two are honoured. */
export function resolveSelection(all: string[], selected: string[]): { mode: SelectionMode; ids: string[] } {
  const ids = selected.filter((id) => all.includes(id)).slice(0, 2);
  if (ids.length === 0) return { mode: 'all', ids: all };
  return { mode: ids.length === 1 ? 'one' : 'two', ids };
}

export async function loadDashboard(db: SqlDb, selected: string[], clock: Clock, pollMs = DEFAULT_POLL_MS): Promise<Dashboard> {
  const now = clock.now();
  const repos = await loadRepositories(db);
  const hub = repos.find((r) => r.agentHubRole === 'hub' || r.name.toLowerCase() === 'agent-hub');
  const allIds = repos.map((r) => r.id);
  const { mode, ids } = resolveSelection(allIds, selected);
  // Attention is derived over every registered repo so each card's count is honest; the panel then shows the visible ones.
  const [stories, pulls, issues, runs, states, releaseInfo, agentDefs, priorities] = await Promise.all([
    loadStories(db, allIds), loadPulls(db, allIds), loadIssues(db, allIds), loadRuns(db, allIds), loadSyncStates(db), loadReleaseInfo(db, allIds), loadAgents(db), hub ? loadPriorities(db, hub.id) : null,
  ]);
  const allAttention = deriveAttention({ stories, pulls, issues, runs });
  const stateById = new Map(states.map((s) => [s.repoId, s]));
  const cards: RepoCard[] = repos.map((r) => {
    const sync = stateById.get(r.id);
    const st = staleness(sync, now, pollMs);
    const attentionCount = allAttention.filter((a) => a.repoId === r.id).length;
    const health: Health = st.freshness === 'never' ? 'never-synced' : st.freshness === 'failing' ? 'sync-failing' : st.freshness === 'stale' ? 'stale' : attentionCount > 0 ? 'needs-you' : 'healthy';
    return {
      ...r, sync, staleness: st, attentionCount, health,
      openPulls: pulls.filter((p) => p.repoId === r.id && p.state === 'open').length,
      activeStories: stories.filter((s) => s.repoId === r.id && (s.status === 'In progress' || s.status === 'Review ready')).length,
    };
  });
  const visible = new Set(ids);
  const vStories = stories.filter((s) => visible.has(s.repoId));
  const statusCounts = Object.fromEntries([...STATUSES, 'Unclassified'].map((k) => [k, 0])) as Dashboard['statusCounts'];
  for (const s of vStories) statusCounts[s.status ?? 'Unclassified']++;
  const vCards = cards.filter((c) => visible.has(c.id));
  const successes = vCards.map((c) => c.lastSuccessAt).filter((x): x is string => !!x).sort();
  const lastRate = vCards.map((c) => c.sync).filter((s) => s && s.rateLimitRemaining !== null).sort((a, b) => (a!.lastAttemptAt ?? '').localeCompare(b!.lastAttemptAt ?? '')).pop();
  return {
    mode, repos: cards, visibleIds: ids, stories: vStories, pulls: pulls.filter((p) => visible.has(p.repoId)), issues: issues.filter((i) => visible.has(i.repoId)),
    attention: allAttention.filter((a) => visible.has(a.repoId)), statusCounts, priorities: prioritiesBox(!!hub, priorities), prioritiesEdit: hub ? prioritiesEditUrl(hub.id) : null,
    pipeline: pipelineHealth(runs.filter((r) => visible.has(r.repoId)), pulls.filter((p) => visible.has(p.repoId))),
    releases: releaseMonitor(ids, releaseInfo, pulls),
    versions: hubVersions(repos, ids),
    agents: agentStatuses(agentDefs, retryTrace(runs.filter((r) => visible.has(r.repoId)), now)),
    oldestSuccessAt: vCards.some((c) => !c.lastSuccessAt) ? null : (successes[0] ?? null),
    anyFailing: vCards.some((c) => c.staleness.freshness === 'failing'),
    anyStale: vCards.some((c) => c.staleness.freshness === 'stale' || c.staleness.freshness === 'never'),
    rateLimit: lastRate ? { remaining: lastRate.rateLimitRemaining, resetAt: lastRate.rateLimitResetAt } : null,
    generatedAt: now.toISOString(),
  };
}

// ------------------------------------------------------------------ Kanban filters

export interface StoryFilters {
  repo: string | 'all';
  /** Matches the story's role in charge by agent first name, e.g. "Jesse". */
  agent: string | 'all';
  priority: 'all' | 'urgent' | 'normal';
  status: Status | 'Unclassified' | 'all';
  search: string;
}
export const NO_FILTERS: StoryFilters = { repo: 'all', agent: 'all', priority: 'all', status: 'all', search: '' };

export function filterStories(stories: Story[], f: StoryFilters): Story[] {
  const q = f.search.trim().toLowerCase();
  return stories.filter((s) => {
    if (f.repo !== 'all' && s.repoId !== f.repo) return false;
    if (f.agent !== 'all' && !(s.roleInCharge ?? '').startsWith(f.agent)) return false;
    if (f.priority !== 'all' && s.priority !== f.priority) return false;
    if (f.status !== 'all' && (s.status ?? 'Unclassified') !== f.status) return false;
    if (q && ![s.title, s.id, s.epic ?? '', s.branch, s.repoId, ...s.labels].some((t) => t.toLowerCase().includes(q))) return false;
    return true;
  });
}

/** Visible repositories that have never had a successful sync. Until a repository has, nothing can honestly be said about it, not even "all clear". */
export function unsyncedCount(dash: Pick<Dashboard, 'repos' | 'visibleIds'>): number {
  return dash.repos.filter((r) => dash.visibleIds.includes(r.id) && !r.lastSuccessAt).length;
}
