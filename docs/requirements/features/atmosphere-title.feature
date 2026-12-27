# Status: draft
# Epic: none
# Priority: P2
# Size: Small
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: the Classic look's title
# Sensitive (DEVOPS.md list): none
# Branch: feature/atmosphere-title off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/SyncBar.tsx, src/ui/atmosphere/wording.ts
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the top left still says Neon Ops after switching to Atmosphere.
# Marie's design notes: the title type stays the same; any imagery beside it is Marie's call when she designs it, next to the Earth logo story.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: The title says Atmosphere in the Atmosphere look
  As the person who watches these repositories all day
  I want the top-left title to say Atmosphere when I switch to Atmosphere
  So that I can always tell which look I'm in

  Scenario: The title follows the look
    Given the Classic look is open and the title says Neon Ops
    When I switch to Atmosphere
    Then the title says Atmosphere
    And switching back makes it say Neon Ops again

# Test script
# 1. The title follows the look: automated test "The title follows the look" -> expect the title to change with the look
