# Status: approved 2026-12-28
# Epic: none
# Priority: P3
# Size: Medium
# Visual: yes
# Security: no (the order is kept on this computer only)
# Labels: needs-approval, visual-change
# Out of scope: hiding repos; reordering anything else
# Sensitive (DEVOPS.md list): none
# Branch: feature/reorder-repos off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/ReposPanel.tsx, src/app/idb.ts
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the most important repos should be at the top of the list on the right.
# Marie's design notes: a small grip on each row on hover, and a clear gap where the row will land.
# Design: (Marie, 2026-12-30)
#   "The list on the right" is the column of monitors in Atmosphere. Classic has the same list on the left. Both get the grip and share one order.
#   The grip is six small dots. It shows when the pointer is on the row or the keyboard reaches it: at the top right of a monitor, and in the left margin of a Classic row.
#   While dragging, the row fades and a gap opens where it will land. Escape puts it back.
#   Without a mouse: tab to the grip and press the up or down arrow.
#   Only this list changes order. The graphs and the other panels stay as they are.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Put the repo list in my own order
  As the person who watches these repositories all day
  I want to drag the repos on the right into my own order
  So that the repos I care about most are on top

  Scenario: Drag to reorder
    Given the repo list on the right
    When I drag a repo above another
    Then it moves there

  Scenario: The order is kept
    Given I reordered the list
    When I restart the app
    Then the list is in my order

  Scenario: A new repo goes last
    Given my own order
    When a new repo is connected
    Then it shows at the bottom

# Test script
# 1. Drag to reorder: automated test "Drag to reorder"
# 2. The order is kept: automated test "The order is kept"
# 3. A new repo goes last: automated test "A new repo goes last"
