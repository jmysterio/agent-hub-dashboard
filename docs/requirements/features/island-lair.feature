# Status: draft
# Epic: Island and sea
# Priority: P3
# Size: Medium
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: anything in the Classic look; sea creatures, rocks and motion (the other stories in this epic)
# Sensitive (DEVOPS.md list): none
# Branch: feature/island-and-sea off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/atmosphere/columnScene.ts, src/ui/atmosphere/art.ts, src/ui/atmosphere/art/*
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the flowers don't fit the sea, and an island with a villain's lair gives Atmosphere a place of its own.
# Marie's design notes: an original island, not a copy of Skull Island or the Hall of Doom: no skull shapes, no copied outlines. Sand in the existing warm palette, two or three palms, a small dark lair with one lit window and a thin antenna. It sits low so it never covers text.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Owner's call, 2026-12-28: "let me work through dashboard bugs before we start on these ones but keep them in back log."
# Art source, the owner, 2026-12-28: new original art made in Adobe Firefly from a few reference images they pick, in place of stock photos. The references are for mood only. Nothing from them is copied into the app.
# Still parked: it waits for the finished art and for the dashboard bugs. Record the art's source and license in docs/design/atmosphere.md when it's added.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: An island with a lair in the sea
  As the person who watches these repositories all day
  I want the flowers gone, and a sandy island with palm trees and a small evil lair in their place
  So that the main display feels like a hideout

  Scenario: The flowers are gone
    Given the Atmosphere look is open
    When I look at the main display
    Then no flowers show

  Scenario: An island with a lair
    Given the Atmosphere look is open
    When I look at the main display
    Then a sandy island with palm trees and a small lair building sits where the flowers were
    And the stories and numbers that were there are still readable

# Test script
# 1. The flowers are gone: automated test "The flowers are gone" (scene test) -> expect no flower art in the scene
# 2. An island with a lair: manual: open Atmosphere at the usual window size -> expect the island, palms and lair, and every label still readable
