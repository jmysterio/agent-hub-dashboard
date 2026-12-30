# Status: approved 2026-12-28
# Epic: none
# Priority: P1 (Okufre's call: it fixes something broken that the owner uses)
# Size: Small (Okufre's call: most likely one CSS rule, plus a test)
# Visual: yes (the fix is in src/ui/atmosphere/)
# Security: no (layout only)
# Labels: bug, needs-approval, visual-change
# Out of scope: changing what the Lifecycle terrain drawing shows; the Classic look; the canvases that already have a fixed height (Pipeline, Link to GitHub, Pull requests, Releases), unless the test shows they grow too.
# Sensitive (DEVOPS.md list): none
# Branch: feature/scene-keeps-growing off the open release branch (DEVOPS.md)
# Files: src/ui/atmosphere/atmosphere.css, src/ui/atmosphere/Chart.tsx, src/ui/atmosphere/atmosphere.test.tsx
# From: the owner's test of the 2026-12-27 release on their Windows PC, 2026-12-28 (main chat), then "yes have okufre create both stories"
# Why: the page kept growing, so the moon and sea scene slid down the page and left endless black space.
# What the owner saw (their words, 2026-12-28): the moon/ocean scene kept falling down the page, with Windows animation effects off too.
#   They have two monitors, one at 100% scaling and one at 150%. Later, in pnpm tauri dev with fixture data, it did not happen. So what sets it off isn't confirmed yet.
# Okufre's guess, not proven (read from the code on main, 2026-12-28):
#   The moon and sea is the .night section in LowerDecks.tsx. Just above it, the Lifecycle terrain drawing sits in .lattice .mid with "flex: 1; min-height: 480px" (atmosphere.css).
#   flex: 1 overrides its fixed height: 390px, so the canvas's height comes from its own drawing size.
#   Chart.tsx then sets that drawing size to its on-screen height times the screen's scale (devicePixelRatio). At 100% that's the same number, so nothing moves.
#   At 150% each redraw makes it 1.5 times taller, the ResizeObserver sees the change and redraws, and it grows without end, pushing the moon and sea down.
#   That fits it happening on the 150% monitor and not in the test on the 100% one. Jesse confirms this before fixing it.
# Likely fix (Okufre's guess): give that canvas a height that doesn't come from its drawing size (for example height 0 with flex: 1 and its min-height, or a wrapper box the canvas fills), then check Chart.tsx needs no change.
# Owner's call, 2026-12-28: "mark it ready."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: The Atmosphere page stops growing on a scaled screen
  As the person who watches these repositories all day
  I want the Atmosphere page to stay the same height on any monitor
  So that the moon and sea stay under Lifecycle terrain with no black gap

  Scenario: The page keeps its height at 150% scaling
    Given the Atmosphere look is open on a screen at 150% scaling
    When a few seconds pass
    Then the Lifecycle terrain drawing is the same height as when it opened
    And the moon and sea start right under it

  Scenario: Moving the window to the other monitor
    Given the Atmosphere look is open on the 100% monitor
    When I drag the window to the 150% monitor and back
    Then the Lifecycle terrain drawing settles at one height on each monitor and stops changing

  Scenario: Resizing the window still works
    Given the Atmosphere look is open
    When I make the window shorter and then taller
    Then the Lifecycle terrain drawing fits the new size and stays sharp

# Test script
# 1. The page keeps its height at 150% scaling: automated Playwright test "The page keeps its height at 150% scaling" (deviceScaleFactor 1.5, measure the terrain canvas now and two seconds later) -> expect the same height.
#    Manual on Windows: put the window on the 150% monitor, open Atmosphere, wait 30 seconds -> expect the moon and sea still right under Lifecycle terrain.
# 2. Moving the window to the other monitor: manual on Windows: open Atmosphere on the 100% monitor, drag the window to the 150% one, wait 30 seconds, drag it back -> expect no growing and no black gap on either.
#    Also try: Settings > Display, set one monitor to 150% if it isn't, and repeat with Windows animation effects on and off.
# 3. Resizing the window still works: automated test "Resizing the window still works" (resize the viewport, the canvas height follows) / manual: drag the window's edge -> expect a sharp drawing that fits.
