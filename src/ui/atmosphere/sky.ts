import type { Monitor } from '../../app/runtime';
import type { Dashboard } from '../../core/dashboard';
import { STATUSES, type Status } from '../../core/lifecycle/types';
import type { Repository, Story } from '../../core/model';
import { repoName } from '../format';

/**
 * What the Atmosphere look makes of the data: the weather, what moved since the last sync, and which monitor changes its picture.
 * No React, no canvas, and no opinion about a story's status: that comes from the lifecycle engine.
 */

// ------------------------------------------------------------------ weather

export interface Weather {
  name: 'Clear' | 'Unsettled' | 'Rain' | 'Storm' | 'Fog';
  /** 0 to 1, how dark and rough the column is. */
  storm: number;
  /** The fact behind it, in words. */
  line: string;
}

/** Follows one number: how many things need you. Fog means nothing is known yet, so it never says "Clear" too early. */
export function weatherFor({ things, watching, unsynced }: { things: number; watching: boolean; unsynced: number }): Weather {
  if (!watching) return { name: 'Fog', storm: 0.15, line: 'Nothing watched yet' };
  if (things === 0 && unsynced > 0) return { name: 'Fog', storm: 0.15, line: 'Waiting for the first sync' };
  if (things === 0) return { name: 'Clear', storm: 0, line: 'Nothing needs you' };
  const line = things === 1 ? '1 thing needs you' : `${things} things need you`;
  if (things < 4) return { name: 'Unsettled', storm: 0.3, line };
  if (things < 8) return { name: 'Rain', storm: 0.52, line };
  return { name: 'Storm', storm: 0.72, line };
}

// ------------------------------------------------------------------ changes between two syncs

export type SkyChange =
  | { kind: 'story'; key: string; repoId: string; title: string; from: Status | null; /** Null: the app can no longer place it. */ to: Status | null; isNew: boolean }
  | { kind: 'repo'; repoId: string };

/** The parts of the dashboard this needs, so tests can stay small. */
export interface SkyView {
  repos: Pick<Repository, 'id' | 'lastSuccessAt'>[];
  visibleIds: string[];
  stories: Pick<Story, 'repoId' | 'id' | 'title' | 'status'>[];
}

export const storyKey = (s: Pick<Story, 'repoId' | 'id'>): string => `${s.repoId}/${s.id}`;

/** Compares only repositories that were on screen, and synced, both times. Changing the selection is not news, and a first sync is one event, not fifty. */
export function skyChanges(prev: SkyView, next: SkyView): SkyChange[] {
  const synced = (v: SkyView) => new Set(v.repos.filter((r) => r.lastSuccessAt).map((r) => r.id));
  const [before, after] = [synced(prev), synced(next)];
  const comparable = new Set(next.visibleIds.filter((id) => prev.visibleIds.includes(id) && before.has(id) && after.has(id)));
  const old = new Map(prev.stories.map((s) => [storyKey(s), s]));
  const out: SkyChange[] = [];
  for (const s of next.stories) {
    if (!comparable.has(s.repoId)) continue;
    const was = old.get(storyKey(s));
    if (was && was.status === s.status) continue;
    out.push({ kind: 'story', key: storyKey(s), repoId: s.repoId, title: s.title, from: was?.status ?? null, to: s.status, isNew: !was });
  }
  for (const id of after) if (!before.has(id)) out.push({ kind: 'repo', repoId: id });
  return out;
}

function describe(c: SkyChange): string {
  if (c.kind === 'repo') return `${repoName(c.repoId)} is on the air.`;
  switch (c.to) {
    case 'Planning': return c.isNew ? `New cloud. ${c.title} was written.` : `Back to the clouds. ${c.title} is being planned again.`;
    case 'Backlog': return `Fog. ${c.title} is parked.`;
    case 'Ready to build': return `Rain on the garden. ${c.title} is ready to build.`;
    case 'In progress': return `Lightning. Work started on ${c.title}.`;
    case 'Review ready': return `Swell. ${c.title} surfaced for review.`;
    case 'Done': return `${c.title} settled on the sea floor. The ${repoName(c.repoId)} monitor changed.`;
    case null: return `${c.title} dropped out of sight. The app can't place it.`;
  }
}

/** One line for everything that just happened. With several changes it counts them and names the one furthest along. */
export function describeChanges(changes: SkyChange[]): string | null {
  if (changes.length === 0) return null;
  const rank = (c: SkyChange) => (c.kind === 'repo' ? STATUSES.length : c.to ? STATUSES.indexOf(c.to) : -1);
  const top = changes.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  return changes.length === 1 ? describe(top) : `${changes.length} changes. ${describe(top)}`;
}

// ------------------------------------------------------------------ monitors

export interface MonitorInput {
  id: string;
  synced: boolean;
  /** On screen now. A hidden repository's stories are not loaded, so its count means nothing. */
  visible: boolean;
  done: number;
}

export function monitorInputs(dash: Dashboard): MonitorInput[] {
  return dash.repos.map((r) => ({
    id: r.id,
    synced: !!r.lastSuccessAt,
    visible: dash.visibleIds.includes(r.id),
    done: dash.stories.filter((s) => s.repoId === r.id && s.status === 'Done').length,
  }));
}

const slot = (text: string): number => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Decides each repository's picture. It changes when that repository finishes a story, even one finished while the app was closed,
 * and never because of another repository. No two share a picture until there are more repositories than pictures.
 */
export function tuneMonitors(saved: Record<string, Monitor>, repos: MonitorInput[], pictures: number): Record<string, Monitor> {
  const next: Record<string, Monitor> = {};
  for (const r of repos) if (saved[r.id]) next[r.id] = saved[r.id]!;
  const pick = (start: number, own?: number): number => {
    const taken = new Set(Object.values(next).map((m) => m.picture));
    for (let i = 0; i < pictures; i++) if (!taken.has((start + i) % pictures)) return (start + i) % pictures;
    return start % pictures === own ? (start + 1) % pictures : start % pictures;
  };
  for (const r of repos) {
    if (!r.synced) continue;
    const was = next[r.id];
    const done = r.visible ? r.done : (was?.done ?? null);
    if (!was) next[r.id] = { picture: pick(slot(r.id)), done };
    else if (r.visible && was.done !== null && r.done > was.done) next[r.id] = { picture: pick(was.picture + 1, was.picture), done };
    else if (was.done !== done) next[r.id] = { picture: was.picture, done };
  }
  const ids = Object.keys(next);
  return ids.length === Object.keys(saved).length && ids.every((id) => next[id] === saved[id]) ? saved : next;
}

// ------------------------------------------------------------------ list space

/** How many names each layer may show so the lists fit beside the column. A trimmed list also needs a row for its "more" button. A list that has names never shows none. */
export function fitRows(counts: number[], budget: number): number[] {
  const rows = (cap: number) => counts.reduce((sum, n) => sum + (n <= cap ? n : cap + 1), 0);
  let cap = Math.max(1, ...counts);
  while (cap > 1 && rows(cap) > budget) cap--;
  return counts.map((n) => Math.min(n, cap));
}
