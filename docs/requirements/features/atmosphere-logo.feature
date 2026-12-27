# Status: draft
# Epic: none
# Priority: P3
# Size: Small
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: the Classic look's logo
# Sensitive (DEVOPS.md list): none
# Branch: feature/atmosphere-logo off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/SyncBar.tsx, src/ui/atmosphere/art/*
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: Neon Ops has its teal and yellow circle logo, and Atmosphere has none.
# Marie's design notes: the same size and weight as the Neon Ops circle, so the two feel like a pair: a small Earth in the Atmosphere teal and sand colours.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Atmosphere gets its own logo
  As the person who watches these repositories all day
  I want a small Earth logo in the Atmosphere look
  So that each look has its own logo

  Scenario: Atmosphere shows its Earth logo
    Given the Atmosphere look is open
    When I look at the top left
    Then a small Earth logo shows
    And switching to Classic brings back the teal and yellow circle

# Test script
# 1. Atmosphere shows its Earth logo: automated test "Atmosphere shows its Earth logo" -> expect the Earth logo in Atmosphere and the circle in Classic
