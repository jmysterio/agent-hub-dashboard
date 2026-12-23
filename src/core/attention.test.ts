import { describe, expect, it } from 'vitest';
import { groupAttention, type AttentionItem } from './attention';

const item = (over: Partial<AttentionItem>): AttentionItem => ({ id: 'x', repoId: 'a/b', kind: 'approval', title: '#1 A pull request', reason: 'Needs you.', state: '', storyId: null, prNumber: null, issueNumber: null, htmlUrl: '', lastActivity: null, urgent: false, ...over });
const stories = [{ repoId: 'a/b', id: 'decay', title: 'Orbit decay alerts' }];

describe('grouping attention by the thing it is about', () => {
  it('turns three reasons about one story into one thing, named after the story', () => {
    const things = groupAttention([
      item({ id: '1', kind: 'approval', storyId: 'decay', prNumber: 21, htmlUrl: 'https://github.com/a/b/pull/21', lastActivity: '2026-12-23T07:00:00Z' }),
      item({ id: '2', kind: 'qa-failed', storyId: 'decay', prNumber: 21, lastActivity: '2026-12-23T08:00:00Z', urgent: true }),
      item({ id: '3', kind: 'ci-failed', storyId: 'decay', prNumber: 21 }),
    ], stories);
    expect(things).toHaveLength(1);
    expect(things[0]).toMatchObject({ title: 'Orbit decay alerts', storyId: 'decay', kind: 'approval', htmlUrl: 'https://github.com/a/b/pull/21', lastActivity: '2026-12-23T08:00:00Z', urgent: true });
    expect(things[0]!.items.map((i) => i.id)).toEqual(['1', '2', '3']);
  });

  it('groups by pull request when there is no story, and keeps the order it was given', () => {
    const things = groupAttention([
      item({ id: '1', kind: 'release-approval', title: '#26 Release', prNumber: 26 }),
      item({ id: '2', kind: 'decision', title: '#30 Which source?', issueNumber: 30 }),
      item({ id: '3', kind: 'ci-failed', title: '#26 Release', prNumber: 26 }),
      item({ id: '4', kind: 'ci-failed', title: 'CI on main' }),
      item({ id: '5', kind: 'ci-failed', title: 'Lint on main' }),
    ], stories);
    expect(things.map((t) => t.title)).toEqual(['#26 Release', '#30 Which source?', 'CI on main', 'Lint on main']);
    expect(things[0]!.items).toHaveLength(2);
  });

  it('never merges the same number from two repositories', () => {
    expect(groupAttention([item({ id: '1', prNumber: 8 }), item({ id: '2', prNumber: 8, repoId: 'c/d' })], stories)).toHaveLength(2);
  });
});
