# Status: approved 2026-12-28
# Epic: none
# Priority: P1
# Size: Small
# Visual: yes
# Security: no (it reads a public file and opens a public GitHub page; no token)
# Labels: needs-approval, visual-change
# Out of scope: editing the priorities in the app; a token that can write; opening or merging a pull request; changing priorities.md
# Sensitive (DEVOPS.md list): none
# Branch: feature/priorities-box-readable off the open release branch (DEVOPS.md)
# Files: src/core/agenthub/priorities.ts, src/core/agenthub/priorities.test.ts, src/ui/PrioritiesPanel.tsx, src/ui/app.css, src/ui/atmosphere/LowerDecks.tsx, src/ui/atmosphere/atmosphere.css
# Merge after: scene-keeps-growing
# From: the owner, 2026-12-28: "we dont need to edit priorites in the dashboard. the link button is a nice idea, but I still want to be able to ready my priorities on the board." Replaces edit-priorities, which needed a token that can write (in git history).
# Why: the box can't be read today. Agent Hub's priorities.md now names each priority in a heading, and the box leaves headings out.
# Checked 2026-12-28 by running parsePriorities (src/core/agenthub/priorities.ts) on Agent Hub's priorities.md: it returns a run of loose bullets with no priority names, mixes in the rules for Claude further down, and finds no date, because the file says "Last updated:".
# Okufre's call (a guess, not the owner's): the priorities are the numbered headings, like "### 1. Agent Hub". Everything under one, up to the next heading, belongs to it. "Operating Principles for Claude" isn't a priority and stays out.
# Okufre's call (a guess): the link opens https://github.com/jmysterio/agent-hub/edit/priorities/priorities.md, the branch the owner edits on. It uses the watched Agent Hub repo's own owner and name. The box shows main, so an edit shows only after its pull request is merged.
# Fits with: priorities-read-right in Agent Hub, which teaches the board sync the same headings.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: I can read my priorities on the dashboard, and open them to edit
  As the person who watches these repositories all day
  I want the priorities box to show each priority by name with its details
  So that I can see what the agents work from, and get to the file in one click

  Scenario: Each priority shows by name
    Given Agent Hub's priorities.md lists priorities as headings like "### 1. Agent Hub"
    When I look at the priorities box in either look
    Then I see each priority's number and name, in the file's order
    And its text and list sit under it
    And nothing from the sections that aren't priorities is mixed in

  Scenario: The date shows
    Given the file says "Last updated: 2026-12-19"
    When I look at the box
    Then it says "Updated 2026-12-19"

  Scenario: The older format still reads
    Given a priorities.md that is a plain numbered list
    When I look at the box
    Then it shows that list as it did before

  Scenario: One click opens the file to edit
    Given the priorities box
    When I click "Edit on GitHub"
    Then my browser opens priorities.md for editing, on Agent Hub's priorities branch
    And a small line says it opens GitHub, like the app's other GitHub links
    And nothing in the app itself can be edited

# Test script
# 1. Each priority shows by name: automated test "Each priority shows by name", on a copy of the file as it was on 2026-12-28, in both looks
# 2. The date shows: automated test "The date shows"
# 3. The older format still reads: automated test "The older format still reads"
# 4. One click opens the file to edit: automated test "One click opens the file to edit" (checks the address). Manual: click it in the installed app -> expect the edit page in the browser.
