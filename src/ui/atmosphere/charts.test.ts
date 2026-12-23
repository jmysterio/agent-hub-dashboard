import { describe, expect, it } from 'vitest';
import type { ReleaseSummary } from '../../core/ops';
import { axisTop, byNearest, releaseState } from './charts';

const rel = (over: Partial<ReleaseSummary>): ReleaseSummary => ({ repoId: 'a/b', latestTag: null, releaseBranches: [], openReleasePulls: [], ...over });
const pull = (over = {}) => ({ number: 1, title: '', draft: false, htmlUrl: '', headRef: 'release/x', baseRef: 'main', ciState: 'passing' as const, ...over });

describe('release blocks', () => {
  it('names the state from the facts', () => {
    expect(releaseState(rel({ openReleasePulls: [pull({ draft: true })] }))).toBe('held');
    expect(releaseState(rel({ openReleasePulls: [pull({ ciState: 'failing' })] }))).toBe('held');
    expect(releaseState(rel({ openReleasePulls: [pull()], releaseBranches: ['release/x'] }))).toBe('waiting');
    expect(releaseState(rel({ releaseBranches: ['release/x'], latestTag: 'v1' }))).toBe('open');
    expect(releaseState(rel({ latestTag: 'v1' }))).toBe('tagged');
    expect(releaseState(rel({}))).toBe('none');
  });
  it('stands the one that needs attention nearest', () => {
    const order = [rel({ repoId: 'a/none' }), rel({ repoId: 'a/tag', latestTag: 'v1' }), rel({ repoId: 'a/held', openReleasePulls: [pull({ draft: true })] })].sort(byNearest).map((r) => r.repoId);
    expect(order).toEqual(['a/held', 'a/tag', 'a/none']);
  });
});

describe('pipeline axis', () => {
  it('picks a round top that holds the longest run', () => {
    expect([0, 3, 6, 6.5, 12, 41, 700].map(axisTop)).toEqual([3, 3, 6, 9, 15, 60, 720]);
  });
});
