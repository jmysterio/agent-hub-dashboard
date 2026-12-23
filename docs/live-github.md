# Live GitHub

NEON//OPS can read your real repositories instead of the made-up ones. It only ever reads. This page says how to turn it on, what protects the token, what it costs in requests, and what has and has not been checked.

## Turn it on

You need the **desktop app**. The browser build stays on fixtures: a web page cannot keep a token out of reach of other scripts.

1. Click the **Fixture mode** chip in the top bar. The **Connection** panel opens.
2. Make a **fine-grained** token on GitHub, with read-only access to just the repositories you want to watch. The panel links to GitHub's token form, pre-filled (name, 60-day expiry, five permissions). Permissions, all **Read-only**: Metadata, Contents, Pull requests, Issues, Actions. GitHub cannot pre-fill the repository list, so you choose it. There is no Checks permission on personal fine-grained tokens (see below).
3. Paste it and press **Save and test**. The field empties as soon as you press the button. The panel says who the token belongs to and when it expires.
4. Press **Use live data** and confirm. The demo data is cleared from the app (your demo repository list is remembered). Add the repositories you want from the list under Repositories, or type `owner/name`.
5. **Back to fixture data** undoes it. Your live repository list is remembered too.

A classic token also works, but classic tokens that can read private repositories can also write. The panel warns when it sees one. Prefer fine-grained.

## What protects the token

| Guarantee | How | Proved by |
|---|---|---|
| The token is never on screen or in page state after saving | The field is emptied before the request is sent | UI test, which fails if the line is removed |
| The page never reads the token back | No command returns it. `github_get` and `github_check` read it inside Rust only | Rust tests: status and reports contain no secret |
| It is stored in Windows Credential Manager | `keyring-core` with `windows-native-keyring-store` | **Not yet run on Windows.** Checklist section 4 and 7 |
| It is not in the database | The credential is never passed to the database code | UI and runtime tests scan `app_meta` |
| It goes only to api.github.com | The host is a constant. The page sends a path, never a URL | Rust test: a refused path opens no connection |
| Only read paths are reachable | A path allow-list: `/repos/{owner}/{name}/...`, `/user`, `/user/repos`, `/rate_limit`. No `..`, no encoded dots, no `//` | Rust tests, with 22 refused examples. Adding `/user/keys` to the list makes a test fail |
| GET only | There is no other method in the code | Code review: one `agent.get` call |
| Redirects cannot carry it elsewhere | Redirects are not followed | Rust test with a second server that must never be contacted. Turning redirects on makes it fail |
| The page cannot reach GitHub itself | The window's content security policy allows no outside network | `tauri.conf.json` |
| Errors never contain it | Error text is written by us. Request headers are never echoed | Rust test with an unreachable server |
| Response headers are filtered | Only ETag, Link, Retry-After and rate-limit headers pass | Rust test: `Set-Cookie` is dropped |
| A huge or non-JSON answer cannot flood the screen | 8 MiB cap. An HTML error page becomes one short sentence | Rust tests |

## What it reads

Every request is a GET. For each repository: the repository, branches, open and recently closed pull requests, their files, reviews and check runs, comments, issues, workflow runs, tags, and a handful of files (the story table (`docs/requirements/stories.md`) and feature files, `AGENT-HUB.md`, the `agents/` folder, the hub's adopter list). Two extras: `/user` for the connection test, and `/user/repos` for suggestions.

### Which permission each request needs

Mapped from GitHub's own data (`github/docs`, `fine-grained-pat-permissions.json`), request by request:

| Request | Permission |
|---|---|
| repository, tags, `/user/repos` | Metadata |
| branches, file contents, compare | Contents |
| pull requests, their files and reviews | Pull requests |
| issues | Issues |
| PR comments | Issues **or** Pull requests |
| workflow runs | Actions |
| `/user`, `/rate_limit` | none |
| **check runs** | **not listed for fine-grained tokens** |

Check runs are the one gap. GitHub's list has no Checks permission and no check-runs route for personal fine-grained tokens, so the app expects that a private repository may refuse them. I could not confirm what GitHub actually does, because the only credential here is the sandbox's own. So the app is built to cope either way:

- A refusal on an optional request (issues, workflow runs, check runs, comments) is a **note** on that repository, not a failed sync. The Repositories panel shows it under the repository ("1 note from the last sync").
- Per-pull-request requests are asked **once**. After a refusal the rest are skipped, instead of one refused call per pull request.
- If check runs are refused, CI state is read from **workflow runs** on each pull request's head commit (the newest run of each workflow counts, so a re-run replaces the failure it retried). That only covers the latest 50 runs in the repository, so an older pull request may show no CI state. The note says so.
- A refusal on a **required** request (the repository, branches, pull requests) fails that repository's sync and says which permissions to check. A credential GitHub rejects (401) or a rate limit stops the whole sync.

Tests: `src/core/sync/permissions.test.ts`. I broke the fallback and the ask-once rule on purpose, and the tests failed each time.

## What it costs

Measured with the real engine against two public repositories (`jmysterio/agent-hub`, 60 stories, and a small repository):

| | Requests | Notes |
|---|---|---|
| First sync of the hub | 277 | One request per story file. The first sync counts against GitHub's 5,000 an hour |
| First sync of a small repository | 10 | |
| The same syncs again | 277 and 10, **all answered "not modified"** | GitHub does not count these against the hourly limit |

So the first sync of a big repository is slow and a poll after that is fast and free. Syncs run in the background one repository at a time, and the app stops asking when fewer than five calls are left until the limit resets (the top bar says when).

## What has been checked

On Linux, in this repository's tests and by hand:

- 30 Rust tests (17 for the GitHub client and token rules, with a local server standing in for GitHub), 140 TypeScript tests, 34 Gherkin scenarios. Each guarantee above was broken on purpose once to confirm a test notices.
- The Rust client against the real api.github.com, no token sent by it: status 200, an ETag, a real 304 on the conditional request, list and file routes. `cargo test --lib live_smoke -- --ignored --nocapture`.
- The real sync engine against real data, with the `gh` command line as the transport (so this run did not exercise the Rust client): the hub and a second repository synced with no warnings, 60 stories placed, a repeat sync fully cached.
- The Windows-only code type-checks. `cargo check --lib --target x86_64-pc-windows-gnu`, run from Linux with the MinGW cross compiler, compiled `windows-native-keyring-store` (Credential Manager), `schannel` (Windows TLS) and `winreg` (Windows proxy settings) together with our code. That is a compile check on the GNU toolchain only: not MSVC, not linked, not run.
- The real desktop binary, in live mode, on a public repository: it booted from the database, restored the repository, synced it through the Rust `github_get` command, and wrote 7 cached responses, all with ETags, and no credential-like text anywhere in the database. The top bar showed the real rate limit that came back through Rust. Screenshots: `docs/screenshots/desktop-live.png` and `desktop-connection.png`. To get there I put the database into the state the **Use live data** button leaves it in, with a script, because nothing here can click inside the window.

Not checked, and why:

- **Running** on Windows: Credential Manager, Schannel TLS and the Windows proxy settings compile (above) but have never executed. No Windows machine here. Checklist sections 4 and 7.
- **A fine-grained token**: nobody should paste one into this session. Checklist section 7.
- **Saving a token through the window by clicking**: no way to click in the Linux test window. The panel is tested in jsdom against a stand-in for the Rust bridge, and the Rust commands are tested directly. The two have not been joined by a real click.
- **Private repositories**, **organisation-owned repositories with SSO**, **GitHub Enterprise Server**: not tried. The host is fixed to api.github.com, so Enterprise would need a deliberate change.

## Known limits

- The hub is recognised by name (`agent-hub`), as it is in fixture mode.
- Removing a repository only removes it from this app.
- Live mode keeps one set of tables. Switching modes clears the cached data (a copy, never the source of truth) and remembers each mode's repository list.
- There is no setting for the poll interval yet. The default is five minutes.
