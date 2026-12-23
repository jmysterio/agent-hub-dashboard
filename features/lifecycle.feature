Feature: Story lifecycle classification
  NEON//OPS never trusts a hand-set status. It reads where a story lives and what GitHub says,
  then puts the story in exactly one of six Agent Hub states, or says honestly that it cannot.
  The rules come from Agent Hub's AGILE-PROCESS.md (section 3) and agents/project-manager.md ("Story status").

  Background:
    Given a repository whose trunk branch is "main"
    And a story whose branch is "feature/export-report"

  # ---------------------------------------------------------------- Planning

  Scenario Outline: An unapproved story is in Planning
    Given the story file is <place>
    Then the status is "Planning"
    And the certainty is "confirmed"

    Examples:
      | place                                             |
      | on a feature branch only                          |
      | in an open pull request only                      |
      | on a release branch waiting for release review    |

  Scenario: Nobody can tell where the story file lives
    Given the story file location could not be read
    Then there is no status
    And the certainty is "unknown"
    And the missing evidence mentions "where the story file lives"

  # ----------------------------------------------------- Ready to build, Backlog

  Scenario: An approved story merged into main is Ready to build
    Given the story file is on main
    And the story row has no status word
    And the story branch does not exist
    And the story branch has no pull requests
    Then the status is "Ready to build"
    And the certainty is "confirmed"

  Scenario: A word that means nothing on its own does not change anything
    Given the story file is on main
    And the story row says "Draft"
    And the story branch does not exist
    And the story branch has no pull requests
    Then the status is "Ready to build"
    And the certainty is "confirmed"

  Scenario: A story intentionally parked is in Backlog
    Given the story file is on main
    And the story row says "Backlog"
    And the story branch does not exist
    And the story branch has no pull requests
    Then the status is "Backlog"
    And the certainty is "confirmed"

  Scenario: Backlog is only believed once a hidden build is ruled out
    Given the story file is on main
    And the story row says "Backlog"
    And the story branch does not exist
    And the pull request list could not be read
    Then the status is "Backlog"
    And the certainty is "ambiguous"
    And the missing evidence mentions "pull requests"

  # ------------------------------------------------------------- In progress

  Scenario: A story with an active feature branch is In progress
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And the story branch has no pull requests
    Then the status is "In progress"
    And the certainty is "confirmed"

  Scenario: A leftover story-writing branch is not build work
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with only docs changes
    And the story branch has no pull requests
    Then the status is "Ready to build"
    And the certainty is "confirmed"

  Scenario: A draft pull request is still In progress
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And an open draft pull request #12 into "release/2026-12-23" with code changes
    Then the status is "In progress"
    And the certainty is "confirmed"
    And the linked pull request is #12

  # ------------------------------------------------------------ Review ready

  Scenario: A story with an open pull request is Review ready
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And an open pull request #12 into "release/2026-12-23" with code changes
    Then the status is "Review ready"
    And the certainty is "confirmed"
    And the linked pull request is #12

  Scenario: A pull request that only edits docs never counts
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with only docs changes
    And an open pull request #12 into "release/2026-12-23" with docs-only changes
    Then the status is "Ready to build"
    And the certainty is "confirmed"

  # -------------------------------------------------------------------- Done

  Scenario: A feature pull request merged into its release branch is Done
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And a merged pull request #12 into "release/2026-12-23" with code changes
    Then the status is "Done"
    And the certainty is "confirmed"
    And the build was merged into a "release" branch
    And the linked pull request is #12

  Scenario: A pull request merged straight into main is Done
    Given the story file is on main
    And the story row has no status word
    And the story branch does not exist
    And a merged pull request #12 into "main" with code changes
    Then the status is "Done"
    And the certainty is "confirmed"
    And the build was merged into a "main" branch

  Scenario: A merged build is Done whatever the row says
    Given the story file is on main
    And the story row says "Backlog"
    And the story branch does not exist
    And a merged pull request #12 into "release/2026-12-23" with code changes
    Then the status is "Done"
    And the certainty is "confirmed"

  Scenario Outline: An old row that says it was built counts as Done
    Given the story file is on main
    And the story row says "<word>"
    And the story branch does not exist
    And the story branch has no pull requests
    Then the status is "Done"
    And the certainty is "confirmed"
    And the flags include "legacy-row"

    Examples:
      | word          |
      | Done          |
      | In progress   |
      | Building      |
      | Review ready  |

  # ------------------------------------------------------- Wrong-branch merge

  Scenario: A pull request merged into the wrong branch is not a build
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And a merged pull request #12 into "experiment/sandbox" with code changes
    Then the status is "In progress"
    And the certainty is "ambiguous"
    And the flags include "wrong-base"
    And the explanation mentions "#12"

  Scenario: A wrong-branch merge with nothing else to go on
    Given the story file is on main
    And the story row has no status word
    And the story branch does not exist
    And a merged pull request #12 into "experiment/sandbox" with code changes
    Then the status is "Ready to build"
    And the certainty is "ambiguous"
    And the flags include "wrong-base"

  # ------------------------------------------------------ Missing evidence

  Scenario: The pull request list could not be read
    Given the story file is on main
    And the story row has no status word
    And the story branch does not exist
    And the pull request list could not be read
    Then there is no status
    And the certainty is "unknown"
    And the missing evidence mentions "pull requests"

  Scenario: The branch could not be checked
    Given the story file is on main
    And the story row has no status word
    And the story branch could not be checked
    And the story branch has no pull requests
    Then there is no status
    And the certainty is "unknown"
    And the missing evidence mentions "story branch"

  Scenario: A pull request whose files could not be read might be the build
    Given the story file is on main
    And the story row has no status word
    And the story branch does not exist
    And an open pull request #12 into "release/2026-12-23" whose files could not be read
    Then there is no status
    And the certainty is "unknown"
    And the missing evidence mentions "files of pull request #12"

  Scenario: A missing detail that cannot change the answer is ignored
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And a merged pull request #12 into "release/2026-12-23" with code changes
    And an open draft pull request #13 into "release/2026-12-23" whose files could not be read
    Then the status is "Done"
    And the certainty is "confirmed"

  # ---------------------------------------------------- Conflicting evidence

  Scenario: Backlog row but an open pull request
    Given the story file is on main
    And the story row says "Backlog"
    And the story branch exists with code changes
    And an open pull request #12 into "release/2026-12-23" with code changes
    Then the status is "Review ready"
    And the certainty is "ambiguous"
    And the flags include "row-contradicts-github"

  Scenario: Backlog row but the branch has build work
    Given the story file is on main
    And the story row says "Backlog"
    And the story branch exists with code changes
    And the story branch has no pull requests
    Then the status is "In progress"
    And the certainty is "ambiguous"
    And the flags include "row-contradicts-github"

  Scenario: An old Done row but an open pull request
    Given the story file is on main
    And the story row says "Done"
    And the story branch exists with code changes
    And an open pull request #12 into "release/2026-12-23" with code changes
    Then the status is "Review ready"
    And the certainty is "ambiguous"
    And the flags include "row-contradicts-github"

  # ------------------------------------------------------ Closed, not merged

  Scenario: A closed pull request that was not merged does not count
    Given the story file is on main
    And the story row has no status word
    And the story branch does not exist
    And a closed pull request #12 into "release/2026-12-23" that was not merged, with code changes
    Then the status is "Ready to build"
    And the certainty is "confirmed"
    And the flags include "closed-unmerged"

  Scenario: A closed pull request on a parked story leaves it in Backlog
    Given the story file is on main
    And the story row says "Backlog"
    And the story branch does not exist
    And a closed pull request #12 into "release/2026-12-23" that was not merged, with code changes
    Then the status is "Backlog"
    And the certainty is "confirmed"

  Scenario: A new pull request after a closed one is judged on its own
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And a closed pull request #12 into "release/2026-12-23" that was not merged, with code changes
    And an open pull request #14 into "release/2026-12-23" with code changes
    Then the status is "Review ready"
    And the certainty is "confirmed"
    And the linked pull request is #14

  # ------------------------------------------------------------ Many pull requests

  Scenario: Two live pull requests for one story pick the strongest and say so
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And an open draft pull request #12 into "release/2026-12-23" with code changes
    And an open pull request #14 into "release/2026-12-23" with code changes
    Then the status is "Review ready"
    And the certainty is "ambiguous"
    And the flags include "multiple-build-prs"
    And the linked pull request is #14

  Scenario: A merged pull request outranks an open follow-up
    Given the story file is on main
    And the story row has no status word
    And the story branch exists with code changes
    And a merged pull request #12 into "release/2026-12-23" with code changes
    And an open pull request #14 into "release/2026-12-23" with code changes
    Then the status is "Done"
    And the certainty is "ambiguous"
    And the flags include "multiple-build-prs"
    And the linked pull request is #12
