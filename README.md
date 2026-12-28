# NEON//OPS

A read-only operations console for [Agent Hub](https://github.com/jmysterio/agent-hub) and the GitHub repositories that use it. It answers one question first: **what needs me right now?** Then it shows where every story stands, which pull requests are open, and whether the pipelines are healthy.

It reads fixture data out of the box and your real GitHub repositories once you connect a read-only token in the desktop app.

It looks like an 80s science console on purpose: near-black glass, mono plates, amber for "needs you", a moonlit sea that turns to dusk when something is waiting.

![Dashboard with items needing attention: amber dusk](docs/screenshots/dashboard-dusk.png)

There is a second look, **Atmosphere**: the same data as a column of sky, garden, rock and sea. When a story moves, the weather changes. When one is finished, that repository's monitor changes its picture. Swap with the **Classic / Atmosphere** switch in the top bar; the app remembers which one you use. What everything means: [docs/design/atmosphere.md](docs/design/atmosphere.md).

![The Atmosphere look: lightning strikes as work starts on a story](docs/screenshots/atmosphere-lightning.jpg)

## Status, in plain words

**Works today (tested on Linux):**

- A complete dashboard. Out of the box it runs on made-up GitHub data (`demo/*` repositories): no network, no token.
- **Live GitHub** in the desktop app: save a fine-grained read-only token, press **Use live data**, add your repositories. The token lives in Rust and the credential store and never reaches the page. See [docs/live-github.md](docs/live-github.md).
- Sync engine with ETags and conditional requests, a SQLite cache, change detection, stale and failed states that keep showing the last good data.
- The story lifecycle engine: the exact six Agent Hub states, with a certainty level and the evidence behind every answer. 34 Gherkin scenarios.
- Panels: Horizon, Attention required, Pull requests, Repositories, Story lifecycle (Kanban), Lifecycle spectrum, Pipeline health, Release monitor, Agent status, Priorities (the list in Agent Hub's `priorities.md`, read only), System check.
- Two looks over the same data, Classic and Atmosphere, with a switch that is remembered.
- A desktop shell (Tauri 2) that stores everything in a local SQLite file. Built and launched on Linux. The browser build runs the same code on sql.js.

**Not done:**

- **Windows has not been tested.** Nothing in `docs/windows-checklist.md` is ticked. The Windows-only code (Credential Manager, Windows TLS and proxy settings) type-checks for a Windows target from Linux, but has never been linked or run. So live mode has not been tried with a real token, and on Linux the token is kept in memory only.
- **Live mode has been checked against real GitHub data without a token of its own**: public repositories, through the sandbox's pre-authenticated proxy. What that did and did not prove is in [docs/live-github.md](docs/live-github.md).
- Agent status always reads **Unknown**. Agents do not write events yet. See [docs/agent-events.md](docs/agent-events.md).
- No standalone Issues panel. `needs-decision` issues appear in Attention.
- No poll-interval setting in the UI. The default is 5 minutes.
- **Atmosphere has only been seen in Chromium on Linux with software graphics.** Not on Windows, not in the desktop window, and not on a real graphics card. It has no filters or story search; Classic does.

## Run it

You need Node 22 or newer and pnpm 10.

```bash
pnpm install --frozen-lockfile
pnpm dev            # browser, http://localhost:1420, fixture mode
```

pnpm 10 prints a warning that esbuild's build script was skipped. That is expected. Nothing needs it, and a clean clone installs, tests and builds without it.

The browser build keeps its database in IndexedDB, so panel state and cached data survive a reload. **Fixtures** in the top bar opens the fixture controls: simulate an API failure per repository, go offline, move the clock forward, start a build, mark a pull request ready or merge one upstream, reset. The last three are how to see the Atmosphere look react.

Desktop app. Linux needs the Tauri system packages first (`libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `build-essential`, `libssl-dev`, `libxdo-dev`). Windows needs Rust with the MSVC toolchain, Build Tools for Visual Studio and WebView2.

```bash
pnpm tauri dev
```

```bash
pnpm tauri build --debug --no-bundle
```

The second command leaves the binary at `src-tauri/target/debug/neon-ops`.

## Tests

```bash
pnpm typecheck
pnpm test
pnpm test:features
cd src-tauri && cargo test --lib
```

- `pnpm test`: 204 tests in 19 files. Sync, parsers, attention rules, ops panels, the dashboard view model, the live runtime and mode switch, the Rust transport bridge, and the UI rendered in jsdom on an in-memory database (selection, filters, failure, stale data, add and remove, token entry, switching to live and back, and both looks).
- `pnpm test:features`: 34 Gherkin scenarios, 290 steps. These are the lifecycle rules.
- `cargo test --lib`: 30 tests for the credential module (mock store), SQLite and the GitHub client (against a local server). One more, `live_smoke`, is marked ignored because it needs the network: `cargo test --lib live_smoke -- --ignored --nocapture`.

Last run on Linux: all pass.

## How it is put together

```
GitHub (or the fixture)  ->  TypeScript core  ->  SQLite  ->  React
```

- `src/core/` has no React and no Tauri. GitHub client, parsers, **lifecycle engine**, sync, attention rules, dashboard view model. React never calls GitHub and never decides a story's status.
- `src/core/lifecycle/` is the one function that places a story. Its rules are in [docs/lifecycle.md](docs/lifecycle.md), including where it differs from the product spec and why. A story it cannot place gets no status and lands in the Unclassified tray with the missing evidence listed.
- `src/core/db/` is a small `SqlDb` interface with two engines: sql.js (tests, browser) and Tauri commands over bundled `rusqlite` (desktop). Migrations are append-only.
- `src-tauri/` owns three things: the SQLite file, the credential store, and the GitHub requests. `credentials.rs` reports `token_present` and never returns a secret. `github.rs` makes read-only GETs to `api.github.com` with the token attached in Rust, after checking the path against an allow-list. The page names a path; it never sees the token or builds a URL.
- `src/fixtures/demo-world.ts` is the made-up GitHub. Everything in it is invented.
- `src/ui/` is React. `src/ui/waterScene.ts` is the Horizon (plain WebGL). It runs at 30 fps at most, pauses when hidden, draws one still frame under reduced motion, and falls back to a plain dark panel without WebGL. `src/ui/atmosphere/` is the second look; it is loaded only when used.

Decisions worth knowing:

- **Agent Hub's files win over the product spec** where they disagree about lifecycle states. There are exactly six states and no "In review".
- **No `tauri-plugin-sql`.** It was alpha and pulled in a large dependency. Two small commands over `rusqlite` do the same job.
- **One data source per mode.** Fixture mode and live mode share the tables. Switching clears the cached copy and remembers each mode's repository list.
- **Links open `https://github.com/*` only**, through a plugin scoped to that host. The window has no filesystem, shell or HTTP permission.
- **CI and releases follow Agent Hub.** `AGENT-HUB.md` names the version, [DEVOPS.md](DEVOPS.md) says what differs here.

## Pinned versions

Everything is pinned exactly in `package.json`, `pnpm-lock.yaml`, `Cargo.toml` and `Cargo.lock`.

| JavaScript | | Rust | |
|---|---|---|---|
| react, react-dom | 19.3.1 | tauri | 2.13.1 |
| typescript | 7.1.2 | tauri-build | 2.8.1 |
| vite | 8.4.5 | tauri-plugin-opener | 2.7.3 |
| vitest | 5.1.2 | rusqlite (bundled SQLite 3.55.0) | 0.44 |
| sql.js | 1.17.0 | keyring-core | 1.1.0 |
| @tauri-apps/api | 2.13.0 | windows-native-keyring-store (Windows only) | 1.1.0 |
| | | ureq (native-tls: Schannel on Windows, OpenSSL on Linux) | 3.6.0 |
| @tauri-apps/cli | 2.13.1 | | |
| @tauri-apps/plugin-opener | 2.7.3 | | |
| @cucumber/cucumber | 13.3.0 | | |
| playwright | 1.63.0 | | |
| jsdom | 31.3.0 | | |
| @testing-library/react, dom, user-event | 16.3.3, 10.4.2, 14.6.15 | | |

Fonts ship inside the app: IBM Plex Mono and Sans, and for Atmosphere Zen Dots 5.3.1 and Departure Mono 5.2.2. Nothing is fetched at run time.

## More screenshots

| | |
|---|---|
| ![Calm night: nothing needs you](docs/screenshots/dashboard-calm.png) | ![A repository failing to sync: last good data stays, labelled stale](docs/screenshots/stale-and-failed-sync.png) |
| Calm moonlit night when nothing needs you. | A sync fails: the bar says so, the data stays on screen. |

- The real desktop app in live mode on a public repository: [top of the dashboard](docs/screenshots/desktop-live.png) and [the Connection panel](docs/screenshots/desktop-connection.png), and [a first sync in progress](docs/screenshots/desktop-sync-progress.png). (Linux window under a virtual display, so the token store is the in-memory development one.)
- [Story card opened to show its evidence](docs/screenshots/kanban-evidence.png)
- [Whole page](docs/screenshots/dashboard-full.jpg) and [an 820 px wide window](docs/screenshots/narrow-820.jpg)
- [The whole Atmosphere page](docs/screenshots/atmosphere-full.jpg)
- [Horizon at dusk](docs/screenshots/horizon-dusk.png) and [Horizon at night](docs/screenshots/horizon-calm.png)

These are screenshots of our own interface. Unless a line says "desktop app", they are the browser build on fixture data, taken in Chromium.

## Next steps

In order:

1. **Run `docs/windows-checklist.md`** on a Windows machine, sections 4 and 7 first: Credential Manager, Schannel TLS, and a real fine-grained token. Tick it honestly.
2. **Make the first live sync cheaper still.** It is 156 requests for the hub, down from 276, and about 25 seconds instead of 60 now that four run at a time. What is left: the 43 pull request file lists need a rule for which ones cannot change an answer, and sections that wait on nothing could start earlier. GitHub advises making requests one at a time, so the limit of four is a compromise with its own safeguards. Read [docs/live-github.md](docs/live-github.md#what-it-costs) before raising it.
3. **Agent events.** Agent Hub adopts the comment marker in [docs/agent-events.md](docs/agent-events.md), then the app parses it and the Agent status panel stops saying Unknown.
4. **A poll-interval setting, an Issues panel, and a release-gate view** once Agent Hub documents the gate comment format. It is not documented today, so gate failures only show as failed checks.
5. **A Windows runner in CI** that runs `pnpm tauri build --debug --no-bundle`. Today CI runs on Linux only.
6. An NSIS installer build and signing.

## Docs

- [docs/spec.md](docs/spec.md): the product spec this was built from.
- [docs/live-github.md](docs/live-github.md): how live mode works, what protects the token, what it costs, what was checked.
- [docs/lifecycle.md](docs/lifecycle.md): story lifecycle rules and decisions.
- [docs/agent-events.md](docs/agent-events.md): proposed agent event schema.
- [docs/spike-result.md](docs/spike-result.md): what the Phase 0 technology spike proved and did not.
- [docs/windows-checklist.md](docs/windows-checklist.md): exact steps to verify on Windows. All unchecked.
- [docs/design/atmosphere.md](docs/design/atmosphere.md): the second look, what each picture means and its rules.
- [docs/requirements/](docs/requirements/): stories, in Agent Hub's format.
- [docs/design/references/](docs/design/references/): the visual system, concept, states and Horizon sheets.
