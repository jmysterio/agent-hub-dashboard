import { baseKind, classifyStory } from '../lifecycle/classify';
import type { FeatureLocation, PullEvidence, StoryEvidence } from '../lifecycle/types';
import { GitHubClient, type FetchResult } from '../github/client';
import { GitHubError } from '../github/transport';
import { inOrder } from './inOrder';
import type { Clock } from '../clock';
import { hasRetryCapComment, latestVersion, parseAdopters, parseAgentFile, parseAgentHubPin, parseFeatureFile, parseQaState, parseStoriesTable, type AgentDefinition, type StoryRow } from '../agenthub/parse';
import { RUNS_LOADED, type AdoptionState, type BranchInfo, type CiState, type Issue, type PrKind, type PullRequest, type RepoSnapshot, type ReleaseInfo, type ReviewState, type RoleInCharge, type Story, type WorkflowRun } from '../model';

const FEATURES_DIR = 'docs/requirements/features';
const STORIES_FILE = 'docs/requirements/stories.md';
/** At most this many pages (100 commits each) of a base branch's history are read to find merged branches. */
const HISTORY_PAGES = 10;
/** Reading history stops after this many pages in a row that found no new merged branch. */
const HISTORY_PATIENCE = 2;
const RELEASE = /^release\/\d{4}-\d{2}-\d{2}[a-z]*$/;

interface ApiPull {
  number: number; title: string; state: 'open' | 'closed'; draft?: boolean; merged_at: string | null; closed_at: string | null;
  created_at: string; updated_at: string; user?: { login: string } | null; head: { ref: string; sha: string }; base: { ref: string };
  labels: { name: string }[]; html_url: string;
}
interface ApiContent { type: 'file' | 'dir'; name: string; path: string; encoding?: string; content?: string; html_url?: string }

const decode = (c: ApiContent): string => {
  const raw = atob((c.content ?? '').replace(/\n/g, ''));
  return decodeURIComponent(escape(raw));
};

const ROLE_BY_STATUS: Record<string, RoleInCharge | undefined> = {
  Planning: 'Okufre (Solution Architect)',
  'Ready to build': 'Jesse (Developer)',
  'In progress': 'Jesse (Developer)',
  'Review ready': 'Hyma (QA)',
};

export interface CollectContext {
  client: GitHubClient;
  clock: Clock;
  fullName: string;
  /** Latest Agent Hub tag and adopter manifest, when the hub repo has already been synced. */
  hub?: { latestTag: string | null; adopters: string[] | null };
}

const CI_FAILED = ['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure'];

/** CI state from the workflow runs on one commit: the newest run of each workflow counts, a re-run replaces the failure it retried. */
export function ciFromWorkflowRuns(runs: WorkflowRun[]): CiState {
  const newest = new Map<string, WorkflowRun>();
  for (const r of runs) {
    const seen = newest.get(r.name);
    if (!seen || r.id > seen.id) newest.set(r.name, r);
  }
  const latest = [...newest.values()];
  if (!latest.length) return 'none';
  if (latest.some((r) => r.status !== 'completed')) return 'pending';
  return latest.some((r) => CI_FAILED.includes(r.conclusion ?? '')) ? 'failing' : 'passing';
}


/**
 * Reads one repository from GitHub (through the cached client) and normalizes it.
 * Hard failures (repository, branches, pull requests, stories) throw. Optional sections come back null with a warning.
 */
export async function collectRepo(ctx: CollectContext): Promise<RepoSnapshot> {
  const { client, fullName } = ctx;
  client.resume(); // a sync that ended on a fatal error left the client stopped; this one starts clean
  const id = fullName.toLowerCase();
  const [owner, name] = fullName.split('/') as [string, string];
  const base = `/repos/${fullName}`;
  const warnings: string[] = [];
  // `group` names a request made once per pull request. If GitHub refuses it for lack of a permission, the app asks once,
  // says so once, and skips the rest instead of repeating a refusal it already knows the answer to.
  const refused = new Set<string>();
  /** Runs one optional request. A problem comes back as a note instead of being recorded, so requests made together can record theirs in order. */
  const attempt = async <T>(label: string, run: () => Promise<T>, group?: string): Promise<{ value: T | null; note: string | null }> => {
    if (group && refused.has(group)) return { value: null, note: null };
    try {
      return { value: await run(), note: null };
    } catch (error) {
      // A rate limit, a lost network or a credential GitHub rejects stops the whole sync: partial data from a dying connection is worse than none.
      if (error instanceof GitHubError && (error.kind === 'rate-limit' || error.kind === 'network' || error.kind === 'auth')) throw error;
      if (error instanceof GitHubError && error.kind === 'forbidden') {
        // Several requests of a group can be refused at once. The first says so, the rest add nothing.
        const first = !group || !refused.has(group);
        if (group) refused.add(group);
        return { value: null, note: first ? `${group ?? label}: not readable with this token (${error.message.replace(/^GitHub refused access: /, '')})` : null };
      }
      return { value: null, note: `${label}: ${error instanceof Error ? error.message : String(error)}` };
    }
  };
  const optional = async <T>(label: string, run: () => Promise<T>, group?: string): Promise<T | null> => {
    const { value, note } = await attempt(label, run, group);
    if (note) warnings.push(note);
    return value;
  };

  // ---- many requests at once
  // Everything that can be asked together is, and the client keeps how many are on the wire at a time. Results and notes come back
  // in the order the jobs were given, so what is stored and what is said never depends on which answer arrived first.
  // A failure that ends the sync (a lost network, a rejected credential, a rate limit) stops the client, so what is still queued
  // never reaches GitHub; the first failure is the one thrown.
  const each = inOrder;
  interface Job<T> { label: string; run: () => Promise<T>; group?: string }
  /**
   * Optional requests, all at once. The first `probes` jobs go before the rest: give one job of each `group` there, and a refusal
   * (a missing permission) is learned from that one request, after which the group's other jobs are skipped without being sent.
   */
  const optionalJobs = async <T>(jobs: readonly Job<T>[], probes = 0): Promise<{ values: (T | null)[]; notes: (string | null)[] }> => {
    const values: (T | null)[] = jobs.map(() => null);
    const notes: (string | null)[] = jobs.map(() => null);
    const one = async (j: number) => {
      const r = await attempt(jobs[j]!.label, jobs[j]!.run, jobs[j]!.group);
      values[j] = r.value;
      notes[j] = r.note;
    };
    const firstWave = Math.min(probes, jobs.length);
    await each(Array.from({ length: firstWave }, (_, j) => j), one);
    await each(Array.from({ length: jobs.length - firstWave }, (_, j) => firstWave + j), one);
    for (const n of notes) if (n) warnings.push(n);
    return { values, notes };
  };

  // ---- repository, branches, pull requests (required)
  const meta = (await client.getJson<{ default_branch: string; html_url: string; private: boolean }>(id, 'repo', base)).body;
  const branchList = await client.getAll<{ name: string; commit: { sha: string } }>(id, 'branches', `${base}/branches`);
  const releaseBranches = branchList.map((b) => b.name).filter((n) => RELEASE.test(n)).sort().reverse();
  // A repo with no `main` yet uses its newest release branch in place of it.
  const trunk = branchList.some((b) => b.name === meta.default_branch) ? meta.default_branch : (releaseBranches[0] ?? meta.default_branch);
  const openRelease = releaseBranches.find((n) => n !== trunk) ?? null;
  const compareBase = openRelease ?? trunk;

  const apiPulls = [
    ...(await client.getAll<ApiPull>(id, 'pulls', `${base}/pulls?state=open`)),
    ...(await client.getJson<ApiPull[]>(id, 'pulls', `${base}/pulls?state=closed&sort=updated&direction=desc&per_page=100`)).body,
  ];

  // ---- the story list and feature files on trunk (required)
  const storiesFile = await client.getJsonOrNull<ApiContent>(id, 'contents', `${base}/contents/${STORIES_FILE}?ref=${encodeURIComponent(trunk)}`);
  const rows: StoryRow[] = storiesFile ? parseStoriesTable(decode(storiesFile.body)) : [];
  const trunkDir = await client.getJsonOrNull<ApiContent[]>(id, 'contents', `${base}/contents/${FEATURES_DIR}?ref=${encodeURIComponent(trunk)}`);
  const idOf = (p: string) => p.split('/').pop()!.replace(/\.feature$/, '');
  const onTrunk = new Set((trunkDir?.body ?? []).filter((f) => f.name.endsWith('.feature') && !f.name.startsWith('_')).map((f) => idOf(f.path)));

  // ---- branches: what each one changes (needed for "build work" and for stories not yet on trunk)
  // A compare of a branch that is already merged only says "0 ahead, no files", and most old branches are merged.
  // The base branch's recent history is a few requests for a hundred commits each, and a branch tip found in it is
  // provably merged. Only that proof skips a compare: a tip not found there is compared exactly as before.
  const baseRefOf = (b: { name: string }) => (RELEASE.test(b.name) ? trunk : compareBase);
  const merged = new Map<string, Set<string>>();
  for (const baseRef of new Set(branchList.filter((b) => b.name !== trunk).map(baseRefOf))) {
    const tips = new Set(branchList.filter((b) => b.name !== trunk && baseRefOf(b) === baseRef).map((b) => b.commit.sha));
    const found = new Set<string>();
    let idle = 0;
    for (let page = 1; page <= HISTORY_PAGES && found.size < tips.size; page++) {
      const batch = await optional(`history of ${baseRef}`, () => client.getJson<{ sha: string }[]>(id, 'history', `${base}/commits?sha=${encodeURIComponent(baseRef)}&per_page=100&page=${page}`, { keep: (list) => list.map(({ sha }) => ({ sha })) }), 'history');
      if (!batch) break;
      const before = found.size;
      for (const c of batch.body) if (tips.has(c.sha)) found.add(c.sha);
      idle = found.size === before ? idle + 1 : 0;
      // Stop when history ends, or after a run of pages that found nothing: older pages are not paying for themselves.
      if (batch.body.length < 100 || idle >= HISTORY_PATIENCE) break;
    }
    merged.set(baseRef, found);
  }

  const kindOf = (b: { name: string }): BranchInfo['kind'] => (b.name === trunk ? 'trunk' : RELEASE.test(b.name) ? 'release' : b.name.startsWith('feature/') ? 'feature' : 'other');
  const provenMerged = (b: { name: string; commit: { sha: string } }) => merged.get(baseRefOf(b))?.has(b.commit.sha) === true;
  const toCompare = branchList.filter((b) => kindOf(b) !== 'trunk' && !provenMerged(b));
  const compares = await optionalJobs(
    toCompare.map((b) => ({
      label: `compare ${b.name}`,
      run: () => client.getJson<{ ahead_by: number; files?: { filename: string }[] }>(id, 'compare', `${base}/compare/${encodeURIComponent(kindOf(b) === 'release' ? trunk : compareBase)}...${encodeURIComponent(b.name)}`),
    })),
  );
  const compareOf = new Map(toCompare.map((b, k) => [b.name, compares.values[k]]));
  const branches: BranchInfo[] = branchList.map((b) => {
    const kind = kindOf(b);
    let changed: string[] | null = null;
    let ahead: number | null = null;
    if (kind !== 'trunk') {
      if (provenMerged(b)) {
        changed = [];
        ahead = 0;
      } else {
        const cmp = compareOf.get(b.name);
        if (cmp) {
          changed = (cmp.body.files ?? []).map((f) => f.filename);
          ahead = cmp.body.ahead_by;
        }
      }
    }
    return { repoId: id, name: b.name, sha: b.commit.sha, kind, aheadBy: ahead, changedFiles: changed };
  });
  const branchByName = new Map(branches.map((b) => [b.name, b]));

  // ---- pull request files. Open PRs first (they reveal stories not on trunk); closed PRs later, only for story branches.
  const filesByPr = new Map<number, string[] | null>();
  const loadFiles = async (wanted: ApiPull[]) => {
    const todo = wanted.filter((p) => !filesByPr.has(p.number));
    const lists = await optionalJobs(todo.map((p) => ({ label: `files of #${p.number}`, run: () => client.getAll<{ filename: string }>(id, 'pull-files', `${base}/pulls/${p.number}/files`) })));
    todo.forEach((p, k) => filesByPr.set(p.number, lists.values[k] ? lists.values[k]!.map((f) => f.filename) : null));
  };
  await loadFiles(apiPulls.filter((x) => x.state === 'open'));

  // ---- story discovery: trunk, open release branch, open pull requests, other branches
  const storyLoc = new Map<string, { location: FeatureLocation; ref: string }>();
  for (const sid of onTrunk) storyLoc.set(sid, { location: 'trunk', ref: trunk });
  const featurePathsIn = (files: string[] | null | undefined) =>
    (files ?? []).filter((f) => f.startsWith(`${FEATURES_DIR}/`) && f.endsWith('.feature') && !f.split('/').pop()!.startsWith('_'));
  // A release pull request (release branch into main) carries stories too, but those are "on a release branch", found below.
  for (const p of apiPulls.filter((x) => x.state === 'open' && !RELEASE.test(x.head.ref))) {
    for (const f of featurePathsIn(filesByPr.get(p.number))) {
      if (!storyLoc.has(idOf(f))) storyLoc.set(idOf(f), { location: 'open-pr', ref: p.head.ref });
    }
  }
  for (const b of branches.filter((x) => x.kind === 'release')) {
    for (const f of featurePathsIn(b.changedFiles)) if (!storyLoc.has(idOf(f))) storyLoc.set(idOf(f), { location: 'release-branch', ref: b.name });
  }
  for (const b of branches.filter((x) => x.kind === 'feature' || x.kind === 'other')) {
    for (const f of featurePathsIn(b.changedFiles)) if (!storyLoc.has(idOf(f))) storyLoc.set(idOf(f), { location: 'feature-branch', ref: b.name });
  }
  // Stories the row list names that were found nowhere stay in the list with an unknown location.
  for (const r of rows) if (!storyLoc.has(idOf(r.file))) storyLoc.set(idOf(r.file), { location: 'unknown', ref: trunk });

  const rowById = new Map(rows.map((r) => [idOf(r.file), r]));

  // ---- read each story's header
  interface Parsed { id: string; loc: FeatureLocation; ref: string; header: ReturnType<typeof parseFeatureFile> | null; htmlUrl: string | null }
  const entries = [...storyLoc].map(([sid, { location, ref }]) => ({ sid, location, ref }));
  const toRead = entries.filter((e) => e.location !== 'unknown');
  const files = await optionalJobs(
    toRead.map((e) => ({ label: `story file ${e.sid}`, run: () => client.getJsonOrNull<ApiContent>(id, 'contents', `${base}/contents/${FEATURES_DIR}/${e.sid}.feature?ref=${encodeURIComponent(e.ref)}`) })),
  );
  const fileOf = new Map(toRead.map((e, k) => [e.sid, files.values[k]]));
  const parsed: Parsed[] = entries.map(({ sid, location, ref }) => {
    const file = fileOf.get(sid) ?? null;
    return { id: sid, loc: location, ref, header: file ? parseFeatureFile(decode(file.body)) : null, htmlUrl: file?.body.html_url ?? null };
  });

  // Closed pull requests only matter when they came from a story's branch.
  const storyBranches = new Set(parsed.map((sp) => sp.header?.branch ?? `feature/${sp.id}`));
  await loadFiles(apiPulls.filter((x) => x.state === 'closed' && storyBranches.has(x.head.ref)));

  // ---- classify
  const toEvidence = (p: ApiPull): PullEvidence => {
    const files = filesByPr.get(p.number);
    return {
      number: p.number, state: p.state, merged: !!p.merged_at, draft: !!p.draft, headRef: p.head.ref, baseRef: p.base.ref,
      changesOutsideDocs: files ? files.some((f) => !f.startsWith('docs/requirements/')) : null,
    };
  };
  const stories: Story[] = [];
  const mergeAfterOf = new Map<string, { stories: string[]; prs: number[] }>();
  for (const sp of parsed) {
    const row = rowById.get(sp.id);
    const branch = sp.header?.branch ?? `feature/${sp.id}`;
    const branchInfo = branchByName.get(branch);
    const ownFeature = `${FEATURES_DIR}/${sp.id}.feature`;
    const buildWork: boolean | null = !branchInfo ? false : branchInfo.changedFiles === null ? null : branchInfo.changedFiles.some((f) => !f.startsWith('docs/requirements/') || f === ownFeature);
    const evidence: StoryEvidence = {
      storyId: sp.id,
      branch,
      featureLocation: sp.loc,
      rowStatus: row?.status ?? null,
      branchExists: branchInfo ? true : false,
      branchHasBuildWork: buildWork,
      pulls: apiPulls.filter((p) => p.head.ref === branch).map(toEvidence),
    };
    const c = classifyStory(evidence, { trunk });
    stories.push({
      repoId: id, id: sp.id, title: sp.header?.title ?? row?.story ?? sp.id, epic: sp.header?.epic ?? row?.epic ?? null,
      filePath: ownFeature, htmlUrl: sp.htmlUrl, branch, rowStatus: row?.status ?? null, featureLocation: sp.loc,
      status: c.status, certainty: c.certainty, explanation: c.explanation, evidence: c.evidence, missing: c.missing, flags: c.flags,
      linkedPr: c.linkedPr, mergedInto: c.mergedInto, candidate: c.candidate,
      labels: sp.header?.labels ?? [], priority: (sp.header?.labels ?? []).includes('urgent') ? 'urgent' : 'normal',
      roleInCharge: sp.header?.designFirst && (c.status === 'Ready to build' || c.status === 'In progress') ? 'Marie (Design)' : c.status ? (ROLE_BY_STATUS[c.status] ?? null) : null,
      blocked: false, blockedReason: null, needsApproval: false, mergeAfter: null, updatedAt: row?.updated ?? null,
    });
    mergeAfterOf.set(sp.id, { stories: sp.header?.mergeAfterStories ?? [], prs: sp.header?.mergeAfterPrs ?? [] });
  }

  // Blocked: a "# Merge after:" line naming a story that is not Done, or a pull request that has not merged.
  const statusById = new Map(stories.map((s) => [s.id, s.status]));
  for (const s of stories) {
    const m = mergeAfterOf.get(s.id)!;
    const waiting = [
      ...m.stories.filter((o) => statusById.get(o) !== 'Done').map((o) => `story ${o}`),
      ...m.prs.filter((n) => !apiPulls.some((p) => p.number === n && p.merged_at)).map((n) => `PR #${n}`),
    ];
    s.mergeAfter = [...m.stories, ...m.prs.map((n) => `#${n}`)].join(', ') || null;
    if (s.status !== 'Done' && waiting.length) {
      s.blocked = true;
      s.blockedReason = `Merges after ${waiting.join(', ')}, which ${waiting.length === 1 ? 'is' : 'are'} not done yet.`;
    }
  }

  // ---- pull request detail (reviews, check runs, QA) for open pull requests
  const storyByBranch = new Map(stories.map((s) => [s.branch, s]));
  // Reviews, check runs and comments for every open pull request, together. The first pull request's three go first, one per kind,
  // so a permission GitHub refuses is learned once. Jobs and notes stay in pull request order, then in this kind order.
  const openPulls = apiPulls.filter((x) => x.state === 'open');
  const detail = await optionalJobs<unknown>(
    openPulls.flatMap((p) => [
      { label: `reviews of #${p.number}`, group: 'reviews', run: () => client.getJson<{ state: string; user: { login: string } }[]>(id, 'pull-reviews', `${base}/pulls/${p.number}/reviews`) },
      { label: `check runs of #${p.number}`, group: 'check runs', run: () => client.getJson<{ check_runs: { status: string; conclusion: string | null }[] }>(id, 'check-runs', `${base}/commits/${p.head.sha}/check-runs`) },
      { label: `comments of #${p.number}`, group: 'comments', run: () => client.getAll<{ body: string; created_at: string }>(id, 'pull-comments', `${base}/issues/${p.number}/comments`) },
    ]),
    3,
  );
  const detailAt = new Map(openPulls.map((p, k) => [p.number, k * 3]));
  const pulls: PullRequest[] = [];
  for (const p of apiPulls) {
    const files = filesByPr.get(p.number) ?? null;
    let review: ReviewState = 'none';
    let ci: CiState = 'none';
    let qa: PullRequest['qaState'] = 'none';
    let retryCap = false;
    if (p.state === 'open') {
      const at = detailAt.get(p.number)!;
      const reviews = detail.values[at] as FetchResult<{ state: string; user: { login: string } }[]> | null;
      if (reviews) {
        const latest = new Map<string, string>();
        for (const r of reviews.body) latest.set(r.user.login, r.state);
        const states = [...latest.values()];
        review = states.includes('CHANGES_REQUESTED') ? 'changes-requested' : states.includes('APPROVED') ? 'approved' : 'none';
      }
      const checks = detail.values[at + 1] as FetchResult<{ check_runs: { status: string; conclusion: string | null }[] }> | null;
      if (checks && checks.body.check_runs.length) {
        const runs = checks.body.check_runs;
        ci = runs.some((r) => r.status !== 'completed') ? 'pending' : runs.some((r) => ['failure', 'timed_out', 'cancelled', 'action_required'].includes(r.conclusion ?? '')) ? 'failing' : 'passing';
      }
      const comments = detail.values[at + 2] as { body: string; created_at: string }[] | null;
      if (comments) {
        qa = parseQaState(comments, p.head.sha);
        retryCap = hasRetryCapComment(comments);
      }
    }
    const story = storyByBranch.get(p.head.ref) ?? null;
    const docsOnly = files ? files.every((f) => f.startsWith('docs/requirements/')) : false;
    const onlyHubFile = files && files.length > 0 && files.every((f) => f === 'AGENT-HUB.md');
    const kind: PrKind = RELEASE.test(p.head.ref) && baseKind(p.base.ref, trunk) === 'trunk' ? 'release'
      : onlyHubFile ? 'agent-hub-update'
      : story && files && !docsOnly ? 'build'
      : files && docsOnly && (p.labels.some((l) => l.name === 'user story') || files.some((f) => f.startsWith(FEATURES_DIR))) ? 'story'
      : 'other';
    pulls.push({
      repoId: id, number: p.number, title: p.title, state: p.state, draft: !!p.draft, merged: !!p.merged_at,
      author: p.user?.login ?? null, headRef: p.head.ref, baseRef: p.base.ref, labels: p.labels.map((l) => l.name),
      htmlUrl: p.html_url, createdAt: p.created_at, updatedAt: p.updated_at, closedAt: p.closed_at, mergedAt: p.merged_at,
      storyId: kind === 'build' || kind === 'story' ? (story?.id ?? (kind === 'story' ? idOf(featurePathsIn(files)[0] ?? '') || null : null)) : null,
      kind, reviewState: review, ciState: ci, qaState: qa, retryCap, files,
    });
  }
  // Story approval: Planning stories wait for a human; any open PR carrying needs-approval does too.
  for (const s of stories) {
    const linked = pulls.filter((p) => p.state === 'open' && (p.storyId === s.id || p.headRef === s.branch));
    s.needsApproval = s.status === 'Planning' || linked.some((p) => p.labels.includes('needs-approval')) || s.labels.includes('needs-approval');
  }

  // ---- optional sections
  const issuesRaw = await optional('issues', () => client.getAll<{ number: number; title: string; user?: { login: string } | null; labels: { name: string }[]; html_url: string; created_at: string; updated_at: string; pull_request?: unknown }>(id, 'issues', `${base}/issues?state=open`));
  const issues: Issue[] | null = issuesRaw
    ? issuesRaw.filter((i) => !i.pull_request).map((i) => ({ repoId: id, number: i.number, title: i.title, author: i.user?.login ?? null, labels: i.labels.map((l) => l.name), htmlUrl: i.html_url, createdAt: i.created_at, updatedAt: i.updated_at }))
    : null;

  const runsRaw = await optional('workflow runs', () => client.getJson<{ workflow_runs: { id: number; name: string; head_branch: string | null; head_sha: string | null; event: string | null; status: string; conclusion: string | null; html_url: string; created_at: string; updated_at: string }[] }>(id, 'runs', `${base}/actions/runs?per_page=${RUNS_LOADED}`));
  const runs: WorkflowRun[] | null = runsRaw
    ? runsRaw.body.workflow_runs.map((r) => ({ repoId: id, id: r.id, name: r.name, headBranch: r.head_branch, headSha: r.head_sha, event: r.event, status: r.status, conclusion: r.conclusion, htmlUrl: r.html_url, createdAt: r.created_at, updatedAt: r.updated_at }))
    : null;

  // Fine-grained personal tokens have no permission for check runs, so GitHub may refuse them. Then the CI lamp
  // is read from workflow runs on each pull request's head commit, and the warning says so.
  if (refused.has('check runs')) {
    if (runs) {
      const headOf = new Map(apiPulls.map((p) => [p.number, p.head.sha]));
      for (const pr of pulls) if (pr.state === 'open') pr.ciState = ciFromWorkflowRuns(runs.filter((r) => r.headSha === headOf.get(pr.number)));
      warnings.push('CI state comes from workflow runs instead of check runs. It only covers the latest 50 runs in the repository, so an older pull request can show no CI state.');
    } else {
      warnings.push('CI state is unavailable: neither check runs nor workflow runs are readable with this token.');
    }
  }

  const tagsRaw = await optional('tags', () => client.getAll<{ name: string; commit: { sha: string } }>(id, 'tags', `${base}/tags`));
  const observedAt = ctx.clock.now().toISOString();
  const releases: ReleaseInfo[] | null = tagsRaw
    ? [
        ...tagsRaw.map((t): ReleaseInfo => ({ repoId: id, name: t.name, kind: 'tag', sha: t.commit.sha, observedAt })),
        ...branchList.filter((b) => RELEASE.test(b.name)).map((b): ReleaseInfo => ({ repoId: id, name: b.name, kind: 'release-branch', sha: b.commit.sha, observedAt })),
      ]
    : null;

  // ---- Agent Hub role and version adoption
  const isHub = name.toLowerCase() === 'agent-hub';
  let agents: AgentDefinition[] | null = null;
  let adopters: string[] | null = null;
  let priorities: string | null = null;
  let latestTag: string | null = ctx.hub?.latestTag ?? null;
  if (isHub) {
    latestTag = latestVersion((tagsRaw ?? []).map((t) => t.name));
    const dir = await optional('agents', () => client.getJsonOrNull<ApiContent[]>(id, 'contents', `${base}/contents/agents?ref=${encodeURIComponent(trunk)}`));
    if (dir) {
      const defs = dir.body.filter((x) => x.name.endsWith('.md'));
      const read = await optionalJobs(defs.map((f) => ({ label: `agent file ${f.name}`, run: () => client.getJsonOrNull<ApiContent>(id, 'contents', `${base}/contents/${f.path}?ref=${encodeURIComponent(trunk)}`) })));
      agents = [];
      defs.forEach((f, k) => {
        const file = read.values[k];
        if (file) agents!.push(parseAgentFile(f.name, decode(file.body)));
      });
    }
    const list = await attempt('priorities.md', () => client.getJsonOrNull<ApiContent>(id, 'contents', `${base}/contents/priorities.md?ref=${encodeURIComponent(trunk)}`));
    if (list.note) warnings.push(list.note);
    else priorities = list.value ? decode(list.value.body) : '';
    const manifest = await optional('adopter manifest', () => client.getJsonOrNull<ApiContent>(id, 'contents', `${base}/contents/.github/agent-hub-repos.json?ref=${encodeURIComponent(trunk)}`));
    adopters = manifest ? (parseAdopters(decode(manifest.body))?.repos ?? null) : null;
  }
  let pinned: string | null = null;
  let adoption: AdoptionState = 'unknown';
  let adoptionDetail: string | null = null;
  if (isHub) {
    adoption = 'current';
    adoptionDetail = latestTag ? `This is the hub. Latest tag: ${latestTag}.` : 'This is the hub. No version tag found.';
  } else {
    const shim = await optional('AGENT-HUB.md', () => client.getJsonOrNull<ApiContent>(id, 'contents', `${base}/contents/AGENT-HUB.md?ref=${encodeURIComponent(trunk)}`));
    const hubAdopters = ctx.hub?.adopters ?? null;
    const hasUpdatePr = pulls.some((p) => p.state === 'open' && p.kind === 'agent-hub-update');
    if (shim === null && warnings.some((w) => w.startsWith('AGENT-HUB.md'))) {
      adoption = 'unknown';
      adoptionDetail = 'AGENT-HUB.md could not be read.';
    } else if (shim === null) {
      // No shim file. Only the hub's own adopter list can say whether that is expected.
      adoption = hubAdopters === null ? 'unknown' : hubAdopters.includes(id) ? 'unknown' : 'not-adopted';
      adoptionDetail = hubAdopters === null ? 'No AGENT-HUB.md, and the hub’s adopter list is not available to confirm.' : hubAdopters.includes(id) ? 'The hub lists this repo, but AGENT-HUB.md is missing.' : 'No AGENT-HUB.md, and the hub does not list this repo.';
    } else {
      pinned = parseAgentHubPin(decode(shim.body));
      if (!pinned) {
        adoption = 'unknown';
        adoptionDetail = 'AGENT-HUB.md has no readable "Agent Hub version:" line.';
      } else if (!latestTag) {
        adoption = 'unknown';
        adoptionDetail = `Pinned ${pinned}. The hub’s latest version is not known yet (sync the hub repo).`;
      } else if (pinned === latestTag) {
        adoption = 'current';
        adoptionDetail = `Pinned ${pinned}, the hub’s latest tag.`;
      } else if (hasUpdatePr) {
        adoption = 'behind';
        adoptionDetail = `Pinned ${pinned}; the hub’s latest is ${latestTag} and an update pull request is open here.`;
      } else {
        adoption = 'differs-unconfirmed';
        adoptionDetail = `Pinned ${pinned}; the hub’s latest is ${latestTag}. No update pull request is open, so this is not confirmed as behind.`;
      }
    }
  }

  return {
    repo: {
      id, owner, name, fullName, defaultBranch: meta.default_branch, trunk, htmlUrl: meta.html_url, private: meta.private,
      agentHubRole: isHub ? 'hub' : adoption === 'not-adopted' ? 'none' : 'adopter', agentHubVersion: isHub ? latestTag : pinned, adoptionState: adoption, adoptionDetail,
    },
    stories, pulls, issues, runs, branches, releases, agents, priorities, warnings,
    hub: isHub ? { latestTag, adopters } : null,
  };
}
