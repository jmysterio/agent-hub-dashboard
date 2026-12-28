# Status: approved 2026-12-27
# Epic: none
# Priority: P2
# Size: Small
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: the Atmosphere look; what the spectrum counts
# Sensitive (DEVOPS.md list): none
# Branch: feature/spectrum-axis-scales off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/SpectrumPanel.tsx
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the line on the lifecycle spectrum graph runs off the graph.
# Marie's design notes: small controls in the panel's corner: a Fit button plus a range for each axis, in the Classic look's existing control style.
# Design: (Marie, 2026-12-27)
#   One quiet row under the panel's header, right-aligned, in the Classic mono type:
#     X scale [----o----] 100%   Y scale [----o----] 100%   [Fit]
#   100% is Fit: the tallest ridge touches the top of the graph, never past it. Small numbers keep today's gentle height.
#   X stretches the space between the states (100% to 300%). Y stretches the height of a story (50% to 300%).
#   Past 100% the graph scrolls inside its box, so a line is never cut off. The panel itself never changes size.
#   Fit puts both back to 100%.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Adjustable scales on the lifecycle spectrum (Classic)
  As the person who watches these repositories all day
  I want to adjust the X and Y axis scales on the lifecycle spectrum in the Classic look
  So that the line always fits and I can read it

  Scenario: The line fits by default
    Given the lifecycle spectrum in the Classic look
    When the numbers are bigger than the graph's old range
    Then the line stays inside the graph

  Scenario: I can change the scales
    Given the lifecycle spectrum
    When I change the X or the Y scale
    Then the graph redraws at that scale

  Scenario: The scales are kept
    Given I changed a scale
    When I restart the app
    Then the graph keeps my scale

# Test script
# 1. The line fits by default: automated test "The line fits by default"
# 2. I can change the scales: automated test "I can change the scales"
# 3. The scales are kept: automated test "The scales are kept"
