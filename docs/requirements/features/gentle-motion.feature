# Status: draft
# Epic: Island and sea
# Priority: P4
# Size: Small
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: anything in the Classic look; the shark (sea-creatures)
# Sensitive (DEVOPS.md list): none
# Branch: feature/island-and-sea off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/atmosphere/columnShader.ts, src/ui/atmosphere/sky.ts, src/ui/waterShader.ts
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: a little motion makes the scene feel alive. Low priority (the owner's words on the call).
# Marie's design notes: slow and quiet, so it never pulls the eye from the stories: a glow that breathes, water that drifts.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Owner's call, 2026-12-28: "let me work through dashboard bugs before we start on these ones but keep them in back log."
# Art source, the owner, 2026-12-28: new original art made in Adobe Firefly from a few reference images they pick, in place of stock photos. The references are for mood only. Nothing from them is copied into the app.
# Still parked: it waits for the finished art and for the dashboard bugs. Record the art's source and license in docs/design/atmosphere.md when it's added.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: A little motion: a glowing sun and moving water
  As the person who watches these repositories all day
  I want the sun to glow gently and the water to move
  So that the scene feels alive without getting in the way

  Scenario: The sun glows and the water moves
    Given the Atmosphere look is open
    When I watch it
    Then the sun glows softly and the water moves slowly

  Scenario: Motion can be turned off
    Given my computer is set to reduce motion
    When the Atmosphere look is open
    Then the sun and the water stay still

# Test script
# 1. The sun glows and the water moves: manual: watch Atmosphere -> expect a soft glow and slow water
# 2. Motion can be turned off: automated test "Motion can be turned off" -> expect no animation when reduced motion is on
