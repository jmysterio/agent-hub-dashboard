# Status: draft
# Epic: Island and sea
# Priority: P3
# Size: Medium
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: anything in the Classic look; the island, rocks and other motion
# Sensitive (DEVOPS.md list): none
# Branch: feature/island-and-sea off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/atmosphere/columnScene.ts, src/ui/atmosphere/art.ts, src/ui/atmosphere/art/*
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the underwater part is empty, and a little life makes it fun to watch.
# Marie's design notes: simple dark silhouettes in the existing teal water, like the rest of the art. The shark is small and slow, not scary; the octopus is curled, in a calm colour, on the sea floor to one side.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Owner's call, 2026-12-28: "let me work through dashboard bugs before we start on these ones but keep them in back log."
# Open question before it's ready: the scene is made from licensed Adobe Stock photos (docs/design/atmosphere.md, Art). Where does the new art come from?
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: A shark and an octopus under the water
  As the person who watches these repositories all day
  I want a shark swimming around and an octopus resting on the sea floor
  So that the sea feels alive

  Scenario: A shark swims
    Given the Atmosphere look is open
    When I watch the underwater part
    Then a shark swims slowly across it and comes back
    And it never covers a story's text for long

  Scenario: An octopus rests
    Given the Atmosphere look is open
    When I look at the sea floor
    Then an octopus rests there

  Scenario: Motion can be turned off
    Given my computer is set to reduce motion
    When the Atmosphere look is open
    Then the shark stays still

# Test script
# 1. A shark swims: manual: watch the underwater part for a minute -> expect the shark to cross and return, never parking on text
# 2. An octopus rests: automated test "An octopus rests" (scene test) -> expect the octopus art on the sea floor
# 3. Motion can be turned off: automated test "Motion can be turned off" -> expect no shark movement when reduced motion is on
