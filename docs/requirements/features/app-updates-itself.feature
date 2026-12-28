# Status: draft
# Epic: none
# Priority: P2 (Okufre's call: the dashboard is item 2 of priorities.md, and this ends the manual rebuild after every merge)
# Size: Large (Okufre's call: a new workflow, the Rust side of the app and its config change together, so Jesse plans it first)
# Visual: no (Okufre's call: the "Update now?" question is a small Windows dialog from the Rust side, so neither look changes and Marie isn't needed)
# Security: yes (the app downloads and installs code from the internet, and a new secret signs it)
# Labels: needs-approval, sensitive-change
# Out of scope: paid code signing (so Windows SmartScreen warns once on the first install, the owner clicks "Run anyway"); updates on Mac or Linux; updates while the app is already open (it checks when it starts); a "skip this version" choice; building installers for unmerged branches (that stays pnpm tauri build on the laptop).
# Sensitive (DEVOPS.md list): a new GitHub Actions workflow (.github/), a new repo secret (the updater signing key and its password), new dependencies (tauri-plugin-updater, tauri-plugin-dialog, tauri-plugin-process), network code in src-tauri/, and src-tauri/tauri.conf.json.
# Branch: feature/app-updates-itself off the open release branch (DEVOPS.md)
# Files: .github/workflows/release-build.yml, src-tauri/Cargo.toml, src-tauri/Cargo.lock, src-tauri/src/lib.rs, src-tauri/tauri.conf.json, DEVOPS.md, README.md
# From: the owner in the main chat, 2026-12-28 ("Any way to automate that?", then "yes have okufre create both stories")
# Why: today every change on main means pulling and running pnpm tauri build by hand, so the installed app falls behind.
# Before Jesse builds: the owner saves the signing key secrets, using docs/updater-signing-key.md. That's the one step only the owner can do.
# Okufre's notes for Jesse (all Okufre's calls, checked against the Tauri 2 updater docs on 2026-12-28, not the owner's):
#   - Version tags are pushed by version-tag.yml with GitHub's built-in token, and a tag pushed that way does not start other workflows.
#     So the build can't wait for "a tag was pushed". Start it from the Version tag workflow finishing (workflow_run), or add it as a second job in version-tag.yml.
#   - The app's version is 0.1.0 today and never changes. The updater only offers a newer version, so the build sets the version from the tag.
#     A dated tag like v2026.12.28 is fine as 2026.12.28, but a letter tag (v2026.12.28b) has to become a number that counts as newer, never "-b" (that counts as older).
#   - tauri-apps/tauri-action on windows-latest builds the NSIS installer, signs the update with TAURI_SIGNING_PRIVATE_KEY and TAURI_SIGNING_PRIVATE_KEY_PASSWORD, and uploads latest.json to the GitHub Release.
#   - tauri.conf.json: bundle.createUpdaterArtifacts true, plugins.updater.pubkey (the public key text from the guide), endpoint https://github.com/jmysterio/agent-hub-dashboard/releases/latest/download/latest.json.
#   - The check runs on the Rust side when the app starts, so the window gets no new permission and src-tauri/capabilities/default.json doesn't change.
#   - The repo is public today, so this workflow's minutes are free. DEVOPS.md says the repo goes private in January. A private repo's releases can't be downloaded by the app without a token inside it, so this story needs the repo to stay public.
# Owner's call, 2026-12-28: "Stay public". The repo stays public, so the app reads its releases with no token and the build minutes stay free.
# Definition of done: see "Definition of done" in agents/solution-architect.md (Agent Hub)

Feature: The Windows app updates itself
  As the person who runs the dashboard on my Windows PC
  I want each release on main to build an installer on GitHub and the app to offer it to me
  So that I never have to pull and rebuild by hand to get the latest version

  Scenario: A release on main makes a new installer
    Given a release pull request has merged into main and the Version tag workflow tagged it
    When the release build workflow finishes
    Then the repo's Releases page has a release named for that tag
    And it holds a Windows installer and a latest.json file

  Scenario: The app offers the new version when it starts
    Given the installed app is older than the newest release
    When I open the app
    Then a dialog asks "Update now?" and names the new version
    And choosing Update installs it and the app opens again on the new version

  Scenario: I can say not now
    Given the dialog asks "Update now?"
    When I choose Not now
    Then the app opens as normal on the version I have
    And it asks again the next time I open it

  Scenario: No internet, or no newer version
    Given the app is already on the newest release, or the PC has no internet
    When I open the app
    Then the app opens as normal with no dialog and no error

  Scenario: An update with the wrong signature is refused
    Given a release whose update file was not signed with my key
    When I open the app
    Then the app does not install it and stays on the version I have

# Test script
# 1. A release on main makes a new installer: manual, once built: merge a release PR -> expect a GitHub Release with an .exe installer and latest.json.
# 2. The app offers the new version when it starts: manual on the Windows PC: install the older release, then open it -> expect "Update now?" with the new version, and after Update the app reopens on it.
# 3. I can say not now: manual: choose Not now -> expect the app as usual; close and open it -> expect the question again.
# 4. No internet, or no newer version: manual: open the newest version, then open it with Wi-Fi off -> expect no dialog and no error either time.
# 5. An update with the wrong signature is refused: automated Rust test "An update with the wrong signature is refused" (a latest.json signed with a throwaway test key, checked against the real public key) -> expect it refused.
