import type { Issue, PullRequest, RepoId, Story, WorkflowRun } from './model';

export type AttentionKind = 'release-approval' | 'approval' | 'decision' | 'retry-cap' | 'qa-failed' | 'ci-failed' | 'unclear-story';

export interface AttentionItem {
  /** Stable, so a refresh does not reshuffle or re-announce an item. */
  id: string;
  repoId: RepoId;
  kind: AttentionKind;
  /** Short description of the thing. */
  title: string;
  /** Why it needs you. One plain sentence. */
  reason: string;
  /** The current state of the thing. */
  state: string;
  storyId: string | null;
  prNumber: number | null;
  issueNumber: number | null;
  htmlUrl: string;
  /** Last activity (ISO), when GitHub gave one. */
  lastActivity: string | null;
  urgent: boolean;
}

/** Actionable first. Not a severity score: a plain order of "what can I do right now". */
const ORDER: AttentionKind[] = ['release-approval', 'approval', 'decision', 'retry-cap', 'qa-failed', 'ci-failed', 'unclear-story'];

export interface AttentionInput {
  stories: Story[];
  pulls: PullRequest[];
  issues: Issue[];
  runs: WorkflowRun[];
}

const FAILED = new Set(['failure', 'timed_out', 'cancelled', 'action_required']);

/**
 * Builds "what do I need to do right now" from normalized data. Read-only: it suggests nothing it could do itself,
 * and never approves, merges or changes anything.
 */
export function deriveAttention({ stories, pulls, issues, runs }: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  const storyOfPr = (p: PullRequest) => stories.find((s) => s.repoId === p.repoId && (s.id === p.storyId || s.branch === p.headRef)) ?? null;
  const openPulls = pulls.filter((p) => p.state === 'open');

  for (const p of openPulls) {
    const story = storyOfPr(p);
    const urgent = p.labels.includes('urgent') || !!story?.labels.includes('urgent');
    const base = { repoId: p.repoId, storyId: story?.id ?? p.storyId, prNumber: p.number, issueNumber: null, htmlUrl: p.htmlUrl, lastActivity: p.updatedAt, urgent };
    const title = `#${p.number} ${p.title}`;
    const draft = p.draft ? 'draft' : 'ready';

    if (p.kind === 'release') {
      items.push({ ...base, id: `${p.repoId}#${p.number}:release`, kind: 'release-approval', title, reason: p.draft ? 'A release pull request is open but still a draft, so it is not ready to merge.' : 'A release is waiting for you to review and merge it into main.', state: `Release pull request, ${draft}${p.ciState === 'failing' ? ', checks failing' : ''}` });
    } else if (p.labels.includes('needs-approval')) {
      const what = p.kind === 'story' ? 'A story is waiting for your approval: merging it is the approval.'
        : p.labels.includes('sensitive-change') ? 'A sensitive change needs your approval before it can merge.'
        : p.labels.includes('visual-change') ? 'A visual change needs your approval before it can merge.'
        : 'This pull request needs your approval before it can merge.';
      items.push({ ...base, id: `${p.repoId}#${p.number}:approval`, kind: 'approval', title, reason: what, state: `${p.kind === 'story' ? 'Story' : 'Build'} pull request, ${draft}` });
    }
    if (p.retryCap) {
      items.push({ ...base, id: `${p.repoId}#${p.number}:retry`, kind: 'retry-cap', title, reason: 'The build stopped at its retry cap after repeated failures and is waiting for you.', state: `Build pull request, ${draft}` });
    }
    if (p.qaState === 'fail') {
      items.push({ ...base, id: `${p.repoId}#${p.number}:qa`, kind: 'qa-failed', title, reason: 'QA failed this pull request, so it cannot merge.', state: 'QA result: fail' });
    }
    if (p.ciState === 'failing' && p.kind !== 'release') {
      items.push({ ...base, id: `${p.repoId}#${p.number}:ci`, kind: 'ci-failed', title, reason: 'Checks are failing on this pull request.', state: 'CI failing' });
    }
    if (p.ciState === 'failing' && p.kind === 'release') {
      items.push({ ...base, id: `${p.repoId}#${p.number}:ci`, kind: 'ci-failed', title, reason: 'Checks are failing on the release pull request, so it should not be merged yet.', state: 'CI failing' });
    }
  }

  // Latest run per workflow and branch. A failure on a branch with an open pull request is already shown on that pull request.
  const latest = new Map<string, WorkflowRun>();
  for (const r of [...runs].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) latest.set(`${r.repoId}|${r.name}|${r.headBranch}`, r);
  for (const r of latest.values()) {
    if (!r.conclusion || !FAILED.has(r.conclusion)) continue;
    if (openPulls.some((p) => p.repoId === r.repoId && p.headRef === r.headBranch)) continue;
    items.push({ id: `${r.repoId}/run/${r.id}`, repoId: r.repoId, kind: 'ci-failed', title: `${r.name} on ${r.headBranch ?? 'unknown branch'}`, reason: 'A workflow failed and no pull request is open to carry the fix.', state: `Run ${r.conclusion}`, storyId: null, prNumber: null, issueNumber: null, htmlUrl: r.htmlUrl, lastActivity: r.updatedAt, urgent: false });
  }

  for (const i of issues.filter((x) => x.labels.includes('needs-decision'))) {
    items.push({ id: `${i.repoId}/issue/${i.number}`, repoId: i.repoId, kind: 'decision', title: `#${i.number} ${i.title}`, reason: 'This issue needs a decision only you can make.', state: 'Open, needs-decision', storyId: null, prNumber: null, issueNumber: i.number, htmlUrl: i.htmlUrl, lastActivity: i.updatedAt, urgent: false });
  }

  for (const s of stories) {
    if (s.certainty === 'confirmed') continue;
    const why = s.status === null ? `The app could not place this story: ${s.missing[0] ?? s.explanation}` : s.explanation;
    items.push({ id: `${s.repoId}/story/${s.id}:unclear`, repoId: s.repoId, kind: 'unclear-story', title: s.title, reason: `Evidence disagrees or is missing. ${why}`, state: s.status ? `${s.status} (${s.certainty})` : 'Unclassified', storyId: s.id, prNumber: s.linkedPr, issueNumber: null, htmlUrl: s.htmlUrl ?? '', lastActivity: null, urgent: false });
  }

  return items.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || Number(b.urgent) - Number(a.urgent) || (a.lastActivity ?? '').localeCompare(b.lastActivity ?? '') || a.id.localeCompare(b.id));
}
