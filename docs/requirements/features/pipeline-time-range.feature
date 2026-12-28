# Status: draft
# Epic: none
# Priority: P3
# Size: Medium
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: new kinds of data in the graph
# Sensitive (DEVOPS.md list): none
# Branch: feature/pipeline-time-range off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/atmosphere/Chart.tsx, src/ui/atmosphere/charts.ts, src/core/ops.ts
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the pipeline graph shows one fixed range, and sometimes a day or a month tells more.
# Marie's design notes: three small segmented buttons (Day, Week, Month) in the box's corner, in the same style as the look switch.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Back to Backlog, 2026-12-28 (Okufre's call, a guess): the app loads only the newest 50 runs per repo (src/core/sync/collect.ts) and the graph draws the newest 12, not a week, so Month could be missing days. The story has to say how much history it loads before it's ready.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Pick the pipeline graph's time range
  As the person who watches these repositories all day
  I want a picker for the pipeline graph's range: day, week or month
  So that I can see the trend I care about right now

  Scenario: Change the range
    Given the pipeline box shows a week
    When I pick Month
    Then the graph shows the last month

  Scenario: The choice is kept
    Given I picked Day
    When I restart the app
    Then the graph still shows a day

# Test script
# 1. Change the range: automated test "Change the range" (chart test)
# 2. The choice is kept: automated test "The choice is kept"
