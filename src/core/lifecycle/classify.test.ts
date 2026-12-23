import { describe, expect, it } from 'vitest';
import { baseKind, classifyStory, normalizeRowStatus } from './classify';
import { STATUSES, type FeatureLocation, type PullEvidence, type StoryEvidence } from './types';

const branch = 'feature/export-report';
const base: StoryEvidence = {
  storyId: 'export-report',
  branch,
  featureLocation: 'trunk',
  rowStatus: null,
  branchExists: false,
  branchHasBuildWork: false,
  pulls: [],
};
const pr = (over: Partial<PullEvidence>): PullEvidence => ({
  number: 1,
  state: 'open',
  merged: false,
  draft: false,
  headRef: branch,
  baseRef: 'release/2026-12-23',
  changesOutsideDocs: true,
  ...over,
});

describe('baseKind', () => {
  it('knows trunk, release branches and everything else', () => {
    expect(baseKind('main')).toBe('trunk');
    expect(baseKind('release/2026-12-23')).toBe('release');
    expect(baseKind('release/2026-12-23b')).toBe('release');
    expect(baseKind('release/next')).toBe('other');
    expect(baseKind('feature/x')).toBe('other');
    expect(baseKind('develop', 'develop')).toBe('trunk');
  });
});

describe('normalizeRowStatus', () => {
  it('strips markdown and case', () => {
    expect(normalizeRowStatus('**Backlog**')).toBe('backlog');
    expect(normalizeRowStatus('  `Done` ')).toBe('done');
    expect(normalizeRowStatus('')).toBeNull();
    expect(normalizeRowStatus(null)).toBeNull();
  });
  it('lets a decorated Backlog still park the story', () => {
    expect(classifyStory({ ...base, rowStatus: '**Backlog**' }).status).toBe('Backlog');
  });
});

describe('Agent Hub specifics', () => {
  it('does not treat "In review" as a legacy done word, because it is not a status', () => {
    const c = classifyStory({ ...base, rowStatus: 'In review' });
    expect(c.status).toBe('Ready to build');
  });

  it('shares one status across an epic, because the stories share one branch', () => {
    const shared = { pulls: [pr({ number: 7 })], branchExists: true, branchHasBuildWork: true };
    const a = classifyStory({ ...base, storyId: 'epic-part-1', ...shared });
    const b = classifyStory({ ...base, storyId: 'epic-part-2', ...shared });
    expect(a.status).toBe('Review ready');
    expect(b.status).toBe(a.status);
  });

  it('ignores pull requests from some other story’s branch', () => {
    const c = classifyStory({ ...base, pulls: [pr({ headRef: 'feature/other-story', merged: true, state: 'closed' })] });
    expect(c.status).toBe('Ready to build');
  });

  it('uses the repo trunk name when it is not main', () => {
    const c = classifyStory({ ...base, pulls: [pr({ baseRef: 'master', merged: true, state: 'closed' })] }, { trunk: 'master' });
    expect(c.status).toBe('Done');
    expect(c.mergedInto).toBe('main');
  });

  it('keeps a cleanly merged build confirmed even with a stray wrong-branch pull request', () => {
    const c = classifyStory({
      ...base,
      pulls: [pr({ number: 1, merged: true, state: 'closed' }), pr({ number: 2, baseRef: 'experiment/x', merged: true, state: 'closed' })],
    });
    expect(c.status).toBe('Done');
    expect(c.certainty).toBe('confirmed');
    expect(c.flags).toContain('wrong-base');
  });

  it('keeps unknown honest: a candidate, never a guess in status', () => {
    // The branch has code, but the PR list is unreadable: a hidden merged build would make it Done, so no status.
    const c = classifyStory({ ...base, pulls: null, branchExists: true, branchHasBuildWork: true });
    expect(c.status).toBeNull();
    expect(c.candidate).toBe('In progress');
    const d = classifyStory({ ...base, pulls: [pr({ draft: true, changesOutsideDocs: null })], branchHasBuildWork: false });
    expect(d.status).toBeNull();
    expect(d.candidate).toBe('Ready to build');
  });

  it('says a build merged into a release is Done, even though the release may not be on main', () => {
    const c = classifyStory({ ...base, pulls: [pr({ merged: true, state: 'closed' })] });
    expect(c.status).toBe('Done');
    expect(c.mergedInto).toBe('release');
  });
});

describe('invariants over every combination of evidence', () => {
  const locations: FeatureLocation[] = ['trunk', 'feature-branch', 'open-pr', 'release-branch', 'unknown'];
  const rows = [null, 'Backlog', 'Draft', 'Done', 'In progress'];
  const branchStates: [boolean | null, boolean | null][] = [[false, false], [true, true], [true, false], [null, null]];
  const bases = ['release/2026-12-23', 'main', 'experiment/x'];
  const prKinds: Partial<PullEvidence>[] = [
    { state: 'open' },
    { state: 'open', draft: true },
    { state: 'closed', merged: true },
    { state: 'closed', merged: false },
    { state: 'open', changesOutsideDocs: false },
    { state: 'open', changesOutsideDocs: null },
  ];
  const prSets: (PullEvidence[] | null)[] = [null, []];
  for (const k of prKinds) for (const b of bases) prSets.push([pr({ ...k, baseRef: b })]);
  for (const k1 of prKinds) for (const k2 of prKinds) prSets.push([pr({ ...k1, number: 1 }), pr({ ...k2, number: 2, baseRef: 'main' })]);

  const cases: StoryEvidence[] = [];
  for (const featureLocation of locations)
    for (const rowStatus of rows)
      for (const [branchExists, branchHasBuildWork] of branchStates)
        for (const pulls of prSets) cases.push({ ...base, featureLocation, rowStatus, branchExists, branchHasBuildWork, pulls });

  it(`classifies all ${cases.length} combinations without throwing, always in one of six states or none`, () => {
    for (const evidence of cases) {
      const c = classifyStory(evidence);
      if (c.status !== null) expect(STATUSES).toContain(c.status);
    }
  });

  it('is consistent: no status means unknown, a status never means unknown, and the answer explains itself', () => {
    for (const evidence of cases) {
      const c = classifyStory(evidence);
      expect(c.status === null).toBe(c.certainty === 'unknown');
      expect(c.explanation.length).toBeGreaterThan(10);
      if (c.status === null) expect(c.missing.length).toBeGreaterThan(0);
      if (c.certainty === 'confirmed') expect(c.missing).toEqual([]);
    }
  });

  it('is deterministic', () => {
    for (const evidence of cases.slice(0, 500)) expect(classifyStory(evidence)).toEqual(classifyStory(structuredClone(evidence)));
  });

  it('never calls a story Planning when its file is on trunk, and always does when it is not', () => {
    for (const evidence of cases) {
      const c = classifyStory(evidence);
      if (evidence.featureLocation === 'trunk') expect(c.status).not.toBe('Planning');
      if (['feature-branch', 'open-pr', 'release-branch'].includes(evidence.featureLocation)) expect(c.status).toBe('Planning');
    }
  });
});
