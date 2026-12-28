# DEVOPS.md

This repo follows Agent Hub (`jmysterio/agent-hub`); `AGENT-HUB.md` names the version it uses. Branches, features, releases and deploys: Agent Hub's `devops/template/DEVOPS.md`. Stories and agents: Agent Hub's `AGILE-PROCESS.md`. Only this repo's own rules are below; anything else goes into Agent Hub, not here.

## What's different here

- **pnpm, not npm.** The exact version is in `package.json`. Before a push: `pnpm typecheck`, `pnpm test`, `pnpm test:features`, and `cargo test --lib` in `src-tauri` when Rust changed.
- **No `scripts/deploy.ps1`.** This is a desktop app, not a server. "Deploy" means building it from `main` on the laptop with `pnpm tauri build` and installing the result.
- **Rust tests run in CI only when `src-tauri/` changed**, and only on pull requests into `main` and on `main` itself. Compiling Tauri takes minutes, so it runs only when needed. This repo stays public (owner's call, 2026-12-28), so its Actions minutes are free and the app's auto-update can read its releases.
- **The release gate is in dry run** (`.github/release-gate.json`): it comments what it would do and merges nothing. The owner flips `dry_run` when they trust it.
- **Two looks, one app.** Classic and Atmosphere show the same data. A change to what the dashboard knows goes in `src/core/`, so both looks get it.
- **Extra sensitive files**, on top of Agent Hub's list: the token and network code in `src-tauri/`, and the database migrations.

## Turn the hooks on (once per clone)

`git config core.hooksPath .githooks`
