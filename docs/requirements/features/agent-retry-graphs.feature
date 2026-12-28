# Status: draft
# Epic: none
# Priority: P3
# Size: Medium
# Visual: yes
# Security: no (it only reads pull requests and checks on GitHub)
# Labels: needs-approval, visual-change
# Out of scope: graphs for the other agents (a new story, if the owner likes this trial); Claude usage per agent (GitHub can't see it); loading more history from GitHub
# Sensitive (DEVOPS.md list): none
# Branch: feature/agent-retry-graphs off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/core/ops.ts, src/core/ops.test.ts, src/ui/atmosphere/Crt.tsx, src/ui/atmosphere/Stations.tsx, src/ui/OpsPanels.tsx, src/ui/app.css
# Merge after: scene-keeps-growing, priorities-box-readable
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Also covers: the owner's later ask on the same call, the same metric in the Classic look.
# Why: the agents' screens look busy but show nothing real.
# Marie's design notes: a black and green oscilloscope (the owner's words, 2026-12-28): black screen, thin glowing green line, faint green grid. In Atmosphere it sits on Jesse's screen and keeps the scan lines and glow. Classic gets the same scope in a plain frame.
# Okufre's call (a guess, not the owner's): a retry is a new push to a build branch (feature/...) after a red check on the push before it. Build branches are Jesse's.
# Okufre's call (a guess): the graph covers only the workflow runs the app already loads, the newest 50 per repo, and says which date it starts from. So it needs no new requests to GitHub.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Owner's call, 2026-12-28: "let me work through dashboard bugs before we start on these ones but keep them in back log."
# Owner's call, 2026-12-28, on one graph for Jesse: "this is a good small bite size trial for this, and if it works we can apply to the other agents. For that graph image, I am imagining it looking like a black and green osciloscope as far as the aesthetic goes." Ready, and built after the dashboard bugs.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Jesse's screen shows his retries, like an oscilloscope
  As the person who watches these repositories all day
  I want a black and green scope that shows how often Jesse had to fix a build
  So that I can see when builds are going badly, and decide if the other agents should get one

  Scenario: Retries show as a line
    Given build branches where a fix was pushed after a red check
    When I look at Jesse in the Atmosphere look
    Then a green line on a black screen shows his retries per day
    And the total and the date the graph starts from are written beside it

  Scenario: No retries is a flat line
    Given no retries in the runs the app has loaded
    When I look at Jesse's screen
    Then the line is flat at zero, and the total says 0

  Scenario: No data isn't shown as zero
    Given the app has loaded no workflow runs yet
    When I look at Jesse's screen
    Then it says there's no data yet, and draws no line

  Scenario: Classic shows the same numbers
    Given the Classic look is open
    When I look at Jesse
    Then the scope shows the same line, total and start date

  Scenario: The other agents stay as they are
    Given any agent other than Jesse
    When I look at their screen
    Then it looks as it does now

# Test script
# 1. Retries show as a line: automated test "Retries show as a line" (core test with demo data, then the line in the Atmosphere look)
# 2. No retries is a flat line: automated test "No retries is a flat line"
# 3. No data isn't shown as zero: automated test "No data isn't shown as zero"
# 4. Classic shows the same numbers: automated test "Classic shows the same numbers"
# 5. The other agents stay as they are: automated test of that name. Manual: compare with a screenshot from before.
