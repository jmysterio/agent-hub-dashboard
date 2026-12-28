# Status: approved 2026-12-27
# Epic: none
# Priority: P2
# Size: Small
# Visual: yes
# Security: no (wording and looks only)
# Labels: needs-approval, visual-change
# Out of scope: what the links open
# Sensitive (DEVOPS.md list): none
# Branch: feature/clear-link-labels off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/links.tsx, src/ui/PullsPanel.tsx, src/ui/KanbanPanel.tsx, src/ui/AttentionPanel.tsx, src/ui/atmosphere/Stations.tsx
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Also covers: the owner's later ask on the same call, links on the Classic story cards.
# Why: the text links on records and story cards are easy to click by accident, and nothing says they open GitHub.
# Marie's design notes: small muted text under the link with a little arrow-out-of-a-box icon, so it reads as "leaves the app" at a glance. The link itself gets a bigger click area so it isn't hit by accident.
# Design: (Marie, 2026-12-27)
#   Every link is two lines: the link, then a small muted line with an arrow-out-of-a-box icon.
#     PR #21                                  (link colour, 4 px of extra click area all round)
#     [icon] Opens pull request on GitHub     (10.5 px, muted, not clickable)
#   The link names the thing ("PR #21", "Story file"), the line says what happens. No link says "Open on GitHub" twice.
#   Other GitHub links follow the same words: workflow run, repository, token form.
#   In a list row the line starts under the link and may wrap; it never pushes the row's title away.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Every GitHub link says where it goes
  As the person who watches these repositories all day
  I want a small label line under each link, like "Opens pull request on GitHub"
  So that it's obvious what a link is and where it goes before I click it

  Scenario: A link says where it goes
    Given a record with a link to a pull request
    When I look at it
    Then a small line under it says "Opens pull request on GitHub"

  Scenario: Issues say so too
    Given a record with a link to an issue
    When I look at it
    Then the line says "Opens issue on GitHub"

  Scenario: Story cards say where their links go
    Given a story card in the Classic look
    When I look at its links
    Then the pull request link says "Opens the pull request on GitHub"
    And the story link says "Opens this story's file on GitHub"

  Scenario: Both looks
    Given either look is open
    When I look at any GitHub link
    Then it has its label line

# Test script
# 1. A link says where it goes: automated test "A link says where it goes"
# 2. Issues say so too: automated test "Issues say so too"
# 3. Story cards say where their links go: automated test "Story cards say where their links go"
# 4. Both looks: automated test "Both looks" -> expect a label on every GitHub link in both looks
