# Status: draft
# Epic: none
# Priority: P3
# Size: Medium
# Visual: yes
# Security: no (it only reads pull requests and checks on GitHub)
# Labels: needs-approval, visual-change
# Out of scope: Claude usage per agent (GitHub can't see it; a possible later add-on)
# Sensitive (DEVOPS.md list): none
# Branch: feature/agent-retry-graphs off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/core/github/*, src/core/ops.ts, src/ui/atmosphere/Crt.tsx, src/ui/atmosphere/Stations.tsx
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the agents' screens look busy but show nothing real.
# Marie's design notes: keep the scan lines and glow; the graph is a thin green line in the screen's lower half, like an old monitor.
# Okufre's assumption (for the owner to confirm): a retry is a new push to a pull request after a red check on it, counted for the agent named on that pull request.
# Owner's call, 2026-12-27: write them up for the backlog. This waits in the backlog.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Each agent's screen shows its retries
  As the person who watches these repositories all day
  I want each agent's screen to show its retries over time on a small green graph
  So that I can see which agent struggles

  Scenario: Retries per agent
    Given pull requests where an agent pushed a fix after a red check
    When I look at that agent's screen
    Then a small green graph shows its retries over time

  Scenario: No retries is a flat line
    Given an agent with no retries
    When I look at its screen
    Then the graph is a flat line at zero

  Scenario: The screen effect stays
    Given an agent's screen
    When the graph shows
    Then the screen effect looks as it does now

# Test script
# 1. Retries per agent: automated test "Retries per agent" (core test with demo data)
# 2. No retries is a flat line: automated test "No retries is a flat line"
# 3. The screen effect stays: manual: compare with a screenshot from before -> expect the same screen effect
