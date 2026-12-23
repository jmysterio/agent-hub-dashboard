import type { BaseKind, Classification, ClassifyOptions, Flag, PullEvidence, Status, StoryEvidence } from './types';

const RELEASE_BRANCH = /^release\/\d{4}-\d{2}-\d{2}[a-z]*$/;
/** Words an old row can still carry. Nobody writes them any more, so on trunk they can only mean "already built". */
const LEGACY_DONE_WORDS = new Set(['in progress', 'building', 'review ready', 'done']);

export function baseKind(baseRef: string, trunk = 'main'): BaseKind {
  if (baseRef === trunk) return 'trunk';
  if (RELEASE_BRANCH.test(baseRef)) return 'release';
  return 'other';
}

/** Lower-cases and strips markdown decoration, so `**Backlog**` and `backlog` read the same. */
export function normalizeRowStatus(raw: string | null): string | null {
  if (raw === null) return null;
  const word = raw.replace(/[*_`]/g, '').trim().toLowerCase();
  return word === '' ? null : word;
}

// Higher beats lower. A pull request or branch can only ever raise the rank.
const RANK = { none: 0, inProgress: 3, reviewReady: 4, done: 5 } as const;
type Rank = (typeof RANK)[keyof typeof RANK];
const STATUS_FOR_RANK: Record<Rank, Status | null> = { 0: null, 3: 'In progress', 4: 'Review ready', 5: 'Done' };

function pullRank(p: PullEvidence): Rank {
  if (p.merged) return RANK.done;
  if (p.state !== 'open') return RANK.none;
  return p.draft ? RANK.inProgress : RANK.reviewReady;
}

function describePull(p: PullEvidence): string {
  const state = p.merged ? 'merged' : p.state === 'open' ? (p.draft ? 'an open draft' : 'open') : 'closed without merging';
  return `PR #${p.number} (${state}) from ${p.headRef} into ${p.baseRef}`;
}

function unknown(candidate: Status | null, missing: string[], evidence: string[], explanation: string): Classification {
  return { status: null, certainty: 'unknown', explanation, evidence, missing, flags: [], linkedPr: null, mergedInto: null, candidate };
}

/**
 * The one place a story gets its status. Pure: same evidence in, same answer out.
 * It reads facts. It never fetches anything and never assumes a fact it was not given.
 */
export function classifyStory(e: StoryEvidence, options: ClassifyOptions = {}): Classification {
  const trunk = options.trunk ?? 'main';
  const evidence: string[] = [];
  const missing: string[] = [];
  const flags: Flag[] = [];
  const flag = (f: Flag) => {
    if (!flags.includes(f)) flags.push(f);
  };
  const row = normalizeRowStatus(e.rowStatus);
  const isBacklog = row === 'backlog';
  const isLegacy = row !== null && LEGACY_DONE_WORDS.has(row);

  // ---- 1. Where the story file lives. Not on trunk means Planning.
  switch (e.featureLocation) {
    case 'unknown':
      return unknown(null, ['where the story file lives'], [], 'The story file was not found on any branch the app could read, so there is nothing to classify.');
    case 'feature-branch':
    case 'open-pr':
    case 'release-branch': {
      const where = { 'feature-branch': 'on a feature branch', 'open-pr': 'in an open pull request', 'release-branch': 'on a release branch waiting for release review' }[e.featureLocation];
      return {
        status: 'Planning',
        certainty: 'confirmed',
        explanation: `The story file is ${where}, not on ${trunk} yet, so it is still awaiting approval.`,
        evidence: [`Story file is ${where}`],
        missing: [],
        flags: [],
        linkedPr: null,
        mergedInto: null,
        candidate: null,
      };
    }
    case 'trunk':
      evidence.push(`Story file is on ${trunk}`);
  }
  if (row) evidence.push(`Row says "${e.rowStatus!.replace(/[*_`]/g, '').trim()}"`);

  // ---- 2. Which pull requests count. Only the story's own branch, only into a release branch or trunk, only with code changes.
  const ownPulls = (e.pulls ?? []).filter((p) => p.headRef === e.branch);
  const build: PullEvidence[] = [];
  const possible: PullEvidence[] = []; // file list unreadable, so they might be builds
  const closedUnmerged: PullEvidence[] = [];
  const wrongBase: PullEvidence[] = [];
  for (const p of ownPulls) {
    if (p.changesOutsideDocs === false) {
      evidence.push(`${describePull(p)} only edits docs, so it is not a build`);
      continue;
    }
    if (baseKind(p.baseRef, trunk) === 'other') {
      if (p.merged || p.state === 'open') wrongBase.push(p);
      continue;
    }
    if (p.changesOutsideDocs === null) {
      possible.push(p);
      continue;
    }
    if (pullRank(p) === RANK.none) {
      closedUnmerged.push(p);
      continue;
    }
    build.push(p);
  }
  for (const p of build) evidence.push(`${describePull(p)} changes code`);
  for (const p of closedUnmerged) evidence.push(`${describePull(p)}, which does not count`);
  if (closedUnmerged.length) flag('closed-unmerged');
  if (wrongBase.length) {
    flag('wrong-base');
    for (const p of wrongBase) evidence.push(`${describePull(p)}: not a release branch or ${trunk}, so not a build`);
  }

  // ---- 3. Missing evidence. It only counts as missing if it could change the answer; otherwise it is a note.
  const gaps: string[] = [];
  if (e.pulls === null) gaps.push('pull requests from the story branch (the list could not be read)');
  for (const p of possible) gaps.push(`files of pull request #${p.number} (could not be read, so it might be the build)`);

  const best = [...build.map(pullRank), ...(e.branchHasBuildWork === true && closedUnmerged.length === 0 ? [RANK.inProgress] : [])].reduce<Rank>(
    (a, b) => (b > a ? b : a),
    RANK.none,
  );
  if (e.branchHasBuildWork === true) evidence.push(closedUnmerged.length === 0 ? `Branch ${e.branch} has build work` : `Branch ${e.branch} still has build work, but its pull request was closed`);
  if (e.branchHasBuildWork === false) evidence.push(e.branchExists === false ? `Branch ${e.branch} does not exist` : `Branch ${e.branch} has only docs changes`);

  const branchUnknown = e.branchHasBuildWork === null && closedUnmerged.length === 0;
  if (branchUnknown) gaps.push(`story branch ${e.branch} (could not be checked)`);

  const potential = Math.max(
    e.pulls === null ? RANK.done : 0,
    ...possible.map(pullRank),
    branchUnknown ? RANK.inProgress : 0,
  );
  if (potential > best) missing.push(...gaps);
  else for (const g of gaps) evidence.push(`Not available, but it cannot change this answer: ${g}`);

  // ---- 4. Multiple live build pull requests: pick the strongest, say so.
  const mostLive = build.length; // closed-unmerged pull requests were already set aside, so every build PR here is live
  const decider = [...build].sort((a, b) => pullRank(b) - pullRank(a) || b.number - a.number)[0];
  const multiple = mostLive >= 2;
  if (multiple) flag('multiple-build-prs');

  // ---- 5. Could missing evidence change the answer? Then say so honestly instead of guessing.
  if (potential > best) {
    // Rows are the one hand-set fact, so they can still place the story with a caveat.
    if (best === RANK.none && isBacklog) {
      return {
        status: 'Backlog',
        certainty: 'ambiguous',
        explanation: `The row says Backlog, but ${missing[0]} is missing, so a hidden build cannot be ruled out.`,
        evidence,
        missing,
        flags,
        linkedPr: null,
        mergedInto: null,
        candidate: null,
      };
    }
    if (best === RANK.none && isLegacy) {
      flag('legacy-row');
      return {
        status: 'Done',
        certainty: 'ambiguous',
        explanation: `An old row says "${row}", which counts as Done, but ${missing[0]} is missing, so newer activity cannot be ruled out.`,
        evidence,
        missing,
        flags,
        linkedPr: null,
        mergedInto: null,
        candidate: null,
      };
    }
    const candidate = STATUS_FOR_RANK[best] ?? 'Ready to build';
    return unknown(candidate, missing, evidence, `Not enough evidence to place this story: ${missing.join('; ')}. If that evidence changes nothing, it is ${candidate}.`);
  }

  // ---- 6. Place the story.
  const wrongBaseNote = wrongBase.length ? ` ${wrongBase.map((p) => `PR #${p.number}`).join(', ')} went to ${wrongBase.map((p) => p.baseRef).join(', ')}, which is not a release branch or ${trunk}, so it does not count as the build.` : '';
  const finish = (status: Status, certainty: 'confirmed' | 'ambiguous', explanation: string, extra: Partial<Classification> = {}): Classification => ({
    status,
    // A stray wrong-branch pull request casts doubt on the story, but never on a build that really merged.
    certainty: (wrongBase.length && best !== RANK.done) || multiple ? 'ambiguous' : certainty,
    explanation: explanation + wrongBaseNote + (multiple ? ` ${mostLive} build pull requests are live; the strongest one decides.` : ''),
    evidence,
    missing,
    flags,
    linkedPr: null,
    mergedInto: null,
    candidate: null,
    ...extra,
  });

  if (best === RANK.done && decider) {
    const into = baseKind(decider.baseRef, trunk) === 'trunk' ? 'main' : 'release';
    const rowNote = isBacklog ? ' The row still says Backlog, but a merged build wins.' : '';
    return finish('Done', 'confirmed', `PR #${decider.number} from ${e.branch} was merged into ${decider.baseRef}, so the story is built.${rowNote}`, { linkedPr: decider.number, mergedInto: into });
  }

  if (best === RANK.reviewReady || best === RANK.inProgress) {
    const status: Status = best === RANK.reviewReady ? 'Review ready' : 'In progress';
    const conflicting = isBacklog || isLegacy;
    if (conflicting) flag('row-contradicts-github');
    const why =
      decider && pullRank(decider) === best
        ? `PR #${decider.number} from ${e.branch} is ${decider.draft ? 'still a draft' : 'open and ready for review'}.`
        : `${e.branch} has build work and no pull request is open from it.`;
    const rowNote = conflicting ? ` The row says "${row}", which disagrees with GitHub; GitHub wins.` : '';
    return finish(status, conflicting ? 'ambiguous' : 'confirmed', why + rowNote, { linkedPr: decider && pullRank(decider) === best ? decider.number : null });
  }

  // Nothing live on GitHub.
  if (isBacklog) return finish('Backlog', 'confirmed', 'The row says Backlog and GitHub shows no build activity: it is parked on purpose.');
  if (isLegacy) {
    flag('legacy-row');
    return finish('Done', 'confirmed', `An old row says "${row}". Nobody writes that word any more, so on ${trunk} it can only mean the build already merged.`);
  }
  const closedNote = closedUnmerged.length ? ` PR #${closedUnmerged[0]!.number} was closed without merging, which does not count.` : '';
  return finish('Ready to build', 'confirmed', `The story is on ${trunk}, not parked, with no build work or live pull request.${closedNote}`);
}
