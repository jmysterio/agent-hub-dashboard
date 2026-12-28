import type { RepoId, Repository } from '../model';
import { compareVersions } from './parse';

export type HubVersionState = 'behind' | 'newest' | 'hub' | 'unknown' | 'not-following';

export interface HubVersion {
  repoId: RepoId;
  state: HubVersionState;
  /** The version in words, for one line in a list. */
  text: string;
}

type Bits = Pick<Repository, 'id' | 'agentHubRole' | 'agentHubVersion' | 'adoptionState' | 'lastSuccessAt'>;

/**
 * Which Agent Hub version each shown repo names, and whether a newer one is out. Repos that are behind come first.
 * It compares with the hub as it is stored now, not as it was when the repo last synced, so a new hub version shows for every repo at once.
 */
export function hubVersions(repos: Bits[], visibleIds: RepoId[]): HubVersion[] {
  const newest = repos.find((r) => r.agentHubRole === 'hub')?.agentHubVersion ?? null;
  const rows = repos.filter((r) => visibleIds.includes(r.id)).map((r) => ({ repoId: r.id, ...describe(r, newest) }));
  return [...rows.filter((r) => r.state === 'behind'), ...rows.filter((r) => r.state !== 'behind')];
}

function describe(r: Bits, newest: string | null): Omit<HubVersion, 'repoId'> {
  const mine = r.agentHubVersion;
  if (!r.lastSuccessAt) return { state: 'unknown', text: 'Waiting for its first sync' };
  if (r.agentHubRole === 'hub') return { state: mine ? 'hub' : 'unknown', text: `Agent Hub itself, ${mine ?? 'version not known'}` };
  if (r.adoptionState === 'not-adopted') return { state: 'not-following', text: 'Doesn’t follow Agent Hub' };
  if (!mine) return { state: 'unknown', text: 'Version not known' };
  const order = newest ? compareVersions(mine, newest) : null;
  if (order === null) return { state: 'unknown', text: `${mine}, can’t tell if a newer one is out` };
  return order < 0 ? { state: 'behind', text: `${mine}, ${newest} is out` } : { state: 'newest', text: `${mine}, newest` };
}
