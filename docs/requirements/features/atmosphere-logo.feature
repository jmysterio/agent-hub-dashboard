# Status: approved 2026-12-28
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
# Design: (Marie, 2026-12-30)
#   A 26 px Earth left of the title: teal sea, two sand continents, a thin sand ring standing off it like the open rings of the Neon Ops circle.
#   The teal and yellow circle is the app's own icon. Until now it showed only in the window's title bar, so Classic gets it beside NEON//OPS at the same size. That makes the two a pair.
#   Title and logo share one line. On a window under 1330 px wide their column grows from 170 to 184 px to hold both. The logo is decoration: the title says the name.
#     [ (o) Atmosphere ]  Storm  ...        [ (8) NEON//OPS ]  All repositories  ...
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
