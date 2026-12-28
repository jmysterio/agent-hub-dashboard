# Status: approved 2026-12-27
# Epic: none
# Priority: P2
# Size: Small
# Visual: yes
# Security: no (timing only)
# Labels: needs-approval, visual-change
# Out of scope: what the animations look like; the gentle-motion story's new animations follow this rule once built
# Sensitive (DEVOPS.md list): none
# Branch: feature/animations-wait-for-me off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/atmosphere/column.ts, src/ui/waterScene.ts, src/ui/atmosphere/charts.ts
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the weather display's animations play while the dashboard is hidden, so I keep missing them.
# Marie's design notes: when an animation was held, it plays once on return rather than all the missed ones in a row, so coming back feels calm.
# Design: (Marie, 2026-12-27)
#   Nothing new on screen. Leaving is a pause button, coming back is play:
#   - What was moving stops where it is and carries on from there. Clouds and waves don't jump.
#   - What happened while away plays once, as one change from how it looked when I left to how it is now.
#     A story that moved three times makes one trip. A story that moved and came back makes none.
#   - The news line in the top bar waits too, with its full time on screen. Lists and counts are always up to date.
#   - A window left visible on a second screen keeps moving, even while I type somewhere else.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Animations wait until I'm looking
  As the person who watches these repositories all day
  I want animations to hold while the dashboard's window is hidden and play when I come back
  So that I see them instead of missing them

  Scenario: Hidden, they hold
    Given an animation is about to play on the weather display
    When the dashboard's window is hidden or behind another one
    Then it doesn't play yet

  Scenario: Back, they play
    Given an animation held while I was away
    When I come back to the dashboard
    Then it plays once

  Scenario: Every animation on the page
    Given any animation on the page, in either look
    When the window is hidden
    Then it holds the same way

# Test script
# 1. Hidden, they hold: automated test "Hidden, they hold" (fake page-visibility event)
# 2. Back, they play: automated test "Back, they play"
# 3. Every animation on the page: automated test "Every animation on the page"
