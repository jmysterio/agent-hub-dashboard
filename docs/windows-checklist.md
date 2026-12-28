# Windows checklist

**Status: not run.** Nothing below has been done on Windows. This build was made on Linux. Tick a box only after you ran the command and saw the stated result. If a result differs, write what you saw next to the box and open an issue.

Tested path to follow: a clean Windows 10 or 11 machine, x64, with WebView2 (preinstalled on Windows 11, and on current Windows 10).

## 0. Prerequisites

- [ ] Install Rust: <https://rustup.rs>, choose the MSVC toolchain. Run `rustc --version`. Expect 1.92 or newer.
- [ ] Install Visual Studio Build Tools with the "Desktop development with C++" workload.
- [ ] Install Node.js 22 or newer. Run `node --version`. Expect `v22.x` or higher.
- [ ] Install pnpm 10: `npm install -g pnpm@10.28.0`. Run `pnpm --version`. Expect `10.28.0`.
- [ ] Confirm WebView2 is present: Settings, Apps, "Microsoft Edge WebView2 Runtime" is listed.

## 1. Clone and install

```powershell
git clone https://github.com/jmysterio/agent-hub-dashboard.git
cd agent-hub-dashboard
pnpm install --frozen-lockfile
```

- [ ] `pnpm install` finishes with no errors. Expect the lockfile to stay unchanged (`git status` shows a clean tree).

## 2. Tests that do not need a window

```powershell
pnpm typecheck
pnpm test
pnpm test:features
cd src-tauri
cargo test --lib
cd ..
```

- [ ] `pnpm typecheck` prints no errors.
- [ ] `pnpm test` ends with all tests passed. Linux run: see the README for the current count.
- [ ] `pnpm test:features` ends with all scenarios passed.
- [ ] `cargo test --lib` ends with `test result: ok`. On Linux this was 30 passed and 1 ignored (the ignored one needs the network, see section 7). The credential tests use the mock store even on Windows, so they prove the logic only, not Credential Manager.

## 3. Build and launch the desktop app

```powershell
pnpm tauri build --debug --no-bundle
.\src-tauri\target\debug\neon-ops.exe
```

- [ ] The build finishes with "Built application at: ...\neon-ops.exe".
- [ ] A window titled `NEON//OPS` opens, about 1440 by 900, dark, showing the dashboard in **Fixture mode** (the violet "Fixture mode" chip in the top bar). Within a few seconds the top bar says "Synced just now".
- [ ] Scroll to the bottom and press **Expand** on the **System check** panel. It is collapsed by default but must always stay reachable.
- [ ] In System check, "Desktop shell" shows a filled lamp: "Running inside a Tauri window."
- [ ] "SQLite create and read" shows a filled lamp and "Schema version 2. Wrote and read one row."
- [ ] The database file exists: `%APPDATA%\dev.neonops.console\neon-ops.db`.
- [ ] "Credential store" says **Windows Credential Manager** and does not say "in-memory". If it says in-memory, the Windows code path did not compile in. Stop and report.

## 4. Windows Credential Manager (the part Linux could not prove)

Open the app, then System check, then **Run credential self-test**.

- [ ] Five steps are listed, all with a filled lamp: `open entry`, `write`, `read back`, `delete`, `gone after delete`.
- [ ] The line above them says the store is `Windows Credential Manager` and the self-test passed.
- [ ] While the app is open you may open Control Panel, Credential Manager, Windows Credentials. Expect no lasting `selftest` entry for service `neon-ops` after the test (the test deletes it).
- [ ] Run the self-test twice in a row. Both runs pass.
- [ ] Nothing in the window, in `neon-ops.db`, or in the console output contains a secret. (The self-test value is `neon-ops-selftest-<number>`. It is not shown anywhere.)

Optional, to prove `token_present` flips. Do this only with a throwaway value, never a real token:

```powershell
cmdkey /generic:github-token.neon-ops /user:github-token /pass:throwaway-not-a-token
```

- [ ] Restart the app. "Credential store" reads "GitHub token stored: yes".
- [ ] Remove it: `cmdkey /delete:github-token.neon-ops`. Restart. It reads "GitHub token stored: no".

The target name `github-token.neon-ops` is what `windows-native-keyring-store` builds from user `github-token` and service `neon-ops` with its default settings (`<user>.<service>`). If the optional step shows "no" after adding the entry, the naming differs: record the real target name from Credential Manager and report it.

## 5. Look and feel on WebView2

- [ ] Fonts render as IBM Plex Mono and IBM Plex Sans (they ship inside the app, nothing is fetched).
- [ ] Panels expand and collapse, and several can stay open at once.
- [ ] Collapse **Attention required**, tick two repositories in **Repositories**, close the app, start it again. The same panels are collapsed and the same two repositories are ticked, and data shows immediately, before any refresh. (This proves the real database file keeps UI state and cached data.)
- [ ] Press **Fixtures**, switch on "orbit-watch" under "Simulate GitHub API failure", press **Refresh**. The top bar says "Sync failed for 1 repository. Showing last good data" and the data stays on screen. Switch it off and refresh to recover.
- [ ] Click the link on any Attention item (for example **PR #12**, with "Opens pull request on GitHub" under it). Your default browser opens the matching `github.com` page. (The desktop app may open only `https://github.com/*`.)
- [ ] Remove a repository (**Remove**, then **Confirm remove**), close and restart the app. It stays removed. Add it back from "Available in the fixtures".
- [ ] The Horizon panel draws a moonlit sea with a starburst and it moves slowly. With items needing attention (the default fixtures) it is amber dusk. Tick only `clean-slate` in Repositories and it eases to a calm blue-grey night with "All clear". If WebGL is unavailable, it shows a plain dark panel and the rest still works.
- [ ] In **Atmosphere**, open **Fixtures**, press **Start building Telemetry export**, then **Refresh**, and straight away cover the whole window with another one (then again with the window minimised). Wait ten seconds and come back. The ball is still on its way, and the news line is still in the top bar. If it already finished, Windows did not tell the app it was covered: report it.
- [ ] Text is readable at 100 percent and 150 percent Windows display scaling.
- [ ] With "Animation effects" off in Windows settings, the Horizon shows a still frame.

## 6. Installer (optional)

```powershell
pnpm tauri build
```

- [ ] An NSIS installer appears under `src-tauri\target\release\bundle\nsis\`.
- [ ] It installs, launches, and uninstalls cleanly.

## 7. Live GitHub (needs a real token, so only you can run this)

Read [live-github.md](live-github.md) first. Use a **fine-grained, read-only** token limited to one or two repositories. Never paste a token into a chat, an issue or this file.

Network check, no token needed:

```powershell
cd src-tauri
cargo test --lib live_smoke -- --ignored --nocapture
cd ..
```

- [ ] It ends with `test result: ok. 1 passed` and prints a line starting `live smoke:` with `repo 200, conditional 304`. This proves the Rust client reaches api.github.com through Windows' own TLS (Schannel) and your proxy settings. If it says "The secure connection ... failed", a proxy or antivirus is inspecting traffic and its root certificate is not trusted by Windows. Report the exact message.

In the app:

- [ ] Click the **Fixture mode** chip in the top bar. The **Connection** panel opens and scrolls into view. The token field hides what you type.
- [ ] Paste the token, press **Save and test**. The field empties at once. The panel says "Connected as <your GitHub login>." and shows the expiry date and requests left. A token you mistype says "GitHub does not accept this token."
- [ ] **Use live data** unlocks only after a successful test. It asks you to confirm. After confirming, the top-bar chip reads **Live**, the Fixtures button is gone, and Repositories says "No repositories yet".
- [ ] In Repositories, your repositories appear under "Your repositories on GitHub". Click one. It is added and syncs. Its stories, pull requests and runs match what github.com shows.
- [ ] Type `owner/does-not-exist`. The panel says GitHub can't see it and nothing is added.
- [ ] Close and restart the app. It starts in **Live** mode, with data on screen at once, and syncs without asking for the token again. (This proves the token persisted in Windows Credential Manager.)
- [ ] Open Credential Manager, Windows Credentials. There is one entry for `neon-ops` / `github-token`. Nothing in `%APPDATA%\dev.neonops.console\neon-ops.db` contains the token (open it with any SQLite viewer and search for the first characters of your token).
- [ ] **Test connection** works again. **Remove token** empties Credential Manager's entry and the next sync fails with "GitHub did not accept the credential" rather than crashing.
- [ ] **Back to fixture data** asks to confirm, then shows the made-up repositories again. Going **Use live data** a second time brings your repository list back.
- [ ] With a classic token that has the `repo` scope, the panel warns that it can change repositories.
- [ ] Create the token from the **token form** link in the Connection panel. The form opens with name `NEON-OPS read-only`, a 60-day expiry and exactly five permissions set to Read-only: Metadata, Contents, Pull requests, Issues, Actions. Resource owner is your account and Repository access is empty until you choose "Only select repositories". **Note anything that differs** (a missing or renamed permission, a different default), because the pre-filled link was built from GitHub's documentation and never opened with a real account.
- [ ] After the first sync, open the **Repositories** panel. A repository with a "note from the last sync" says what GitHub refused. Write down the exact text. The one expected is "check runs: not readable with this token", followed by "CI state comes from workflow runs". If there is no note, check runs worked with your token. Either result is fine and useful to know.
- [ ] Add your first repository and watch the top bar. It should read "Syncing <name>… N requests", counting up, then "Synced just now". While it runs, Repositories shows the repository as "Not synced yet", the Horizon says "Waiting for the first sync", and Attention says "Nothing is known yet…" (never "All clear" or "Nothing needs you"). Write down how long the first sync of `agent-hub` took (about 25 seconds is what the sandbox saw, four requests at a time), and the final request count (expect about 156).
- [ ] With a real fine-grained token, add the hub and let the first sync finish. It should end "Synced just now" with no note about a secondary rate limit. If the **Repositories** panel shows a note saying GitHub asked the app to slow down, write down the exact text: the app is meant to wait and then go one request at a time, and that is the thing to confirm on a real account.
- [ ] After the first sync, press **Refresh**. It should finish much faster, because unchanged data comes back as "not modified".

## Report back

Paste the output of sections 2 to 4 and 7, your answers for sections 5 and 7, plus anything that did not match, into a new issue on `jmysterio/agent-hub-dashboard`.
