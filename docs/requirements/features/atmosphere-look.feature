# Status: approved 2026-12-23
# Epic: none
# Visual: yes
# Labels: needs-approval, visual-change
# Out of scope: changing the classic look; filters and search in the new look; agent activity (agents write no events yet); sound
# Sensitive (DEVOPS.md list): none in this story. The CI files that arrive in the same pull request are, and are listed there.
# Branch: claude/friendly-maxwell-51suxp
# Files: src/ui/App.tsx, src/ui/SyncBar.tsx, src/ui/LookSwitch.tsx, src/ui/FixtureDrawer.tsx, src/ui/atmosphere/*, src/core/attention.ts, src/core/ops.ts, src/app/runtime.ts
# From: the owner's request and approved mock-up, 2026-12-23
# Why: the console should feel like controlling the weather and the ocean, and the owner wants to use both looks to learn the pros and cons of each.
# Assumptions (the builder's calls, not the owner's words):
#   The app starts in the classic look until the owner switches. The looks are called Classic and Atmosphere.
#   Weather follows the number of things that need you: 0 clear, 1 to 3 unsettled, 4 to 7 rain, 8 or more storm (as in the mock-up).
#   One thing with three reasons counts once in Atmosphere. Classic counts each reason. Atmosphere shows both numbers.
#   "I complete a task" means a story reaches Done on GitHub. The app is read-only, so nothing is completed inside it.
# Definition of done: see "Definition of done" in agents/solution-architect.md

Feature: Atmosphere look and the look switch
  As the person who watches these repositories all day
  I want a second look where stories live in a column of sky, garden, rock and sea, and a switch between it and the classic look
  So that the console is fun to run, and I can find out which look works better for me

  Scenario: Switch looks and keep the choice
    Given the classic dashboard is open
    When I press Atmosphere on the look switch
    Then the column replaces the panels and shows the same repositories and stories
    And after a restart the app opens in Atmosphere
    And pressing Classic brings every classic panel back as I left it

  Scenario: The weather follows what needs me
    Given eight or more things need me
    When I open Atmosphere
    Then the weather reads Storm and the list says how many things need me
    And when nothing needs me it reads Clear

  Scenario: Nothing is known yet
    Given a repository has not finished its first sync
    When nothing else needs me
    Then the weather reads Fog, never Clear
    And that repository's monitor shows static instead of a picture

  Scenario: A story moves
    Given Atmosphere is open
    When a sync finds that a story moved from Ready to build to In progress
    Then its ball travels to the new layer
    And lightning strikes, and a line of text says which story moved

  Scenario: A task is completed
    Given Atmosphere is open
    When a sync finds that a story reached Done
    Then the monitor of that story's repository changes to a different picture
    And no other monitor changes

  Scenario: A repository is added
    Given Atmosphere is open
    When I add a repository
    Then a new monitor appears with static, and tunes in to a picture no other monitor shows

  Scenario: Reduced motion and no WebGL
    Given my system asks for reduced motion, or the computer cannot run WebGL 2
    When I open Atmosphere
    Then I see still images and every story, list and link still works

# Test script
# 1. Switch looks and keep the choice: automated test "Switch looks and keep the choice".
# 2. The weather follows what needs me: automated test "The weather follows what needs me".
# 3. Nothing is known yet: automated test "Nothing is known yet".
# 4. A story moves: automated test "A story moves" (the text and the layer) / manual: Fixtures, "Start building Telemetry export", Refresh -> expect lightning and the ball moving down.
# 5. A task is completed: automated test "A task is completed" / manual: Fixtures, "Merge orbit-watch PR #21", Refresh -> expect the sea floor to glow and the orbit-watch monitor to change.
# 6. A repository is added: automated test "A repository is added".
# 7. Reduced motion and no WebGL: automated test "Reduced motion and no WebGL" (jsdom has no WebGL) / manual: turn on reduced motion in the system settings -> expect a still picture.
