# Status: approved 2026-12-27
# Epic: none
# Priority: P2
# Size: Medium
# Visual: yes
# Security: no (it only reads the version line in each repo's AGENT-HUB.md and Agent Hub's tags)
# Labels: needs-approval, visual-change
# Out of scope: changing the planets and black sun look; updating any repo
# Sensitive (DEVOPS.md list): none
# Branch: feature/releases-agent-hub-versions off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/core/agenthub/*, src/core/dashboard.ts, src/ui/atmosphere/LowerDecks.tsx, src/ui/OpsPanels.tsx (the Classic release monitor)
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Also covers: the owner's later answer on the same call, the Classic release monitor: "one row showing the version" per repo, in place of its long list of releases.
# Why: it should show at a glance which repos are behind on Agent Hub.
# Marie's design notes: keep the planets and black sun exactly. Each repo is one quiet line; one on the newest version gets the healthy lamp, one behind gets the amber lamp with its version.
# Design: (Marie, 2026-12-27)
#   One line per connected repo, in both looks: lamp, repo name, then its version in words:
#     (o) orbit-watch    v2026.12.19, newest
#     ( ) weather-loom   v2026.12.17d, v2026.12.19 is out
#   Healthy lamp: on the newest. Amber lamp: behind. Hollow square: the app can't tell, or the repo doesn't follow Agent Hub, and the words say which.
#   Behind repos come first. Agent Hub itself says "Agent Hub itself, v2026.12.19".
#   Atmosphere: the drawing, its caption and its height stay as they are; only the list under it changes. It scrolls past 300px, by mouse or keyboard.
#   Classic: the panel keeps its name and place. Its corner says "1 behind" in amber, or "all on the newest".
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Both looks show each repo's Agent Hub version
  As the person who watches these repositories all day
  I want the Atmosphere releases box and the Classic release monitor to list each connected repo and whether it's on the newest Agent Hub version
  So that I can see which repos need their update merged

  Scenario: Each repo and its version
    Given repos that follow Agent Hub
    When I look at the releases box
    Then each repo is listed with the Agent Hub version its AGENT-HUB.md names

  Scenario: Behind is easy to spot
    Given a repo that isn't on Agent Hub's newest version
    When I look at the releases box
    Then that repo says which version it's on and that a newer one is out

  Scenario: Many repos scroll
    Given more repos than fit in the box
    When I scroll in the box
    Then the rest show

  Scenario: Classic shows one row per repo
    Given the Classic look is open
    When I look at the release monitor
    Then its long list of releases is gone
    And each connected repo has one row with its Agent Hub version, and says when a newer one is out

  Scenario: The look stays
    Given the releases box
    When it shows the versions
    Then the planets and the black sun look exactly as they do now

# Test script
# 1. Each repo and its version: automated test "Each repo and its version" (core test with demo data)
# 2. Behind is easy to spot: automated test "Behind is easy to spot"
# 3. Many repos scroll: automated test "Many repos scroll"
# 4. Classic shows one row per repo: automated test "Classic shows one row per repo"
# 5. The look stays: manual: compare the box with a screenshot from before -> expect the same planets and black sun
