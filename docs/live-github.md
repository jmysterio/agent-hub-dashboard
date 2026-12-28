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

Every request is a GET. For each repository: the repository, branches, open and recently closed pull requests, their files, reviews and check runs, comments, issues, workflow runs, tags, and a handful of files (the story table (`docs/requirements/stories.md`) and feature files, `AGENT-HUB.md`, the `agents/` folder, the hub's `priorities.md` and adopter list). Two extras: `/user` for the connection test, and `/user/repos` for suggestions.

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

Measured with the real engine against two real repositories (`jmysterio/agent-hub`, 60 stories and 143 branches, and a small repository):

| | Requests | Notes |
|---|---|---|
| First sync of the hub | **156** (it was 276) | Counts against GitHub's 5,000 an hour. About 25 seconds, four requests at a time (about 60 seconds one at a time). Measured in the sandbox, yours will differ |
| First sync of a small repository | 10 | Unchanged |
| The same syncs again, nothing new on GitHub | 156 and 10, **all answered "not modified"** | GitHub does not count these against the hourly limit |

Where the hub's 156 go: 71 file reads (61 story files and the rest), 43 pull request file lists, 12 pages of the base branch's commit history, 10 branch compares, and 20 smaller ones.

**What I got wrong, and what the fix is.** I had assumed the first sync was dominated by one request per story file. Measuring showed half of it was branch compares: the hub has 143 branches and the app compared every one. 133 of those 142 compares came back empty, because the branch was already merged. Now the app reads the recent commit history of the branch it compares against (100 commits a request, at most 10 requests, stopping after two empty pages in a row). A branch whose tip is found there is provably already merged, so its compare would only say "0 ahead, no files", and it is skipped. A branch not found there is compared exactly as before, so the proof only ever skips, never guesses. This is also cheaper later: a compare against a moving branch changes whenever that branch moves, so the old approach re-fetched all of them after any new commit, where this one re-reads a dozen history pages.

**Proof it changed nothing.** Real hub, three runs: old code, new code, old code again. Every table (repositories, stories, pull requests, issues, branches including each branch's ahead count and changed files, workflow runs, releases, agents, sync state) is identical across all three once the columns that only record when a run happened are removed (`registered_at`, `parsed_at` and the rate-limit counter). Running the old code twice and getting the same answer is what shows GitHub did not change between runs. The small repository was identical too. `src/core/sync/branches.test.ts` checks the same equality on the fixtures, plus the limits (page cap, patience, a refusal) and that nothing outside what was proved is skipped. I broke each rule on purpose and the tests failed each time.

**The cache.** Each history page is 375 KB, and storing them whole would have grown the local cache by 3 MB. Only the commit ids are kept (52 KB for all twelve pages), so the cache is smaller than before (about 0.3 MB for compares and history, against 1.5 MB for compares).

**Four at a time.** Requests that do not depend on each other run together: the story files, the pull request file lists, the branch compares, and the reviews, check runs and comments of the open pull requests. At most four are on the wire at once (`DEFAULT_MAX_IN_FLIGHT` in `src/core/github/client.ts`, one place for the whole app). Same 156 requests, in a different order.

| First sync of the hub | One at a time | Four at a time |
|---|---|---|
| With the signed-in `gh` command as the transport | 59.3 s | 24.5 s |
| The real desktop app, through the Rust client | 62.7 s (one run) | 25.1 to 25.9 s (three runs, with two connection pool sizes) |

The Rust client needed no change. A larger connection pool made no measurable difference, so it was left alone.

**GitHub advises against this, so read this part.** GitHub's best-practice page says: "To avoid exceeding secondary rate limits, you should make requests serially instead of concurrently." Its hard cap is 100 at once, and it also limits the total response time per minute (90 seconds of CPU time per 60 of real time, which it says you can estimate from response times). Four at a time is a compromise, not a blessing from GitHub. What stands between that and a problem:

- **A secondary rate limit is obeyed.** GitHub answers 403 or 429 with a `retry-after` header. The app sends nothing until that many seconds have passed (60 if there is no header, which is GitHub's own advice), says so in the sync's error, and goes one at a time for the rest of the session.
- **A failure stops the queue.** If the network drops, GitHub rejects the credential or a rate limit hits, everything still waiting is cancelled, so the app does not send fifty more requests into the same wall.
- **The budget counts requests still on the wire.** The remaining-calls number only changes when an answer comes back, so with four in flight the app subtracts the three others before it decides it can afford one more. Answers that arrive out of order cannot raise the count: within a window it keeps the lowest.
- **A missing permission is asked about once.** The first pull request's reviews, check runs and comments go first, one each. If GitHub refuses one, the rest of that kind are skipped without being sent.

Nothing here has been tried against a real fine-grained token, and a secondary limit cannot be provoked on purpose, so the rails are tested against a stand-in GitHub only. If it misbehaves for you, set `DEFAULT_MAX_IN_FLIGHT` to 1 and requests go one at a time again.

**Proof it changed nothing.** Real hub, the original code (276 requests, one at a time), then this code one at a time and four at a time, then four at a time again: every table is identical in all of them (61 stories, 104 pull requests, 143 branches with their ahead counts and changed files, and the rest), the sync's warnings included. A second sync right after, with four at a time, was 156 of 156 "not modified". `src/core/sync/parallel.test.ts` checks the same on the fixtures, with answers delayed by different amounts so they arrive out of order, and that what is said about a failure comes out in branch order, not arrival order.

**What is still expensive, and what would cut it.** The 61 story files are needed (every story's title and fields come from its file). The 43 pull request file lists decide whether a merged pull request did build work; skipping them needs the classifier to say which ones cannot change an answer, and I have not done that. The time is no longer mostly waiting in line: 156 requests four at a time would be 39 rounds, and a sync takes about as long as 60 requests in a row would (24.5 s at the 0.38 s each that one at a time works out to), because some steps wait on the one before (the branch list, then the commit history, then the compares, then the story files). Starting the sections that depend on nothing earlier (issues, workflow runs, tags, reviews) while those run would fill the gaps. A higher limit would too, which is the one thing I would not do given the advice above.

**While it runs.** The top bar shows "Syncing agent-hub… 59 requests" (a count, because the total is not known in advance; the number is kept out of what a screen reader announces). Until a repository has had its first successful sync, the Attention panel and the Horizon say "waiting for the first sync" instead of "nothing needs you" and "all clear", which the app cannot know yet. A repository just added now appears at once as "Not synced yet" instead of after its sync ends. [Screenshot from the real desktop app](screenshots/desktop-sync-progress.png).

## What has been checked

On Linux, in this repository's tests and by hand:

- 30 Rust tests (17 for the GitHub client and token rules, with a local server standing in for GitHub), 165 TypeScript tests, 34 Gherkin scenarios. Each guarantee above was broken on purpose once to confirm a test notices.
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
