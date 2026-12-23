/**
 * Story lifecycle types.
 * Rules: Agent Hub AGILE-PROCESS.md section 3 and agents/project-manager.md, "Story status".
 * There are exactly six states. There is no "In review", and no seventh column for the unsure:
 * a story the engine cannot place has `status: null` and goes to the Unclassified tray.
 */
export const STATUSES = ['Planning', 'Backlog', 'Ready to build', 'In progress', 'Review ready', 'Done'] as const;
export type Status = (typeof STATUSES)[number];

/** confirmed: every fact the rule needs is present. ambiguous: placed, but the evidence conflicts or is incomplete. unknown: not placed. */
export type Certainty = 'confirmed' | 'ambiguous' | 'unknown';

/** Where the story's `.feature` file was found. `trunk` is `main`, or the newest release branch when a repo has no `main` yet. */
export type FeatureLocation = 'trunk' | 'feature-branch' | 'open-pr' | 'release-branch' | 'unknown';

export type BaseKind = 'trunk' | 'release' | 'other';

export interface PullEvidence {
  number: number;
  state: 'open' | 'closed';
  merged: boolean;
  draft: boolean;
  /** The pull request's head branch. */
  headRef: string;
  /** The branch it targets. */
  baseRef: string;
  /** Does it change a file outside docs/requirements/? null means its file list could not be read. */
  changesOutsideDocs: boolean | null;
}

export interface StoryEvidence {
  /** The `.feature` file name without the extension. */
  storyId: string;
  /** The story's branch: its `# Branch:` line, or `feature/<storyId>`. */
  branch: string;
  featureLocation: FeatureLocation;
  /** The raw Status word from the stories.md row, or null when the row has none (or there is no row). */
  rowStatus: string | null;
  /** null: could not be checked. */
  branchExists: boolean | null;
  /** Changes a file outside docs/requirements/, or edits the story's own .feature file. null: could not be checked. */
  branchHasBuildWork: boolean | null;
  /** Pull requests whose head is the story's branch. null: the list could not be read. */
  pulls: PullEvidence[] | null;
}

export type Flag =
  | 'legacy-row' //            an old row says In progress/Building/Review ready/Done: counted as Done
  | 'row-contradicts-github' // the row says Backlog or an old status, GitHub shows build activity
  | 'closed-unmerged' //       a build pull request was closed without merging
  | 'wrong-base' //            a pull request from the story's branch targets neither a release branch nor main
  | 'multiple-build-prs'; //   more than one live build pull request

export interface Classification {
  status: Status | null;
  certainty: Certainty;
  /** One or two plain sentences saying why. */
  explanation: string;
  /** The facts the answer rests on. */
  evidence: string[];
  /** Facts that were not available, in plain words. Empty when nothing is missing. */
  missing: string[];
  flags: Flag[];
  /** The pull request that decided the status, if one did. */
  linkedPr: number | null;
  /** For Done: whether the build went into a release branch or straight into main. */
  mergedInto: 'release' | 'main' | null;
  /** When status is null: the state it would be if the missing evidence turns out not to matter. */
  candidate: Status | null;
}

export interface ClassifyOptions {
  /** The repo's trunk branch. Default `main`. */
  trunk?: string;
}
