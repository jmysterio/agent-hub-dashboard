# Status: approved 2026-12-27
# Epic: none
# Priority: P2
# Size: Medium
# Visual: yes
# Security: no (it only reads priorities.md, which is public)
# Labels: needs-approval, visual-change
# Out of scope: editing the priorities (that's edit-priorities); what the activity box shows now, which goes
# Sensitive (DEVOPS.md list): none
# Branch: feature/priorities-in-activity off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/core/agenthub/*, src/ui/PrioritiesPanel.tsx (was EventsPanel.tsx), src/ui/atmosphere/LowerDecks.tsx
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: what the activity box shows now isn't useful, and the priorities are what the agents work from.
# Marie's design notes: plain readable text in the box's own frame, numbered like the file, with the file's Updated date at the top.
# Design: (Marie, 2026-12-27)
#   Both looks: the box is called Priorities, and says "Updated 2026-12-19" at the top, as the file does.
#   Then the file's list, with its own numbers and its own nesting:
#     1. **Agent Hub** (agent-hub): ...
#        1. Get Agent Hub into ...
#     2. **XR Fieldbook** ...
#   Bold stays bold. Links and code read as plain words, so nothing in the box can be clicked or typed in.
#   Classic: the full-width panel at the bottom, open by default, in the body type at a comfortable line length. Atmosphere: the same frame over the night sea, same width; it scrolls.
#   With no list to show it says why in one line: no Agent Hub repo watched, not read yet, or no list in the file.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: The activity box shows my priorities
  As the person who watches these repositories all day
  I want the activity box to show Agent Hub's priorities file as it reads now
  So that I can see what the agents work from without opening GitHub

  Scenario: The priorities show
    Given Agent Hub's priorities.md on main
    When I look at the activity box
    Then it shows that file's list as it reads now
    And nothing from the old activity box is left

  Scenario: It stays current
    Given priorities.md changed on main
    When the app syncs
    Then the box shows the new list

  Scenario: Read only
    Given the activity box
    When I click in it
    Then nothing can be changed

# Test script
# 1. The priorities show: automated test "The priorities show" (core test with demo data)
# 2. It stays current: automated test "It stays current"
# 3. Read only: automated test "Read only"
