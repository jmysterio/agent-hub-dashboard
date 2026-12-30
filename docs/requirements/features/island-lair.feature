# Status: draft
# Epic: Island and sea
# Priority: P3
# Size: Medium
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: anything in the Classic look; sea creatures, rocks and motion (the other stories in this epic); the green shrubs lower on the page (they are in moonsea.jpg, see rocks-not-shrubs)
# Sensitive (DEVOPS.md list): none
# Branch: feature/island-and-sea off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/atmosphere/art/garden.jpg (replaced), src/ui/atmosphere/columnShader.ts, src/ui/atmosphere/columnScene.ts, src/ui/atmosphere/sky.ts, src/ui/atmosphere/sky.test.ts, docs/design/atmosphere.md
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the flowers don't fit the sea, and an island with a villain's lair gives Atmosphere a place of its own.
# Design, the owner, 2026-12-28: a lair shaped like a human skull but built like a modern home, "more bond villain", part of a mountain, with bright white sand by day, more palms and a helipad. This replaces Marie's first notes (no skull shapes, a small dark lair with one lit window).
# Still true from Marie's notes: the art is original. It doesn't copy Skull Island, the Hall of Doom or the owner's reference images, and it never covers text.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Owner's call, 2026-12-28: "let me work through dashboard bugs before we start on these ones but keep them in back log."
# Art: finished and approved by the owner, 2026-12-28. Made in Adobe Firefly. The file is garden-island.jpg, 1320 by 750, in the project files under island-art/final/. It replaces art/garden.jpg and fits the same space.
# Still parked: only the dashboard bugs are in front of it now. Record the art's source and license in docs/design/atmosphere.md when it's added.
# Checked in the code, 2026-12-28:
#   The garden layer sways sideways (columnShader.ts, the garden lines), so the mountain would wobble. Turn that off for this layer.
#   The same lines hide a layer's darkest pixels, so shadows in the rock could turn see-through. Look for holes.
#   In a test picture of the app, one story ball sits over the skull's face and another by its door. Move where Ready to build and Backlog balls float, not the art.
#   The look's own words say "Rain on the garden" (sky.ts and the legend). They should say island.
#   A bright island in a dark scene: in that picture it reads well, because each layer floats on black and the storm setting already dims it. Check it again in clear weather, when it's at its brightest.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: An island with a lair in the sea
  As the person who watches these repositories all day
  I want the flowers gone, and a bright island with a skull-shaped lair in a mountain in their place
  So that the main display feels like a hideout

  Scenario: The flowers are gone
    Given the Atmosphere look is open
    When I look at the main display
    Then no flowers show, and no text calls that layer a garden

  Scenario: The island is there
    Given the Atmosphere look is open
    When I look at the main display
    Then the approved island art sits where the flowers were
    And the stories and numbers that were there are still readable

  Scenario: The mountain stands still
    Given a storm or clear weather
    When I watch the island
    Then it doesn't sway, and no part of the rock is see-through

  Scenario: The skull's face stays clear
    Given up to ten stories in Ready to build and in Backlog
    When their balls float over the island
    Then none of them covers the skull's eyes or nose

# Test script
# 1. The flowers are gone: automated test "The flowers are gone" -> expect the new art in the garden layer and no "garden" in the look's words
# 2. The island is there: manual: open Atmosphere at the usual window size, in a storm and in clear weather -> expect every label readable both times
# 3. The mountain stands still: manual: watch it for a minute in both -> expect no wobble and no holes
# 4. The skull's face stays clear: automated test "The skull's face stays clear" (ball positions for one to ten stories against the face's area)
