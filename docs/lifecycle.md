# Story lifecycle: how NEON//OPS classifies a story

One pure function decides: `classifyStory(evidence, { trunk })` in `src/core/lifecycle/classify.ts`.
It reads facts it is given and fetches nothing. The Kanban board, the Attention panel and the tests all use it.
Nothing in the UI sets a status by hand.

Executable specification: `features/lifecycle.feature` (34 scenarios). Run `pnpm test:features`.
Extra unit and invariant tests: `src/core/lifecycle/classify.test.ts`.

## Where the rules come from

Agent Hub `main`, read on 2026-12-23: `AGILE-PROCESS.md` section 3 and `agents/project-manager.md`, "Story status".

### Where this differs from the product spec (`docs/spec.md`, section 5.4 B)

The spec said to verify its short descriptions against the real Agent Hub files. They differ in three places. **The Agent Hub files win.**

| Topic | Spec's short version | Agent Hub (used here) |
| --- | --- | --- |
| In progress | "Work is represented by an active feature branch" | The branch has *build work* (a change outside `docs/requirements/`, or an edit to the story's own `.feature` file), and no pull request is open from it, or only a draft. A leftover story-writing branch does not count. |
| Review ready | "A pull request exists for the feature" | A *build* pull request from the story's branch is open and **not a draft**. A docs-only pull request never counts. |
| Done | "Merged into its release branch" | Merged into a release branch **or `main`**. The release itself may not be on `main` yet; the result says which (`mergedInto`). |

## The six states

| Status | Rule |
| --- | --- |
| Planning | The `.feature` file is not on `main`: on a feature branch, in an open pull request, or on a release branch awaiting release review. |
| Backlog | On `main`, and the stories.md row says `Backlog`. The one hand-set word. |
| Ready to build | On `main`, row is not `Backlog`, and none of In progress, Review ready or Done holds. |
| In progress | The story's branch has build work and no pull request from it is open, or only a draft. |
| Review ready | A build pull request from the story's branch is open and not a draft. |
| Done | A build pull request from the story's branch is merged into a release branch or `main`. |

There is no seventh state. A story the engine cannot place gets `status: null` and appears in the **Unclassified** tray.

Definitions the engine uses:

- **Story's branch:** the `# Branch:` line, else `feature/<feature-file-name>`. Epic stories share a branch, so they share a status.
- **Build pull request:** from the story's branch, into a release branch (`release/YYYY-MM-DD` plus an optional letter) or the trunk, and it changes a file outside `docs/requirements/`.
- **Trunk:** `main`, or the newest release branch if the repo has no `main` yet. The caller resolves this and passes it in.

## What the engine returns

```ts
{
  status: Status | null,            // one of the six, or null
  certainty: 'confirmed' | 'ambiguous' | 'unknown',
  explanation: string,              // plain sentences
  evidence: string[],               // facts used
  missing: string[],                // facts that were not available AND could change the answer
  flags: Flag[],                    // machine-readable cautions
  linkedPr: number | null,          // the pull request that decided it
  mergedInto: 'release' | 'main' | null,
  candidate: Status | null          // when status is null: the likely answer if the missing fact does not matter
}
```

- `confirmed`: every fact the rule needs is present and nothing conflicts.
- `ambiguous`: placed, but the evidence conflicts or is incomplete. The card is shown with a caution.
- `unknown`: not placed. Goes to Unclassified. `missing` says what to fetch.

A missing fact is only listed in `missing` when it could change the answer. A merged build already makes the story Done, so an unreadable file list on some other pull request is a note in `evidence`, not a gap.

## Decisions where the rules are silent

Agent Hub's table has overlaps. These are the calls this engine makes, each covered by a scenario.

| Situation | Result | Why |
| --- | --- | --- |
| Merged build, row says `Backlog` | **Done**, confirmed | Agent Hub: a merged build "is Done and never handed again, whatever its row says". |
| Open or draft build pull request, or build work on the branch, row says `Backlog` | The GitHub state, **ambiguous**, flag `row-contradicts-github` | Both rules can be true. GitHub is observable, the row is a hand-set word, so GitHub wins and the card says so. |
| Old row says `In progress`, `Building`, `Review ready` or `Done` (no build evidence) | **Done**, confirmed, flag `legacy-row` | Agent Hub: on `main` these words can only mean the build merged. `In review` is not on that list, so it means nothing. |
| Same old row, but a build pull request is open | The GitHub state, ambiguous | The row is stale. |
| Build pull request closed without merging | **Ready to build**, confirmed, flag `closed-unmerged` | Agent Hub: it "doesn't count". A leftover branch is ignored after a close. A new open pull request is judged on its own. |
| Pull request from the story's branch merged into some other branch | Not a build. Flag `wrong-base`, **ambiguous** | The work may have gone somewhere unintended. Status comes from the remaining evidence. A cleanly merged build elsewhere keeps `confirmed`. |
| Two or more live build pull requests | Strongest wins (merged, then open and ready, then draft; newest number on a tie). Flag `multiple-build-prs`, **ambiguous** | Spec 7.1 asks for an ambiguity flag. |
| Pull request list unreadable | `unknown`, `candidate` set. Row `Backlog` still gives Backlog, but ambiguous | Cannot rule out a hidden merged build. |
| Pull request's file list unreadable | Counts as a *possible* build. `unknown` only if it could outrank what is confirmed | Do not guess. |
| `.feature` file location unreadable | `unknown` | Nothing to classify. |

## What the caller must supply

The lifecycle engine does not fetch. The sync layer (Phase 2) builds `StoryEvidence` from GitHub reads:

| Field | GitHub read |
| --- | --- |
| `featureLocation`, `rowStatus` | `contents/docs/requirements/stories.md` and the features directory, on `main`, the open release branch, and open pull requests |
| `branch` | the `# Branch:` line from `contents/<.feature path>` |
| `pulls` | `pulls?state=open` and `pulls?state=closed` (use `merged_at`), filtered to head = story branch |
| `changesOutsideDocs` | `pulls/<n>/files` |
| `branchExists`, `branchHasBuildWork` | `compare/<release>...<branch>` |
