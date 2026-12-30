# Status: approved 2026-12-28
# Epic: none
# Priority: P3
# Size: Small
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: the Atmosphere look; what counts as unclassified
# Sensitive (DEVOPS.md list): none
# Branch: feature/unclassified-label off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/SpectrumPanel.tsx, src/ui/app.css
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the Unclassified box looks clickable but is only a label.
# Marie's design notes: plain muted text with its count, left of the spectrum, lined up with the first column's label; exact spot is Marie's call at design time.
# Design: (Marie, 2026-12-30)
#   "Unclassified" and its count move to the left end of the line of state names, before Planning, in the same small type. The count is muted too, not amber.
#   The little hollow square goes: it's the part that looks like a checkbox, and the count already says the number.
#   The ridges take the space it leaves on the right. The pointer stays an arrow over every word in the graph.
#     Unclassified   Planning   Backlog   Ready to build   In progress   Review ready   Done
#          1            3          1            5               3             2           4
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: "Unclassified" stops looking like a button (Classic)
  As the person who watches these repositories all day
  I want the Unclassified box to look like a label, on the left of the lifecycle spectrum
  So that I don't try to click it

  Scenario: It reads as a label
    Given the lifecycle spectrum in the Classic look
    When I look at Unclassified
    Then it has no button border or button look, and the pointer doesn't change over it

  Scenario: It sits on the left
    Given the lifecycle spectrum
    When I look at it
    Then Unclassified is on its left side

# Test script
# 1. It reads as a label: automated test "It reads as a label" (no button role or pointer)
# 2. It sits on the left: manual: open the Classic look -> expect Unclassified on the left, reading as a label
