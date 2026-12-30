import type { Certainty, Flag, FeatureLocation, Status } from './lifecycle/types';

/** The lower-cased "owner/name". Every record carries it, so repositories can coexist. */
export type RepoId = string;

export type AdoptionState = 'current' | 'behind' | 'differs-unconfirmed' | 'not-adopted' | 'unknown';
export type AgentHubRole = 'hub' | 'adopter' | 'none';

export interface Repository {
  id: RepoId;
  owner: string;
  name: string;
  fullName: string;
  defaultBranch: string | null;
  trunk: string | null;
  htmlUrl: string;
  private: boolean;
  registeredAt: string;
  lastSuccessAt: string | null;
  agentHubRole: AgentHubRole;
  agentHubVersion: string | null;
  adoptionState: AdoptionState;
  adoptionDetail: string | null;
}

export type Priority = 'urgent' | 'normal';
export type RoleInCharge = 'Okufre (Solution Architect)' | 'Marie (Design)' | 'Jesse (Developer)' | 'Hyma (QA)' | 'Justin (Release Manager)';

export interface Story {
  repoId: RepoId;
  id: string;
  title: string;
  epic: string | null;
  filePath: string;
  htmlUrl: string | null;
  branch: string;
  rowStatus: string | null;
  featureLocation: FeatureLocation;
  status: Status | null;
  certainty: Certainty;
  explanation: string;
  evidence: string[];
  missing: string[];
  flags: Flag[];
  linkedPr: number | null;
  mergedInto: 'release' | 'main' | null;
  candidate: Status | null;
  labels: string[];
  priority: Priority;
  /** Which agent the Agent Hub process makes responsible for the story's current state. Derived from status, not from an event log. */
  roleInCharge: RoleInCharge | null;
  blocked: boolean;
  blockedReason: string | null;
  needsApproval: boolean;
  mergeAfter: string | null;
  updatedAt: string | null;
}

export type ReviewState = 'none' | 'approved' | 'changes-requested';
export type CiState = 'none' | 'passing' | 'failing' | 'pending';
export type PrKind = 'build' | 'story' | 'release' | 'agent-hub-update' | 'other';

export interface PullRequest {
  repoId: RepoId;
  number: number;
  title: string;
  state: 'open' | 'closed';
  draft: boolean;
  merged: boolean;
  author: string | null;
  headRef: string;
  baseRef: string;
  labels: string[];
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  mergedAt: string | null;
  storyId: string | null;
  kind: PrKind;
  reviewState: ReviewState;
  ciState: CiState;
  qaState: 'pass' | 'fail' | 'stale' | 'none';
  retryCap: boolean;
  files: string[] | null;
}

export interface Issue {
  repoId: RepoId;
  number: number;
  title: string;
  author: string | null;
  labels: string[];
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
}

/** How many of a repository's newest workflow runs are loaded. */
export const RUNS_LOADED = 50;

export interface WorkflowRun {
  repoId: RepoId;
  id: number;
  name: string;
  headBranch: string | null;
  headSha: string | null;
  event: string | null;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface BranchInfo {
  repoId: RepoId;
  name: string;
  sha: string | null;
  kind: 'trunk' | 'release' | 'feature' | 'other';
  aheadBy: number | null;
  changedFiles: string[] | null;
}

export interface ReleaseInfo {
  repoId: RepoId;
  name: string;
  kind: 'tag' | 'release-branch';
  sha: string | null;
  observedAt: string;
}

export type { AgentDefinition } from './agenthub/parse';

export interface AppEvent {
  repoId: RepoId | null;
  occurredAt: string;
  kind: 'story-moved' | 'story-new' | 'pr-opened' | 'pr-merged' | 'pr-closed' | 'ci-failed' | 'sync-ok' | 'sync-failed' | 'repo-added';
  subjectType: 'story' | 'pull-request' | 'workflow' | 'repository' | null;
  subjectId: string | null;
  summary: string;
  detail: Record<string, unknown>;
}

/** Everything one sync of one repository learned. A null section means it could not be read, so the stored copy stays. */
export interface RepoSnapshot {
  repo: Omit<Repository, 'registeredAt' | 'lastSuccessAt'>;
  stories: Story[];
  pulls: PullRequest[];
  issues: Issue[] | null;
  runs: WorkflowRun[] | null;
  branches: BranchInfo[];
  releases: ReleaseInfo[] | null;
  agents: import('./agenthub/parse').AgentDefinition[] | null;
  /** The hub's priorities.md, '' when it has none. Null on any other repo, or when it could not be read. */
  priorities: string | null;
  warnings: string[];
  /** Set on the Agent Hub repo only: what every other repo's adoption check compares against. */
  hub: { latestTag: string | null; adopters: string[] | null } | null;
}
