# Status: approved 2026-12-27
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
# Design: (Marie, 2026-12-27)
#   The top-left title is the one word "Atmosphere", in the same Zen Dots type, size, colour and glow it has now.
#   No picture beside it yet: the logo is its own story (atmosphere-logo), and two marks side by side would fight.
#   It must fit its 170 px column on a window under 1330 px wide, on one line.
#     [ Atmosphere ]  Storm  9 things need you            ...  Classic | Atmosphere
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
