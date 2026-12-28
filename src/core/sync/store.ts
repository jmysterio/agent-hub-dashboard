import type { Clock } from '../clock';
import type { Row, SqlDb, SqlValue, Statement } from '../db/sqldb';
import type { Flag, Status, Certainty, FeatureLocation } from '../lifecycle/types';
import type { AppEvent, BranchInfo, Issue, PullRequest, RepoSnapshot, Repository, Story, WorkflowRun, ReleaseInfo } from '../model';
import type { AgentDefinition } from '../agenthub/parse';

const j = (v: unknown): string => JSON.stringify(v);
const b = (v: boolean): number => (v ? 1 : 0);

/** The hub's priorities.md is kept in app_meta under this key and the repository's id. */
export const PRIORITIES_KEY = 'priorities:';

// ------------------------------------------------------------------ repositories

export const repoIdOf = (fullName: string): string => fullName.trim().toLowerCase();

export function parseRepoName(input: string): { owner: string; name: string } | null {
  const m = /^(?:https?:\/\/github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(input.trim());
  return m ? { owner: m[1]!, name: m[2]! } : null;
}

/** Adds a repository to the local registry. Touches nothing on GitHub. */
export async function registerRepository(db: SqlDb, fullNameInput: string, clock: Clock): Promise<Repository> {
  const parsed = parseRepoName(fullNameInput);
  if (!parsed) throw new Error(`"${fullNameInput}" is not a repository. Use owner/name, for example octo/example.`);
  const fullName = `${parsed.owner}/${parsed.name}`;
  const id = repoIdOf(fullName);
  const existing = await db.select('SELECT id FROM repositories WHERE id = ?', [id]);
  if (existing.length) throw new Error(`${fullName} is already registered.`);
  const now = clock.now().toISOString();
  await db.batch([
    { sql: `INSERT INTO repositories (id, owner, name, full_name, html_url, registered_at) VALUES (?, ?, ?, ?, ?, ?)`, params: [id, parsed.owner, parsed.name, fullName, `https://github.com/${fullName}`, now] },
    { sql: `INSERT INTO sync_state (repo_id, status) VALUES (?, 'idle')`, params: [id] },
    { sql: `INSERT INTO events (repo_id, occurred_at, kind, subject_type, subject_id, summary) VALUES (?, ?, 'repo-added', 'repository', ?, ?)`, params: [id, now, id, `Registered ${fullName}`] },
  ]);
  return (await loadRepositories(db)).find((r) => r.id === id)!;
}

/** Removes a repository from the local registry only. GitHub is never touched. */
export async function removeRepository(db: SqlDb, id: string): Promise<void> {
  await db.batch([{ sql: 'DELETE FROM repositories WHERE id = ?', params: [id] }, { sql: 'DELETE FROM app_meta WHERE key = ?', params: [PRIORITIES_KEY + id] }]);
}

// ------------------------------------------------------------------ row mapping

const parse = <T>(v: SqlValue | undefined, fallback: T): T => {
  try {
    return typeof v === 'string' ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};

export async function loadRepositories(db: SqlDb): Promise<Repository[]> {
  const rows = await db.select('SELECT * FROM repositories ORDER BY agent_hub_role = \'hub\' DESC, full_name COLLATE NOCASE');
  return rows.map((r) => ({
    id: r['id'] as string, owner: r['owner'] as string, name: r['name'] as string, fullName: r['full_name'] as string,
    defaultBranch: r['default_branch'] as string | null, trunk: r['trunk'] as string | null, htmlUrl: r['html_url'] as string,
    private: r['private'] === 1, registeredAt: r['registered_at'] as string, lastSuccessAt: r['last_success_at'] as string | null,
    agentHubRole: r['agent_hub_role'] as Repository['agentHubRole'], agentHubVersion: r['agent_hub_version'] as string | null,
    adoptionState: r['adoption_state'] as Repository['adoptionState'], adoptionDetail: r['adoption_detail'] as string | null,
  }));
}

const storyFrom = (r: Row): Story => ({
  repoId: r['repo_id'] as string, id: r['id'] as string, title: r['title'] as string, epic: r['epic'] as string | null,
  filePath: r['file_path'] as string, htmlUrl: r['html_url'] as string | null, branch: r['branch'] as string, rowStatus: r['row_status'] as string | null,
  featureLocation: r['feature_location'] as FeatureLocation, status: r['status'] as Status | null, certainty: r['certainty'] as Certainty,
  explanation: r['explanation'] as string, evidence: parse(r['evidence_json'], []), missing: parse(r['missing_json'], []), flags: parse<Flag[]>(r['flags_json'], []),
  linkedPr: r['linked_pr'] as number | null, mergedInto: r['merged_into'] as Story['mergedInto'], candidate: r['candidate'] as Status | null,
  labels: parse(r['labels_json'], []), priority: r['priority'] as Story['priority'], roleInCharge: r['role_in_charge'] as Story['roleInCharge'],
  blocked: r['blocked'] === 1, blockedReason: r['blocked_reason'] as string | null, needsApproval: r['needs_approval'] === 1,
  mergeAfter: r['merge_after'] as string | null, updatedAt: r['updated_at'] as string | null,
});

const prFrom = (r: Row): PullRequest => ({
  repoId: r['repo_id'] as string, number: r['number'] as number, title: r['title'] as string, state: r['state'] as 'open' | 'closed',
  draft: r['draft'] === 1, merged: r['merged'] === 1, author: r['author'] as string | null, headRef: r['head_ref'] as string, baseRef: r['base_ref'] as string,
  labels: parse(r['labels_json'], []), htmlUrl: r['html_url'] as string, createdAt: r['created_at'] as string, updatedAt: r['updated_at'] as string,
  closedAt: r['closed_at'] as string | null, mergedAt: r['merged_at'] as string | null, storyId: r['story_id'] as string | null,
  kind: r['kind'] as PullRequest['kind'], reviewState: r['review_state'] as PullRequest['reviewState'], ciState: r['ci_state'] as PullRequest['ciState'],
  qaState: r['qa_state'] as PullRequest['qaState'], retryCap: r['retry_cap'] === 1, files: parse<string[] | null>(r['files_json'], null),
});

const idsClause = (ids: string[]) => `(${ids.map(() => '?').join(',')})`;

export async function loadStories(db: SqlDb, ids: string[]): Promise<Story[]> {
  if (!ids.length) return [];
  return (await db.select(`SELECT * FROM stories WHERE repo_id IN ${idsClause(ids)} ORDER BY repo_id, id`, ids)).map(storyFrom);
}
export async function loadPulls(db: SqlDb, ids: string[]): Promise<PullRequest[]> {
  if (!ids.length) return [];
  return (await db.select(`SELECT * FROM pull_requests WHERE repo_id IN ${idsClause(ids)} ORDER BY updated_at DESC`, ids)).map(prFrom);
}
export async function loadIssues(db: SqlDb, ids: string[]): Promise<Issue[]> {
  if (!ids.length) return [];
  return (await db.select(`SELECT * FROM issues WHERE repo_id IN ${idsClause(ids)} ORDER BY updated_at DESC`, ids)).map((r) => ({
    repoId: r['repo_id'] as string, number: r['number'] as number, title: r['title'] as string, author: r['author'] as string | null,
    labels: parse(r['labels_json'], []), htmlUrl: r['html_url'] as string, createdAt: r['created_at'] as string, updatedAt: r['updated_at'] as string,
  }));
}
export async function loadRuns(db: SqlDb, ids: string[]): Promise<WorkflowRun[]> {
  if (!ids.length) return [];
  return (await db.select(`SELECT * FROM workflow_runs WHERE repo_id IN ${idsClause(ids)} ORDER BY updated_at DESC`, ids)).map((r) => ({
    repoId: r['repo_id'] as string, id: r['id'] as number, name: r['name'] as string, headBranch: r['head_branch'] as string | null, headSha: r['head_sha'] as string | null,
    event: r['event'] as string | null, status: r['status'] as string, conclusion: r['conclusion'] as string | null, htmlUrl: r['html_url'] as string,
    createdAt: r['created_at'] as string, updatedAt: r['updated_at'] as string,
  }));
}
export async function loadAgents(db: SqlDb): Promise<(AgentDefinition & { repoId: string })[]> {
  return (await db.select('SELECT * FROM agent_definitions ORDER BY repo_id, file_name')).map((r) => ({
    repoId: r['repo_id'] as string, fileName: r['file_name'] as string, name: r['name'] as string | null, role: r['role'] as string | null,
    model: r['model'] as string | null, modelNote: r['model_note'] as string | null, sections: parse(r['sections_json'], []),
  }));
}
/** The text of a repository's priorities.md: '' when it has none, null when it has not been read yet. */
export async function loadPriorities(db: SqlDb, id: string): Promise<string | null> {
  return (await db.select<{ value: string }>('SELECT value FROM app_meta WHERE key = ?', [PRIORITIES_KEY + id]))[0]?.value ?? null;
}
export async function loadEvents(db: SqlDb, ids: string[], limit = 50): Promise<(AppEvent & { id: number })[]> {
  if (!ids.length) return [];
  return (await db.select(`SELECT * FROM events WHERE repo_id IN ${idsClause(ids)} ORDER BY occurred_at DESC, id DESC LIMIT ${Math.floor(limit)}`, ids)).map((r) => ({
    id: r['id'] as number, repoId: r['repo_id'] as string | null, occurredAt: r['occurred_at'] as string, kind: r['kind'] as AppEvent['kind'],
    subjectType: r['subject_type'] as AppEvent['subjectType'], subjectId: r['subject_id'] as string | null, summary: r['summary'] as string, detail: parse(r['detail_json'], {}),
  }));
}
export async function loadBranches(db: SqlDb, ids: string[]): Promise<BranchInfo[]> {
  if (!ids.length) return [];
  return (await db.select(`SELECT * FROM branches WHERE repo_id IN ${idsClause(ids)}`, ids)).map((r) => ({
    repoId: r['repo_id'] as string, name: r['name'] as string, sha: r['sha'] as string | null, kind: r['kind'] as BranchInfo['kind'],
    aheadBy: r['ahead_by'] as number | null, changedFiles: parse<string[] | null>(r['changed_files_json'], null),
  }));
}
export async function loadReleaseInfo(db: SqlDb, ids: string[]): Promise<ReleaseInfo[]> {
  if (!ids.length) return [];
  return (await db.select(`SELECT * FROM release_info WHERE repo_id IN ${idsClause(ids)}`, ids)).map((r) => ({
    repoId: r['repo_id'] as string, name: r['name'] as string, kind: r['kind'] as ReleaseInfo['kind'], sha: r['sha'] as string | null, observedAt: r['observed_at'] as string,
  }));
}

export interface SyncState {
  repoId: string;
  status: 'idle' | 'syncing' | 'ok' | 'failed';
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorKind: string | null;
  consecutiveFailures: number;
  rateLimitRemaining: number | null;
  rateLimitResetAt: string | null;
  warnings: string[];
}
export async function loadSyncStates(db: SqlDb): Promise<SyncState[]> {
  return (await db.select('SELECT * FROM sync_state')).map((r) => ({
    repoId: r['repo_id'] as string, status: r['status'] as SyncState['status'], lastAttemptAt: r['last_attempt_at'] as string | null,
    lastSuccessAt: r['last_success_at'] as string | null, lastError: r['last_error'] as string | null, lastErrorKind: r['last_error_kind'] as string | null,
    consecutiveFailures: r['consecutive_failures'] as number, rateLimitRemaining: r['rate_limit_remaining'] as number | null,
    rateLimitResetAt: r['rate_limit_reset_at'] as string | null, warnings: parse(r['warnings_json'], []),
  }));
}

// ------------------------------------------------------------------ events

/** Compares what we stored last time with what we just read. Returns the new events. The very first sync of a repo records one summary event, not one per item. */
export function diffEvents(snapshot: RepoSnapshot, prevStories: Story[], prevPulls: PullRequest[], prevRuns: WorkflowRun[], firstSync: boolean, at: string): AppEvent[] {
  const repoId = snapshot.repo.id;
  const events: AppEvent[] = [];
  if (firstSync) {
    events.push({ repoId, occurredAt: at, kind: 'sync-ok', subjectType: 'repository', subjectId: repoId, summary: `First sync of ${snapshot.repo.fullName}: ${snapshot.stories.length} stories, ${snapshot.pulls.filter((p) => p.state === 'open').length} open pull requests`, detail: {} });
    return events;
  }
  const oldStory = new Map(prevStories.map((s) => [s.id, s]));
  for (const s of snapshot.stories) {
    const o = oldStory.get(s.id);
    if (!o) events.push({ repoId, occurredAt: at, kind: 'story-new', subjectType: 'story', subjectId: s.id, summary: `New story "${s.title}" (${s.status ?? 'unclassified'})`, detail: { status: s.status } });
    else if (o.status !== s.status) events.push({ repoId, occurredAt: at, kind: 'story-moved', subjectType: 'story', subjectId: s.id, summary: `"${s.title}" moved ${o.status ?? 'Unclassified'} → ${s.status ?? 'Unclassified'}`, detail: { from: o.status, to: s.status } });
  }
  const oldPr = new Map(prevPulls.map((p) => [p.number, p]));
  for (const p of snapshot.pulls) {
    const o = oldPr.get(p.number);
    if (!o && p.state === 'open') events.push({ repoId, occurredAt: at, kind: 'pr-opened', subjectType: 'pull-request', subjectId: String(p.number), summary: `PR #${p.number} opened: ${p.title}`, detail: {} });
    else if (o && o.state === 'open' && p.state === 'closed') events.push({ repoId, occurredAt: at, kind: p.merged ? 'pr-merged' : 'pr-closed', subjectType: 'pull-request', subjectId: String(p.number), summary: `PR #${p.number} ${p.merged ? 'merged' : 'closed without merging'}: ${p.title}`, detail: {} });
  }
  if (snapshot.runs) {
    const failedBefore = new Set(prevRuns.filter((r) => r.conclusion === 'failure').map((r) => `${r.name}@${r.headBranch}`));
    for (const r of snapshot.runs.filter((x) => x.conclusion === 'failure')) {
      if (!failedBefore.has(`${r.name}@${r.headBranch}`)) events.push({ repoId, occurredAt: at, kind: 'ci-failed', subjectType: 'workflow', subjectId: String(r.id), summary: `${r.name} failed on ${r.headBranch ?? 'unknown branch'}`, detail: { url: r.htmlUrl } });
    }
  }
  return events;
}

// ------------------------------------------------------------------ persist

const insertEvent = (e: AppEvent): Statement => ({
  sql: 'INSERT INTO events (repo_id, occurred_at, kind, subject_type, subject_id, summary, detail_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
  params: [e.repoId, e.occurredAt, e.kind, e.subjectType, e.subjectId, e.summary, j(e.detail)],
});

/**
 * Writes one repository's snapshot in a single atomic batch. A section that came back null keeps its old rows.
 * Returns the events recorded.
 */
export async function persistSnapshot(db: SqlDb, snap: RepoSnapshot, clock: Clock, rate: { remaining: number | null; resetAt: string | null }): Promise<AppEvent[]> {
  const now = clock.now().toISOString();
  const id = snap.repo.id;
  const prior = (await db.select('SELECT last_success_at FROM repositories WHERE id = ?', [id]))[0];
  if (!prior) throw new Error(`${snap.repo.fullName} is not registered.`);
  const firstSync = prior['last_success_at'] === null;
  const [prevStories, prevPulls, prevRuns] = [await loadStories(db, [id]), await loadPulls(db, [id]), await loadRuns(db, [id])];
  const events = diffEvents(snap, prevStories, prevPulls, prevRuns, firstSync, now);
  events.push({ repoId: id, occurredAt: now, kind: 'sync-ok', subjectType: 'repository', subjectId: id, summary: `Synced ${snap.repo.fullName}${snap.warnings.length ? ` with ${snap.warnings.length} warning(s)` : ''}`, detail: { warnings: snap.warnings } });

  const s: Statement[] = [
    {
      sql: `UPDATE repositories SET default_branch = ?, trunk = ?, html_url = ?, private = ?, last_success_at = ?, agent_hub_role = ?, agent_hub_version = ?, adoption_state = ?, adoption_detail = ? WHERE id = ?`,
      params: [snap.repo.defaultBranch, snap.repo.trunk, snap.repo.htmlUrl, b(snap.repo.private), now, snap.repo.agentHubRole, snap.repo.agentHubVersion, snap.repo.adoptionState, snap.repo.adoptionDetail, id],
    },
    { sql: 'DELETE FROM stories WHERE repo_id = ?', params: [id] },
    ...snap.stories.map((x): Statement => ({
      sql: `INSERT INTO stories (repo_id, id, title, epic, file_path, html_url, branch, row_status, feature_location, status, certainty, explanation, evidence_json, missing_json, flags_json, linked_pr, merged_into, candidate, labels_json, priority, role_in_charge, blocked, blocked_reason, needs_approval, merge_after, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, x.id, x.title, x.epic, x.filePath, x.htmlUrl, x.branch, x.rowStatus, x.featureLocation, x.status, x.certainty, x.explanation, j(x.evidence), j(x.missing), j(x.flags), x.linkedPr, x.mergedInto, x.candidate, j(x.labels), x.priority, x.roleInCharge, b(x.blocked), x.blockedReason, b(x.needsApproval), x.mergeAfter, x.updatedAt],
    })),
    { sql: 'DELETE FROM pull_requests WHERE repo_id = ?', params: [id] },
    ...snap.pulls.map((p): Statement => ({
      sql: `INSERT INTO pull_requests (repo_id, number, title, state, draft, merged, author, head_ref, base_ref, labels_json, html_url, created_at, updated_at, closed_at, merged_at, story_id, kind, review_state, ci_state, qa_state, retry_cap, files_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, p.number, p.title, p.state, b(p.draft), b(p.merged), p.author, p.headRef, p.baseRef, j(p.labels), p.htmlUrl, p.createdAt, p.updatedAt, p.closedAt, p.mergedAt, p.storyId, p.kind, p.reviewState, p.ciState, p.qaState, b(p.retryCap), p.files ? j(p.files) : null],
    })),
    { sql: 'DELETE FROM branches WHERE repo_id = ?', params: [id] },
    ...snap.branches.map((x): Statement => ({ sql: 'INSERT INTO branches (repo_id, name, sha, kind, ahead_by, changed_files_json) VALUES (?, ?, ?, ?, ?, ?)', params: [id, x.name, x.sha, x.kind, x.aheadBy, x.changedFiles ? j(x.changedFiles) : null] })),
  ];
  if (snap.issues) s.push({ sql: 'DELETE FROM issues WHERE repo_id = ?', params: [id] }, ...snap.issues.map((i): Statement => ({ sql: 'INSERT INTO issues (repo_id, number, title, state, author, labels_json, html_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', params: [id, i.number, i.title, 'open', i.author, j(i.labels), i.htmlUrl, i.createdAt, i.updatedAt] })));
  if (snap.runs) s.push({ sql: 'DELETE FROM workflow_runs WHERE repo_id = ?', params: [id] }, ...snap.runs.map((r): Statement => ({ sql: 'INSERT INTO workflow_runs (repo_id, id, name, head_branch, head_sha, event, status, conclusion, html_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', params: [id, r.id, r.name, r.headBranch, r.headSha, r.event, r.status, r.conclusion, r.htmlUrl, r.createdAt, r.updatedAt] })));
  if (snap.releases) s.push({ sql: 'DELETE FROM release_info WHERE repo_id = ?', params: [id] }, ...snap.releases.map((r): Statement => ({ sql: 'INSERT INTO release_info (repo_id, name, kind, sha, observed_at) VALUES (?, ?, ?, ?, ?)', params: [id, r.name, r.kind, r.sha, r.observedAt] })));
  if (snap.agents) s.push({ sql: 'DELETE FROM agent_definitions WHERE repo_id = ?', params: [id] }, ...snap.agents.map((a): Statement => ({ sql: 'INSERT INTO agent_definitions (repo_id, file_name, name, role, model, model_note, sections_json, parsed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', params: [id, a.fileName, a.name, a.role, a.model, a.modelNote, j(a.sections), now] })));
  if (snap.priorities !== null) s.push({ sql: 'INSERT INTO app_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', params: [PRIORITIES_KEY + id, snap.priorities, now] });
  s.push(...events.map(insertEvent));
  s.push({
    sql: `INSERT INTO sync_state (repo_id, status, last_attempt_at, last_success_at, last_error, last_error_kind, consecutive_failures, rate_limit_remaining, rate_limit_reset_at, warnings_json)
          VALUES (?, 'ok', ?, ?, NULL, NULL, 0, ?, ?, ?)
          ON CONFLICT(repo_id) DO UPDATE SET status = 'ok', last_attempt_at = excluded.last_attempt_at, last_success_at = excluded.last_success_at, last_error = NULL, last_error_kind = NULL,
            consecutive_failures = 0, rate_limit_remaining = excluded.rate_limit_remaining, rate_limit_reset_at = excluded.rate_limit_reset_at, warnings_json = excluded.warnings_json`,
    params: [id, now, now, rate.remaining, rate.resetAt, j(snap.warnings)],
  });
  await db.batch(s);
  return events;
}

/** A failed sync changes only sync_state and the event log. Stored stories, pull requests and the rest stay exactly as they were. */
export async function recordSyncFailure(db: SqlDb, repoId: string, error: { kind: string; message: string }, clock: Clock, rate: { remaining: number | null; resetAt: string | null }): Promise<void> {
  const now = clock.now().toISOString();
  await db.batch([
    {
      sql: `INSERT INTO sync_state (repo_id, status, last_attempt_at, last_error, last_error_kind, consecutive_failures, rate_limit_remaining, rate_limit_reset_at)
            VALUES (?, 'failed', ?, ?, ?, 1, ?, ?)
            ON CONFLICT(repo_id) DO UPDATE SET status = 'failed', last_attempt_at = excluded.last_attempt_at, last_error = excluded.last_error, last_error_kind = excluded.last_error_kind,
              consecutive_failures = consecutive_failures + 1, rate_limit_remaining = excluded.rate_limit_remaining, rate_limit_reset_at = excluded.rate_limit_reset_at`,
      params: [repoId, now, error.message, error.kind, rate.remaining, rate.resetAt],
    },
    insertEvent({ repoId, occurredAt: now, kind: 'sync-failed', subjectType: 'repository', subjectId: repoId, summary: `Sync failed (${error.kind}): ${error.message}`, detail: { kind: error.kind } }),
  ]);
}

export async function markSyncing(db: SqlDb, repoId: string, clock: Clock): Promise<void> {
  await db.batch([
    { sql: `INSERT INTO sync_state (repo_id, status, last_attempt_at) VALUES (?, 'syncing', ?) ON CONFLICT(repo_id) DO UPDATE SET status = 'syncing', last_attempt_at = excluded.last_attempt_at`, params: [repoId, clock.now().toISOString()] },
  ]);
}
