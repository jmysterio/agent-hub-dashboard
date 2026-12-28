# Status: draft
# Epic: none
# Priority: P3
# Size: Large
# Visual: yes
# Security: no (box sizes are kept on this computer only)
# Labels: needs-approval, visual-change
# Out of scope: moving boxes to other places, hiding boxes, what each box shows
# Sensitive (DEVOPS.md list): none
# Branch: feature/resize-boxes off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/Panel.tsx, src/ui/App.tsx, src/ui/app.css, src/ui/atmosphere/Atmosphere.tsx, src/app/idb.ts
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: some boxes need more room than others, and that depends on what I'm watching.
# Marie's design notes: a small corner grip that shows on hover; while dragging, a thin outline shows the new size, and boxes around it make room instead of overlapping. Each box has a smallest size so its text stays readable.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Back to Backlog, 2026-12-28 (Okufre's call, a guess): Classic and Atmosphere have separate layouts, so this is two stories. Split it, Classic first, before it's ready.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Resize any box by dragging its corner
  As the person who watches these repositories all day
  I want to resize any box on the dashboard by dragging its corner
  So that the boxes I watch most get the most room

  Scenario: Drag a corner to resize
    Given a box on the dashboard
    When I drag its corner
    Then the box grows or shrinks with the drag
    And the boxes around it make room instead of overlapping

  Scenario: Sizes are kept
    Given I resized some boxes
    When I restart the app
    Then each box keeps the size I gave it

  Scenario: Not too small to read
    Given a box
    When I drag its corner past its smallest size
    Then it stops at that size and its text stays readable

  Scenario: Both looks
    Given either look is open
    When I drag a box's corner
    Then it resizes, and each look keeps its own sizes

# Test script
# 1. Drag a corner to resize: automated test "Drag a corner to resize" (simulated drag)
# 2. Sizes are kept: automated test "Sizes are kept"
# 3. Not too small to read: automated test "Not too small to read"
# 4. Both looks: automated test "Both looks" -> expect sizes saved per look
