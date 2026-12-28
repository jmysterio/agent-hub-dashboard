# Status: draft
# Epic: none
# Priority: P3
# Size: Large
# Visual: yes
# Security: yes (it needs a GitHub token that can write, and it opens a branch and a pull request in Agent Hub)
# Labels: needs-approval, visual-change, sensitive-change
# Out of scope: merging the pull request (that stays mine), editing any other file
# Sensitive (DEVOPS.md list): yes: a GitHub token that can write, kept in the token code in src-tauri/
# Branch: feature/edit-priorities off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src-tauri/src/github.rs, src-tauri/src/credentials.rs, src/core/agenthub/*, src/ui/PrioritiesPanel.tsx, src/ui/atmosphere/LowerDecks.tsx
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: changing priorities today means editing the file on GitHub; doing it where I read them is faster.
# Marie's design notes: an Edit button beside the box's title; while editing, the text becomes a plain editor and the button reads "Open pull request".
# Fits with: priorities-in-activity (build that one first) and the priorities hotfix lane idea in Agent Hub.
# Security review: Vera reviews it (the write token and pushing). Hyma checks it after her.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Owner's call, 2026-12-28: "let me work through dashboard bugs before we start on these ones but keep them in back log."
# Open question before it's ready: since 2026-12-28 Agent Hub's CI lets only the owner's `priorities` branch change priorities.md on main, so the new branch in "Edit and send" would be refused. Should the button use that branch?
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Edit my priorities from the dashboard
  As the person who watches these repositories all day
  I want to edit the priorities in the activity box, and a button that opens a fix branch and pull request into main for me to merge
  So that changing my priorities takes seconds

  Scenario: Edit and send
    Given the priorities show in the activity box
    When I edit a line and press the button
    Then a new branch with only priorities.md changed is pushed to Agent Hub
    And a pull request from it into main opens, and the box shows its link

  Scenario: Nothing merges by itself
    Given that pull request is open
    When nobody merges it
    Then main is unchanged

  Scenario: No token, no button
    Given the app has no GitHub token that can write
    When I open the activity box
    Then I can't edit, and it says a token that can write is needed

  Scenario: A stranger can't use it
    Given someone else's machine without my token
    When they open the app
    Then they can't push or open anything in my repos

# Test script
# 1. Edit and send: automated test "Edit and send" (stand-in GitHub)
# 2. Nothing merges by itself: automated test "Nothing merges by itself"
# 3. No token, no button: automated test "No token, no button"
# 4. A stranger can't use it: automated test "A stranger can't use it"
