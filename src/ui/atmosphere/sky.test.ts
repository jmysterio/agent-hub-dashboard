import { describe, expect, it } from 'vitest';
import type { Status } from '../../core/lifecycle/types';
import { describeChanges, fitRows, skyChanges, tuneMonitors, weatherFor, type SkyView } from './sky';

const view = (stories: [string, Status | null][], over: { repo?: string; synced?: boolean; visible?: boolean; more?: SkyView } = {}): SkyView => {
  const repo = over.repo ?? 'demo/orbit';
  return {
    repos: [...(over.more?.repos ?? []), { id: repo, lastSuccessAt: over.synced === false ? null : '2026-12-23T10:00:00Z' }],
    visibleIds: [...(over.more?.visibleIds ?? []), ...(over.visible === false ? [] : [repo])],
    stories: [...(over.more?.stories ?? []), ...stories.map(([id, status]) => ({ repoId: repo, id, title: id, status }))],
  };
};

describe('weather', () => {
  const at = (things: number) => weatherFor({ things, watching: true, unsynced: 0 }).name;
  it('gets worse as more things need you', () => {
    expect([0, 1, 3, 4, 7, 8, 40].map(at)).toEqual(['Clear', 'Unsettled', 'Unsettled', 'Rain', 'Rain', 'Storm', 'Storm']);
  });
  it('is fog, never clear, while nothing is known', () => {
    expect(weatherFor({ things: 0, watching: true, unsynced: 1 })).toMatchObject({ name: 'Fog', line: 'Waiting for the first sync' });
    expect(weatherFor({ things: 0, watching: false, unsynced: 0 })).toMatchObject({ name: 'Fog', line: 'Nothing watched yet' });
  });
  it('says the count in words', () => {
    expect(weatherFor({ things: 1, watching: true, unsynced: 0 }).line).toBe('1 thing needs you');
    expect(weatherFor({ things: 9, watching: true, unsynced: 2 }).line).toBe('9 things need you');
  });
});

describe('what changed between two syncs', () => {
  it('reports a story that moved, with where it came from', () => {
    expect(skyChanges(view([['a', 'Ready to build'], ['b', 'Done']]), view([['a', 'In progress'], ['b', 'Done']]))).toEqual([
      { kind: 'story', key: 'demo/orbit/a', repoId: 'demo/orbit', title: 'a', from: 'Ready to build', to: 'In progress', isNew: false },
    ]);
  });
  it('reports a new story, and one the app can no longer place', () => {
    const c = skyChanges(view([['a', 'Done']]), view([['a', null], ['b', 'Planning']]));
    expect(c).toMatchObject([{ title: 'a', to: null, isNew: false }, { title: 'b', to: 'Planning', isNew: true }]);
  });
  it('is silent when only the selection changed: a hidden repository coming back is not news', () => {
    const shown = view([['a', 'Done']]);
    const hidden = view([], { visible: false });
    expect(skyChanges(hidden, shown)).toEqual([]);
    expect(skyChanges(shown, hidden)).toEqual([]);
  });
  it('announces an added repository once it has synced, not every story in it', () => {
    const before = view([['a', 'Done']]);
    const added = view([], { repo: 'demo/tide', synced: false, more: before });
    const synced = view([['t1', 'Done'], ['t2', 'Planning']], { repo: 'demo/tide', more: before });
    expect(skyChanges(before, added)).toEqual([]);
    expect(skyChanges(added, synced)).toEqual([{ kind: 'repo', repoId: 'demo/tide' }]);
    expect(skyChanges(before, synced)).toEqual([{ kind: 'repo', repoId: 'demo/tide' }]);
  });
  it('puts it into words, and counts when there are many', () => {
    const one = skyChanges(view([['Rain radar', 'Review ready']]), view([['Rain radar', 'Done']]));
    expect(describeChanges(one)).toBe('Rain radar settled on the sea floor. The orbit monitor changed.');
    const many = skyChanges(view([['a', 'Planning'], ['b', 'Planning'], ['c', 'Planning']]), view([['a', 'Backlog'], ['b', 'Backlog'], ['c', 'Ready to build']]));
    expect(describeChanges(many)).toBe('3 changes. Rain on the garden. c is ready to build.');
    expect(describeChanges([])).toBeNull();
  });
});

describe('monitor pictures', () => {
  const repo = (id: string, done: number, over = {}) => ({ id, done, synced: true, visible: true, ...over });
  const start = tuneMonitors({}, [repo('a/1', 2), repo('a/2', 0), repo('a/3', 5)], 10);

  it('gives every repository a different picture', () => {
    expect(new Set(Object.values(start).map((m) => m.picture)).size).toBe(3);
  });
  it('changes only the monitor of the repository that finished a story', () => {
    const next = tuneMonitors(start, [repo('a/1', 2), repo('a/2', 1), repo('a/3', 5)], 10);
    expect(next['a/2']!.picture).not.toBe(start['a/2']!.picture);
    expect(next['a/1']).toEqual(start['a/1']);
    expect(next['a/3']).toEqual(start['a/3']);
    expect(new Set(Object.values(next).map((m) => m.picture)).size).toBe(3);
  });
  it('hands back the same object when nothing changed, so nothing is saved for no reason', () => {
    expect(tuneMonitors(start, [repo('a/1', 2), repo('a/2', 0), repo('a/3', 5)], 10)).toBe(start);
  });
  it('keeps the picture when a story leaves Done, and does not change again when it returns to the same count plus one', () => {
    const back = tuneMonitors(start, [repo('a/1', 1), repo('a/2', 0), repo('a/3', 5)], 10);
    expect(back['a/1']).toEqual({ picture: start['a/1']!.picture, done: 1 });
  });
  it('shows no picture before the first sync', () => {
    expect(tuneMonitors({}, [repo('a/1', 0, { synced: false })], 10)).toEqual({});
  });
  it('gives a hidden repository a picture but does not guess its count, so showing it again changes nothing', () => {
    const hidden = tuneMonitors({}, [repo('a/1', 0, { visible: false })], 10);
    expect(hidden['a/1']!.done).toBeNull();
    const shown = tuneMonitors(hidden, [repo('a/1', 7)], 10);
    expect(shown['a/1']).toEqual({ picture: hidden['a/1']!.picture, done: 7 });
  });
  it('forgets a removed repository, and still works with more repositories than pictures', () => {
    expect(Object.keys(tuneMonitors(start, [repo('a/1', 2)], 10))).toEqual(['a/1']);
    const many = tuneMonitors({}, Array.from({ length: 14 }, (_, i) => repo(`a/${i}`, 0)), 10);
    const next = tuneMonitors(many, Array.from({ length: 14 }, (_, i) => repo(`a/${i}`, i === 13 ? 1 : 0)), 10);
    expect(next['a/13']!.picture).not.toBe(many['a/13']!.picture);
  });
});

describe('fitting the story lists beside the column', () => {
  it('shows everything when it fits', () => {
    expect(fitRows([4, 1, 5, 3, 2, 3, 1], 26)).toEqual([4, 1, 5, 3, 2, 3, 1]);
  });
  it('trims the longest lists first and leaves room for their "more" line', () => {
    const rows = fitRows([2, 0, 3, 1, 2, 80, 0], 20);
    expect(rows.slice(0, 5)).toEqual([2, 0, 3, 1, 2]);
    expect(rows[5]).toBeLessThan(12);
    expect(rows[5]).toBeGreaterThan(5);
  });
  it('never hides a whole list', () => {
    expect(fitRows([50, 50, 50, 50, 50, 50, 50], 5).every((n) => n >= 1)).toBe(true);
  });
});
