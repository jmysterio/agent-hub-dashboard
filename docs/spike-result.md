# Phase 0 spike result

Date: 2026-12-23. Machine: Linux cloud container (rustc 1.97.0, node 22.23.5, pnpm 10.28.0).
**Nothing here was run on Windows.** Every Windows claim lives in [`windows-checklist.md`](windows-checklist.md), unchecked.

This is the record of the Phase 0 spike, kept as it was. Later phases built the dashboard on top of it. Two things changed since: the database schema is now **version 2** (the quote below says version 1), and the System check panel is now the last, collapsed panel of the dashboard instead of the whole window. The desktop binary was launched again after the dashboard was built: it opened, created the database, synced the fixtures through the Rust SQLite commands and restored saved panel state after a restart. The credential self-test button was still not clicked in a window; only the Rust unit tests cover it.

## Verdict

The stack works on Linux. The one thing Linux cannot prove is Windows Credential Manager, so that part is built, isolated behind one Rust module, tested with a mock store, and handed to a checklist.

## What worked (run, with real output)

| Spike item | Result | How it was checked |
| --- | --- | --- |
| React renders | Works | Headless Chromium on the Vite build, and the real Tauri window under a virtual display. |
| Tauri 2 desktop shell | Builds and launches | `pnpm tauri build --debug --no-bundle` succeeded. The binary opened under `xvfb`, drew the console, and created `neon-ops.db` in the app data folder. |
| SQLite create and read | Works in both engines | vitest (sql.js, 6 tests) and the desktop window (rusqlite 3.55.0 bundled, "Schema version 1. Wrote and read one row."). Rust `db` tests: 5 pass, including rollback of a failed batch. |
| Local fixture display | Works | The System check panel loads `src/fixtures/spike/pulls.json` and shows the count. |
| Panel expand and collapse | Works | Playwright clicked the toggle: `aria-expanded` true, false, true. Body hidden and shown. |
| Credential command | Built and tested with a mock store | Rust tests: 5 pass. The window shows the in-memory store and labels it "not secure, development only". |

Commands and results:

```bash
pnpm test                          # 6 passed (sql.js adapter, migrations)
pnpm typecheck                     # clean
pnpm build                         # built, wasm and fonts bundled
cd src-tauri && cargo test --lib   # 10 passed (5 credentials, 5 db)
pnpm tauri build --debug --no-bundle   # binary at src-tauri/target/debug/neon-ops
```

## Not proven

- **Windows Credential Manager.** Linux builds use an in-memory store. The Windows code path is one `cfg(windows)` block calling `windows-native-keyring-store`. It has not been compiled for Windows, let alone run.
- **The credential self-test button in the desktop window.** I did not click it there (no input tool for the virtual display). The same logic is covered by Rust unit tests against the mock store.
- **WebView2.** Linux uses WebKitGTK. Rendering, fonts and the Horizon canvas can differ on Windows. See the checklist.
- **The NSIS installer.** `tauri.conf.json` targets `nsis`. I only built the bare debug binary (`--no-bundle`).

## Compatibility issues found

1. **`productName` cannot contain `/`.** The window title is `NEON//OPS`; the product name is `NEON-OPS`.
2. **The `keyring` crate changed shape.** Version 4 is a thin wrapper. The real API is `keyring-core` plus a store crate per platform. This build uses `keyring-core` 1.1.0 and `windows-native-keyring-store` 1.1.0 (Windows only). The spec's wording "keyring" still holds; the crate names differ.
3. **`tauri-plugin-sql` is on a 3.0 alpha** for its newest release, and its 2.x line pulls `sqlx`, a large dependency tree for four statements. I dropped it for two small Rust commands (`db_select`, `db_batch`) on `rusqlite` with bundled SQLite. See "Architecture adjustments".
4. **Linux system packages are needed to build Tauri:** `libwebkit2gtk-4.1-dev`, `librsvg2-dev`, `libayatana-appindicator3-dev`, `libxdo-dev`, `libsoup-3.0-dev`, `libjavascriptcoregtk-4.1-dev`, `pkg-config`. Windows needs none of them.
5. **A clean debug build is about 5 GB** in `src-tauri/target` (gitignored). Keep that in mind on small disks.
6. **TypeScript 7.1.2 and Vite 8.4.5** typecheck and build cleanly with this setup. No fallback to TypeScript 5 was needed.

## Is secure credential access viable?

Yes, by design, pending the Windows run.

- The webview never receives a secret. `credential_status` returns `{store, secure, token_present}`. `credential_selftest` round-trips a throwaway value under a different account name and never touches the `github-token` entry. A test asserts the report cannot contain the probe value.
- There is **no command that stores or returns the real token.** NEON//OPS v1 runs in fixture mode only, by the owner's decision. Live mode is a next step.
- The Tauri window capability file grants `core:default` only: no filesystem, shell, HTTP or SQL-plugin access. The CSP blocks outside connections.

## Architecture adjustments

- **`SqlDb` interface in the TypeScript core.** `select` and atomic `batch`. Two adapters: sql.js (tests, browser fixture build) and Tauri commands (desktop). The core never imports Tauri or React.
- **Rust owns only credentials and the SQLite file.** All parsing, lifecycle and sync stay in TypeScript, as the spec requires.
- **Migrations are append-only**, tracked by `PRAGMA user_version`, each in one atomic batch. A failed migration leaves the old version intact (tested).
- **Browser fixture build exists** alongside the desktop app. It runs the same core code on sql.js. That is how the screenshots and Playwright checks are taken.
- **Live GitHub transport is not built.** The core will define a `GitHubTransport` interface with a fixture implementation. A Rust `github_get` command that attaches the token is documented as the next step.

## Dependencies (exact versions)

JavaScript: see `package.json` (all pinned, no ranges). Rust: see `src-tauri/Cargo.lock`. Key ones: tauri 2.13.1, tauri-build 2.8.1, wry 0.58.2, rusqlite 0.44.0 (bundled SQLite 3.55.0), keyring-core 1.1.0, react 19.3.1, vite 8.4.5, typescript 7.1.2, vitest 5.1.2, sql.js 1.17.0.
