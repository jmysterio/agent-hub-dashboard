# Status: draft
# Epic: Island and sea
# Priority: P3
# Size: Small
# Visual: yes
# Security: no (looks only)
# Labels: needs-approval, visual-change
# Out of scope: anything in the Classic look
# Sensitive (DEVOPS.md list): none
# Branch: feature/island-and-sea off the open release branch (DEVOPS.md)
# Design first: yes
# Files: src/ui/atmosphere/art.ts, src/ui/atmosphere/art/*
# From: the owner's ideas on a call, 2026-12-27 (voice), then "Write them up"
# Why: the green shrubs halfway down the page look fake.
# Marie's design notes: layered rock in the cool greys already used for the rock band, with one or two ledges, so it reads as a cliff that leads down to the sea.
# Owner's call, 2026-12-27: write them up for the backlog. Then, the same day: "Let's get Okufre and Marie building."
# Owner's call, 2026-12-28: "let me work through dashboard bugs before we start on these ones but keep them in back log."
# Art source, the owner, 2026-12-28: new original art made in Adobe Firefly from a few reference images they pick, in place of stock photos. The references are for mood only. Nothing from them is copied into the app.
# Still parked: it waits for the finished art and for the dashboard bugs. Record the art's source and license in docs/design/atmosphere.md when it's added.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: Rocks in place of the shrubs
  As the person who watches these repositories all day
  I want rocks or a cliff where the green shrubs are, halfway down the page
  So that the scene looks believable

  Scenario: Rocks replace the shrubs
    Given the Atmosphere look is open
    When I look halfway down the page
    Then I see rocks or a cliff, and no green shrubs

# Test script
# 1. Rocks replace the shrubs: manual: open Atmosphere -> expect rocks or a cliff and no shrubs
