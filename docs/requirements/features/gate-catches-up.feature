# Status: draft
# From issue: #33
# Epic: none
# Priority: P2 (Okufre's call: harmless while the gate only reports, but it has to be fixed before dry run is turned off)
# Size: Medium (Okufre's call: two files copied over, plus a settings check and a trial run)
# Visual: no
# Security: yes (Okufre's call: the release gate decides what may merge)
# Labels: bug, needs-approval, sensitive-change
# Out of scope: turning dry run off (the owner flips it); ci.yml and security.yml, which differ on purpose (pnpm, Tauri); any change to the gate itself, which belongs in Agent Hub
# Sensitive (DEVOPS.md list): yes, CI: the release gate's script and workflow. Waits for the owner's okay.
# Branch: feature/gate-catches-up off the open release branch (DEVOPS.md)
# Files: .github/scripts/release-gate.sh, .github/workflows/release-gate.yml, .github/release-gate.json
# From: https://github.com/jmysterio/agent-hub-dashboard/issues/33, then the owner's yes on 2026-12-31 to filing it in the backlog.
# Why: the gate here can say a check never ran when it passed. Agent Hub fixed that on 2026-12-30, but updates only move the version line, so this repo still runs the old copy.
# Checked on main, 2026-12-31: the old copy still takes the newest run even when it was skipped. Agent Hub's copy leaves skipped runs out. The script is hundreds of lines behind and the workflow has three small differences.
# Okufre's calls (guesses, not the owner's): copy the two files whole from the Agent Hub version named in AGENT-HUB.md instead of patching the one line, so the other fixes come along. Keep this repo's own settings in release-gate.json.
# Look at while building: the new copy may want settings this repo doesn't have, such as skip_marks. Compare with Agent Hub's devops/template/.github/release-gate.json.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: The dashboard's release gate catches up with Agent Hub's
  As the owner of this repo
  I want the release gate here to be the same as Agent Hub's current one
  So that it reads my checks right before I trust it to merge

  Scenario: A passed check counts when a skipped one is newer
    Given a pull request's required check passed
    And GitHub gave the skipped run from its draft days the higher number
    When the release gate checks the pull request
    Then it counts the pass

  Scenario: The gate's files match Agent Hub's
    Given the Agent Hub version named in AGENT-HUB.md
    When I compare the gate's script and workflow with that version's copies
    Then they are the same

  Scenario: This repo's own settings stay
    Given the gate's files were replaced
    When I open .github/release-gate.json
    Then dry run is still on
    And the required checks and the sensitive and visual files are the ones this repo had

# Test script
# 1. Agent Hub's devops/template/.github/scripts/test-release-gate.sh has this case. Run that file against the copied script -> expect every test to pass.
# 2. Compare both files with Agent Hub's at that version -> expect no difference.
# 3. Compare release-gate.json before and after -> expect only added settings. Then mark a draft pull request ready -> expect the gate's comment to say what it would do, and nothing merged.
