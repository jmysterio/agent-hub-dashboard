#!/usr/bin/env bash
# Release gate: looks at a feature PR into a release branch, then either merges it
# (every gate check passed) or leaves one comment saying what stopped it. It also puts
# the needs-approval labels on visual and sensitive PRs, and opens a bug issue for a red check.
# Rules: agents/release-manager.md in Agent Hub. Settings: .github/release-gate.json.
# Needs gh (signed in through GH_TOKEN), jq and GNU date. Usage: release-gate.sh <pr-number>
set -euo pipefail

MARKER='<!-- release-gate -->'

# Every gate check, in the order they run. A check counts as built once a function
# named check_<name> exists. Until every one is built, the gate only reports.
ALL_CHECKS=(no_ci base ci reviews qa screenshots current sensitive approval merge_order)

problems=()
after_notes=()
pr_json=""
no_ci=0

log() { printf '%s\n' "$*" >&2; }

# setting <key> <default>: a value from the settings file, or the default.
setting() {
  if [ ! -f "$CONFIG" ]; then printf '%s\n' "$2"; return; fi
  jq -r --arg k "$1" --arg d "$2" 'if has($k) then .[$k] else $d end | tostring' "$CONFIG"
}

load_pr() { pr_json="$(gh api "repos/$REPO/pulls/$PR")"; }
pr_field() { jq -r "$1" <<<"$pr_json"; }

# Only open PRs from feature/... in this repo into release/... are ever looked at, and
# into main, which fails the base check (a feature never goes straight into main).
eligible() {
  local base
  base="$(pr_field .base.ref)"
  [ "$(pr_field .state)" = open ] || return 1
  [[ "$(pr_field .head.ref)" == feature/* ]] || return 1
  [[ "$base" == release/* || "$base" == main ]] || return 1
  [ "$(pr_field .head.repo.full_name)" = "$REPO" ] || return 1
  # A draft isn't finished: its checks haven't run. The gate looks once it's marked ready.
  [ "$(pr_field '.draft // false')" != true ] || return 1
}

# seconds_until_first_look <opened-at ISO time> <now, epoch seconds> <minutes>
seconds_until_first_look() {
  local opened left
  opened="$(date -u -d "$1" +%s)"
  left=$(( opened + $3 * 60 - $2 ))
  if (( left > 0 )); then echo "$left"; else echo 0; fi
}

# One gate comment per PR: edit the gate's earlier comment if there is one.
post_comment() {
  local body="$1"$'\n\n'"$MARKER" bot id
  bot="${GATE_BOT_LOGIN:-github-actions[bot]}"
  id="$(gh api "repos/$REPO/issues/$PR/comments?per_page=100" |
    jq -r --arg m "$MARKER" --arg bot "$bot" \
      '[.[] | select(.user.login == $bot and (.body | contains($m)))] | last | .id // empty')"
  if [ -n "$id" ]; then
    gh api -X PATCH "repos/$REPO/issues/comments/$id" -f body="$body" >/dev/null
  else
    gh api -X POST "repos/$REPO/issues/$PR/comments" -f body="$body" >/dev/null
  fi
}

# required_checks: the names of the checks that must pass, from the settings file.
required_checks() {
  if [ -f "$CONFIG" ]; then jq -r '.required_checks // [] | .[]' "$CONFIG"; fi
}

# check_runs_for <sha>: every check run on a commit, as JSON.
check_runs_for() { gh api "repos/$REPO/commits/$1/check-runs?per_page=100"; }

# No CI: a repo with no listed checks, or a commit with no checks at all, never
# auto-merges. An empty green never counts as a pass.
check_no_ci() {
  local own runs
  if [ -z "$(required_checks)" ]; then
    problems+=("No CI here, merge by hand: the required checks aren't listed in \`$CONFIG\`.")
    no_ci=1; return 0
  fi
  own="${GATE_JOB_NAME:-Release gate}"
  runs="$(check_runs_for "$(pr_field .head.sha)")"
  if [ "$(jq --arg own "$own" '[.check_runs[] | select(.name != $own)] | length' <<<"$runs")" = 0 ]; then
    problems+=("No CI here, merge by hand: no checks ran on this commit.")
    no_ci=1
  fi
}

# Base: the PR goes into the open release branch: the newest release/* branch (by
# name, so release/2026-01-01b comes after release/2026-01-01), and one whose release
# PR hasn't merged into main yet. Never main, never an older release branch.
check_base() {
  local base refs newest merged
  base="$(pr_field .base.ref)"
  if [[ "$base" != release/* ]]; then
    problems+=("Base: this pull request goes into \`$base\`. A feature goes into the open release branch, never \`main\`. Change its base branch.")
    return 0
  fi
  if ! refs="$(gh api "repos/$REPO/git/matching-refs/heads/release/")"; then
    problems+=("Base: the gate couldn't list the release branches, so it can't tell whether \`$base\` is the open one. Re-run the gate.")
    return 0
  fi
  newest="$(jq -r '.[].ref | sub("^refs/heads/"; "")' <<<"$refs" | LC_ALL=C sort | tail -1)"
  if [ "$base" != "$newest" ]; then
    problems+=("Base: \`$base\` isn't the open release branch: \`$newest\` is. Change the base branch to \`$newest\`.")
    return 0
  fi
  if ! merged="$(gh api "repos/$REPO/pulls?state=closed&base=main&head=${REPO%%/*}:$base&per_page=100" |
    jq '[.[] | select(.merged_at != null)] | length')"; then
    problems+=("Base: the gate couldn't tell whether \`$base\` already merged into \`main\`. Re-run the gate.")
  elif [ "$merged" != 0 ]; then
    problems+=("Base: \`$base\` already merged into \`main\`, so it's closed. Justin cuts a new release branch; then change the base branch to it.")
  fi
}

# open_check_issue <check name> <how it ended>: a red required check opens a "bug"
# issue naming it, so the work goes back through the loops. Never two open at once.
open_check_issue() {
  local title found sha
  title="Release gate: \`$1\` failed on pull request #$PR"
  sha="$(pr_field .head.sha)"
  if ! found="$(gh api "repos/$REPO/issues?state=open&labels=bug&per_page=100" |
    jq --arg t "$title" '[.[] | select(.title == $t)] | length')"; then
    problems+=("Issue: the gate couldn't read the open issues, so it didn't open one for \`$1\`.")
    return 0
  fi
  [ "$found" = 0 ] || return 0
  if ! gh api -X POST "repos/$REPO/issues" -f title="$title" -f 'labels[]=bug' \
    -f body="**Release gate**"$'\n\n'"The required check \`$1\` ended as $2 on commit $sha of $(pr_field .html_url). Nothing merges until it's green. The work goes back to Jesse on the same branch (\`AGILE-PROCESS.md\`, section 6). Close this issue once the check is green." >/dev/null; then
    problems+=("Issue: the gate couldn't open a \`bug\` issue for \`$1\`. Open one by hand.")
  fi
}

# CI: every required check passed on the PR's latest commit. Waits while any is
# still running or hasn't started, up to max_wait_minutes, then says which.
check_ci() {
  local sha deadline runs run name minutes
  local -a required pending failed missing
  if (( no_ci )); then return 0; fi
  mapfile -t required < <(required_checks)
  sha="$(pr_field .head.sha)"
  minutes="$(setting max_wait_minutes 20)"
  deadline=$(( $(date -u +%s) + minutes * 60 ))
  while :; do
    runs="$(check_runs_for "$sha")"
    pending=(); failed=(); missing=()
    for name in "${required[@]}"; do
      run="$(jq -c --arg n "$name" '[.check_runs[] | select(.name == $n)] | sort_by(.id) | last // empty' <<<"$runs")"
      # "skipped" is the run from while it was a draft: the real one hasn't started yet.
      if [ -z "$run" ] || [ "$(jq -r .conclusion <<<"$run")" = skipped ]; then missing+=("$name")
      elif [ "$(jq -r .status <<<"$run")" != completed ]; then pending+=("$name")
      elif [ "$(jq -r .conclusion <<<"$run")" != success ]; then failed+=("$name|$(jq -r .conclusion <<<"$run")")
      fi
    done
    if (( ${#failed[@]} > 0 )) || (( ${#pending[@]} + ${#missing[@]} == 0 )) || (( $(date -u +%s) >= deadline )); then break; fi
    log "Waiting for: ${pending[*]} ${missing[*]}"
    sleep "$(setting poll_seconds 30)"
  done
  for name in "${failed[@]}"; do
    problems+=("CI: \`${name%%|*}\` ended as ${name#*|} on this commit. Fix it and push.")
    open_check_issue "${name%%|*}" "${name#*|}"
  done
  if (( ${#failed[@]} > 0 )); then return 0; fi
  for name in "${pending[@]}"; do
    problems+=("CI: stopped waiting after $minutes minutes. \`$name\` was still running. Re-run the gate once it finishes.")
  done
  for name in "${missing[@]}"; do
    problems+=("CI hasn't run on the latest commit: no \`$name\` check yet. Re-run the gate once it has run.")
  done
}

# tests_section: the PR's "Tests that actually ran" text, minus HTML comments,
# blank lines and bare dashes. Empty means nothing was listed.
tests_section() {
  pr_field '.body // ""' | tr -d '\r' | awk '
    /^## / { in_tests = ($0 ~ /^## Tests that actually ran/); next }
    in_tests { print }' |
    perl -0pe 's/<!--.*?-->//gs' | grep -vE '^[[:space:]]*-?[[:space:]]*$' || true
}

# Reviews: a "Ponytail review:" comment by the repo owner that names the PR's
# latest commit (or "Code review:" from a session without Ponytail), and a real
# "Tests that actually ran" section. The review line may follow an agent's name line.
# Agents post from the owner's account, so this is proof a review ran, not of who ran it.
check_reviews() {
  local sha owner found
  sha="$(pr_field .head.sha)"
  owner="${REPO%%/*}"
  found="$(gh api "repos/$REPO/issues/$PR/comments?per_page=100" |
    jq -r --arg owner "$owner" --arg sha "$sha" --arg short "${sha:0:7}" '
      [.[] | select(.user.login == $owner)
           | select(.body | test("(^|\\n)\\s*(Ponytail|Code) review:"))
           | select((.body | contains($sha)) or (.body | test("\\b" + $short + "\\b")))]
      | length')"
  if [ "$found" = 0 ]; then
    problems+=("Reviews: no \`Ponytail review:\` or \`Code review:\` comment names commit ${sha:0:7}. Run \`/ponytail-review\` (or \`/code-review\` where Ponytail isn't installed) on the latest commit and post its comment.")
  fi
  if [ -z "$(tests_section)" ]; then
    problems+=("Reviews: the \"Tests that actually ran\" section is empty. List the commands that ran and their results.")
  fi
}

# QA: Hyma's report on the PR's latest commit, a comment by the repo owner's
# account with a "QA result: pass" or "QA result: fail" line. The newest report
# that names the commit decides.
check_qa() {
  local sha owner result
  sha="$(pr_field .head.sha)"
  owner="${REPO%%/*}"
  result="$(gh api "repos/$REPO/issues/$PR/comments?per_page=100" |
    jq -r --arg owner "$owner" --arg sha "$sha" --arg short "${sha:0:7}" '
      [.[] | select(.user.login == $owner)
           | select(.body | test("(^|\\n)\\s*QA result:"))
           | select((.body | contains($sha)) or (.body | test("\\b" + $short + "\\b")))]
      | last
      | if . == null then "none"
        elif (.body | test("(^|\\n)\\s*QA result:\\s*pass\\b")) then "pass"
        else "fail" end')"
  case "$result" in
    pass) ;;
    none) problems+=("QA: no report from Hyma names commit ${sha:0:7}. She checks the latest commit, and her report (\`QA result: pass\`) is posted on the pull request.") ;;
    *) problems+=("QA: Hyma's newest report on commit ${sha:0:7} isn't a pass. The work goes back to Jesse.") ;;
  esac
}

# changed_files: every file the PR changes, one per line.
changed_files() {
  if [ -z "${changed_cache:-}" ]; then
    changed_cache="$(gh api "repos/$REPO/pulls/$PR/files?per_page=100" | jq -r '.[].filename')"
  fi
  printf '%s\n' "$changed_cache"
}

# matching_files <settings key>: changed files that match any pattern listed under
# that key. A pattern is a shell pattern where * also crosses folders.
matching_files() {
  local -a patterns
  local file pattern
  [ -f "$CONFIG" ] || return 0
  mapfile -t patterns < <(jq -r --arg k "$1" '.[$k] // [] | .[]' "$CONFIG")
  (( ${#patterns[@]} )) || return 0
  while IFS= read -r file; do
    [ -n "$file" ] || continue
    for pattern in "${patterns[@]}"; do
      # shellcheck disable=SC2053 # the pattern is meant to match as a glob
      if [[ "$file" == $pattern ]]; then printf '%s\n' "$file"; break; fi
    done
  done < <(changed_files)
}

# has_label <name>: the PR carries that label.
has_label() { jq -e --arg l "$1" '(.labels // []) | any(.name == $l)' <<<"$pr_json" >/dev/null; }

# owner_approved: I approved this PR, as it stands now, by taking needs-approval off it.
# It isn't on the PR now, the newest time it went on or off it was the repo owner's account
# taking it off, and that came after the newest commit was pushed (the first check suite
# GitHub made for that commit). A commit pushed after my approval needs a new one: the gate
# puts needs-approval back (check_approval).
owner_approved() {
  local events last ev who when pushed
  if [ -z "${approved_cache:-}" ]; then
    approved_cache=no
    if ! has_label needs-approval && events="$(gh api "repos/$REPO/issues/$PR/events?per_page=100")"; then
      last="$(jq -r '[.[] | select((.event == "labeled" or .event == "unlabeled") and .label.name == "needs-approval")]
        | last | if . == null then "" else .event + " " + .actor.login + " " + (.created_at // "") end' <<<"$events")"
      read -r ev who when <<<"$last"
      if [ "$ev $who" = "unlabeled ${REPO%%/*}" ] && [ -n "${when:-}" ]; then
        pushed="$(gh api "repos/$REPO/commits/$(pr_field .head.sha)/check-suites?per_page=100" 2>/dev/null \
          | jq -r '[(.check_suites // [])[].created_at] | min // ""' 2>/dev/null || true)"
        if [ -n "$pushed" ] && [[ "$when" > "$pushed" ]]; then approved_cache=yes; fi
      fi
    fi
  fi
  [ "$approved_cache" = yes ]
}

# Screenshots: a PR that changes a file on the visual list waits for my phone check.
# The screenshot tests themselves run in the repo's CI as a required check.
check_screenshots() {
  local first
  first="$(matching_files visual_paths | head -1)"
  if [ -n "$first" ] && ! owner_approved; then
    problems+=("Visual PR: it changes \`$first\`, so it waits for your phone check. Take \`needs-approval\` off once the screens look right, or merge it yourself.")
  fi
}

# Current: the branch has everything on the release branch and no merge conflict.
# (CI having run on the latest commit is part of check_ci.)
check_current() {
  local base head behind mergeable tries=0
  base="$(pr_field .base.ref)"
  head="$(pr_field .head.sha)"
  behind="$(gh api "repos/$REPO/compare/$base...$head" | jq -r '.behind_by')"
  if [ "$behind" != 0 ]; then
    problems+=("Behind the release branch by $behind commit(s). Merge \`$base\` into this branch and push.")
  fi
  # GitHub works out mergeable in the background; null means "not yet".
  mergeable="$(pr_field .mergeable)"
  while [ "$mergeable" = null ] && (( tries < 5 )); do
    sleep "$(setting poll_seconds 30)"
    load_pr
    mergeable="$(pr_field .mergeable)"
    tries=$((tries + 1))
  done
  if [ "$mergeable" = false ]; then
    problems+=("Merge conflict with \`$base\`. Resolve the conflict and push.")
  elif [ "$mergeable" != true ]; then
    problems+=("GitHub couldn't say whether this PR merges cleanly. Re-run the gate in a few minutes.")
  fi
}

# spec_problems: why the PR's spec isn't approved, if it isn't. A spec is approved
# once it's on main; the copy on this branch must not still say "# Status: draft".
spec_problems() {
  local sha path first
  local -a specs
  sha="$(pr_field .head.sha)"
  mapfile -t specs < <(pr_field '.body // ""' | grep -oE 'docs/requirements/features/[A-Za-z0-9._/-]+\.feature' | sort -u || true)
  if (( ${#specs[@]} == 0 )); then
    problems+=("Spec: the PR links no \`.feature\` file. Link the approved story in the PR description.")
    return 0
  fi
  for path in "${specs[@]}"; do
    if ! gh api "repos/$REPO/contents/$path?ref=main" >/dev/null 2>&1; then
      problems+=("Spec: \`$path\` isn't on \`main\` yet, so you haven't approved it. It waits for you.")
      continue
    fi
    first="$(gh api "repos/$REPO/contents/$path?ref=$sha" 2>/dev/null | jq -r '.content // ""' | base64 -d 2>/dev/null | head -1 || true)"
    if [[ "$first" == "# Status: draft"* ]]; then
      problems+=("Spec: \`$path\` still says \`# Status: draft\` on this branch. Set it to approved, as \`/start-feature\` says.")
    fi
  done
}

# alert_problems: open critical or high Dependabot alerts block the merge, and so
# does not being able to read them.
alert_problems() {
  local alerts count
  if ! alerts="$(GH_TOKEN="${GATE_ALERTS_TOKEN:-${GH_TOKEN:-}}" gh api "repos/$REPO/dependabot/alerts?state=open&per_page=100" 2>/dev/null)"; then
    problems+=("Security: the gate couldn't read this repo's Dependabot alerts, so it can't tell whether one is open. Merge it yourself, or give the gate a token that can read them (\`RELEASE_GATE_ALERTS_TOKEN\`).")
    return 0
  fi
  count="$(jq '[.[] | select(.security_advisory.severity == "critical" or .security_advisory.severity == "high")] | length' <<<"$alerts")"
  if [ "$count" != 0 ]; then
    problems+=("Security: $count open critical or high Dependabot alert(s) in this repo. Fix them, then re-run the gate.")
  fi
}

# Sensitive: never auto-merge what DEVOPS.md says I must OK first, an unapproved
# spec, or a repo with an open serious security alert.
check_sensitive() {
  local first
  first="$(matching_files sensitive_paths | head -1)"
  if [ -n "$first" ] && ! owner_approved; then
    problems+=("Sensitive change: it changes \`$first\`, which is on the stop-and-ask list in \`DEVOPS.md\`. It waits for you.")
  fi
  spec_problems
  alert_problems
}

# load_story: read the linked story files as they are on this branch, once, into story_text.
load_story() {
  local path
  [ -z "${story_loaded:-}" ] || return 0
  story_loaded=1 story_text=""
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    story_text+="$(gh api "repos/$REPO/contents/$path?ref=$(pr_field .head.sha)" 2>/dev/null | jq -r '.content // ""' | base64 -d 2>/dev/null || true)"$'\n'
  done < <(pr_field '.body // ""' | grep -oE 'docs/requirements/features/[A-Za-z0-9._/-]+\.feature' | sort -u || true)
}

# story_items <header>: the comma-separated items on the stories' "# <header>:" lines,
# one per line, with spaces and backticks trimmed. Call load_story first.
story_items() {
  sed -n "s/^# $1:[[:space:]]*//p" <<<"${story_text:-}" | tr ',' '\n' | tr -d '`\r' |
    sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | grep -v '^$' || true
}

# in_list <item> <list...>: the item is one of the list.
in_list() {
  local want="$1" x; shift
  for x in "$@"; do [ "$x" = "$want" ] && return 0; done
  return 1
}

# wanted_labels: the approval labels this PR should carry: those on the story's
# "# Labels:" line, plus the ones its changed files call for. A type label always
# comes with needs-approval.
wanted_labels() {
  local -a want
  local l
  mapfile -t want < <(story_items Labels)
  if [ -n "$(matching_files visual_paths | head -1)" ]; then want+=(visual-change); fi
  if [ -n "$(matching_files sensitive_paths | head -1)" ]; then want+=(sensitive-change); fi
  if in_list visual-change "${want[@]}" || in_list sensitive-change "${want[@]}"; then want+=(needs-approval); fi
  for l in needs-approval visual-change sensitive-change; do
    if in_list "$l" "${want[@]}"; then echo "$l"; fi
  done
}

# Approval: a visual or sensitive change carries needs-approval plus its type label,
# and waits for me. The gate puts the labels on when the story or the changed files call
# for them. I approve by taking needs-approval off (or my own merge); then it passes,
# until a new commit is pushed: then the label goes back on and waits for me again.
check_approval() {
  local l names=""
  local -a wanted add=() fields=()
  load_story
  mapfile -t wanted < <(wanted_labels)
  if ! has_label needs-approval && { (( ${#wanted[@]} == 0 )) || owner_approved; }; then
    for l in "${wanted[@]}"; do
      if [ "$l" != needs-approval ] && ! has_label "$l"; then add+=("$l"); fi
    done
  else
    for l in "${wanted[@]}"; do has_label "$l" || add+=("$l"); done
    has_label needs-approval || in_list needs-approval "${add[@]}" || add+=(needs-approval)
  fi
  if (( ${#add[@]} )); then
    for l in "${add[@]}"; do fields+=(-f "labels[]=$l"); done
    if ! gh api -X POST "repos/$REPO/issues/$PR/labels" "${fields[@]}" >/dev/null; then
      problems+=("Labels: the gate couldn't add \`${add[*]}\` to this pull request. Add them by hand.")
    fi
  fi
  if has_label needs-approval || in_list needs-approval "${add[@]}"; then
    for l in needs-approval visual-change sensitive-change; do
      if has_label "$l" || in_list "$l" "${add[@]}"; then names+="${names:+ and }\`$l\`"; fi
    done
    problems+=("Needs approval: labeled $names, so it waits for you and Justin doesn't merge it. To approve, take \`needs-approval\` off (yourself, or tell Claude to) and the gate looks again, or merge it yourself.")
  fi
}

# Merge order (the three-per-file limit): a story with a "# Merge after:" line waits until
# every pull request (#<n>) or story (its feature/<name> branch) it names has merged.
# Without that line, a file on the story's "# Files:" line may be changed by at most three
# open pull requests into the release branch, this one included.
check_merge_order() {
  local item name merged base n file count list open
  local -a after files
  load_story
  mapfile -t after < <(story_items 'Merge after')
  if grep -q '^# Merge after:' <<<"$story_text"; then
    for item in "${after[@]}"; do
      case "$item" in
        none*|None*|first|First) continue ;;
        '#'[0-9]*)
          n="${item#\#}"; n="${n%%[!0-9]*}"
          merged="$(gh api "repos/$REPO/pulls/$n" 2>/dev/null | jq -r '.merged // false' || echo false)" ;;
        *)
          name="${item##*/}"; name="${name%.feature}"
          if [[ ! "$name" =~ ^[A-Za-z0-9._-]+$ ]]; then
            problems+=("Merge order: the gate can't read \`$item\` on the story's \`# Merge after:\` line. Name a pull request (\`#12\`) or a story (\`habit-streak\`).")
            continue
          fi
          merged="$(gh api "repos/$REPO/pulls?state=closed&head=${REPO%%/*}:feature/$name&per_page=100" 2>/dev/null |
            jq '[.[] | select(.merged_at != null)] | length > 0' || echo false)" ;;
      esac
      if [ "$merged" != true ]; then
        problems+=("Merge order: the story says it merges after $item, which hasn't merged yet. It waits; re-run the gate once that has merged.")
      fi
    done
    return 0
  fi
  mapfile -t files < <(story_items Files)
  (( ${#files[@]} )) || return 0
  base="$(pr_field .base.ref)"
  if ! open="$(gh api "repos/$REPO/pulls?state=open&base=$base&per_page=100" | jq -r --arg me "$PR" '.[].number | tostring | select(. != $me)')"; then
    problems+=("Merge order: the gate couldn't list the open pull requests into \`$base\`. Re-run the gate.")
    return 0
  fi
  declare -A changes=()
  for n in $open; do
    changes[$n]="$(gh api "repos/$REPO/pulls/$n/files?per_page=100" 2>/dev/null | jq -r '.[].filename' || true)"
  done
  for file in "${files[@]}"; do
    list=""; count=1
    for n in $open; do
      if grep -qxF -- "$file" <<<"${changes[$n]}"; then list+="#$n, "; count=$((count + 1)); fi
    done
    if (( count > 3 )); then
      problems+=("Three-per-file limit: \`$file\` is changed by $count open pull requests into \`$base\` (${list%, } and this one), and this story has no \`# Merge after:\` line. Okufre gives each story on that file a merge order (\`AGILE-PROCESS.md\`, section 10).")
    fi
  done
}

# merge_pr: merge with a merge commit, only if the PR's head is still the commit
# every check ran on. GitHub refuses the merge if anyone pushed since.
merge_pr() {
  local sha out
  sha="$(pr_field .head.sha)"
  if ! out="$(gh api -X PUT "repos/$REPO/pulls/$PR/merge" -f merge_method=merge -f sha="$sha" 2>&1)"; then
    post_comment "Release gate: not merged. Every gate check passed on commit $sha, but GitHub refused the merge (\`$(tail -1 <<<"$out")\`). Re-run the gate, or merge it yourself."
    log "Merge refused: $out"
    return 0
  fi
  after_notes=()
  if declare -F after_merge >/dev/null; then after_merge; fi
  local notes="" n
  for n in "${after_notes[@]}"; do notes+=$'\n'"- $n"; done
  close_ready_alert
  post_comment "Release gate: merged with a merge commit. Every gate check passed on commit $sha.${notes:+$'\n'$notes}"
  log "Merged."
}

# what_changed: the bullets under the PR's "What changes for you" heading ("What changed" on older PRs).
what_changed() {
  pr_field '.body // ""' | tr -d '\r' | awk '
    /^## / { in_section = ($0 ~ /^## What chang(ed|es)/); next }
    in_section && /^[[:space:]]*- [^[:space:]]/ { print }'
}

# release_entry: this feature's lines for the release PR's notes.
release_entry() {
  local base spec
  base="$(pr_field .base.ref)"
  spec="$(pr_field '.body // ""' | grep -oE 'docs/requirements/features/[A-Za-z0-9._/-]+\.feature' | head -1 || true)"
  printf '### %s ([#%s](%s))\n' "$(pr_field .title)" "$PR" "$(pr_field .html_url)"
  if [ -n "$spec" ]; then printf -- '- Spec: [%s](https://github.com/%s/blob/%s/%s)\n' "${spec##*/}" "$REPO" "$base" "$spec"; fi
  what_changed
}

# After a merge: add the feature to the release PR into main (opening it if needed),
# then start CI on the release branch. A merge made with the built-in token doesn't
# start other workflows by itself, but a workflow_dispatch does.
after_merge() {
  local base owner release entry body start='<!-- release-gate:start -->' end='<!-- release-gate:end -->' wf
  base="$(pr_field .base.ref)"
  owner="${REPO%%/*}"
  entry="$(release_entry)"
  release="$(gh api "repos/$REPO/pulls?state=open&base=main&head=$owner:$base" | jq -c '.[0] // empty')"
  if [ -z "$release" ]; then
    body="Opened by the release gate when the first feature merged, as a draft: mark it ready when you're done adding to it, which runs its checks once. The release manager fills in the rest from \`.github/PULL_REQUEST_TEMPLATE.md\`. This PR is always merged by hand."$'\n\n'"## Features merged by the release gate"$'\n'"$start"$'\n'"$entry"$'\n'"$end"
    # A draft (draft-release-prs.feature): its checks run once, when I mark it ready, not after every merge.
    if gh api -X POST "repos/$REPO/pulls" -f title="Release $base" -f head="$base" -f base=main -F draft=true -f body="$body" >/dev/null 2>&1; then
      after_notes+=("Opened the release PR into \`main\` as a draft, with this feature in its notes. Mark it ready when you're done adding to it.")
    else
      after_notes+=("Couldn't open the release PR into \`main\`. Open it by hand, or let GitHub Actions create pull requests (see \`devops/README.md\` in Agent Hub).")
    fi
  else
    body="$(jq -r '.body // ""' <<<"$release")"
    if grep -qF "([#$PR](" <<<"$body"; then
      after_notes+=("The release PR into \`main\` already lists this feature.")
    else
      if grep -qF "$end" <<<"$body"; then
        body="$(awk -v entry="$entry" -v end="$end" '$0 == end { print entry } { print }' <<<"$body")"
      else
        body+=$'\n\n'"## Features merged by the release gate"$'\n'"$start"$'\n'"$entry"$'\n'"$end"
      fi
      if gh api -X PATCH "repos/$REPO/pulls/$(jq -r .number <<<"$release")" -f body="$body" >/dev/null 2>&1; then
        after_notes+=("Added this feature to the release PR into \`main\`.")
      else
        after_notes+=("Couldn't update the release PR's notes. Add this feature by hand.")
      fi
    fi
  fi
  [ -f "$CONFIG" ] || return 0
  while IFS= read -r wf; do
    [ -n "$wf" ] || continue
    if gh api -X POST "repos/$REPO/actions/workflows/$wf/dispatches" -f ref="$base" >/dev/null 2>&1; then
      after_notes+=("Started \`$wf\` on \`$base\`.")
    else
      after_notes+=("Couldn't start \`$wf\` on \`$base\`. Run it by hand from the Actions tab.")
    fi
  done < <(jq -r '.dispatch_workflows // [] | .[]' "$CONFIG")
}

# Merge-ready alert (merge-ready-alert.feature): when every gate check passed on the newest commit
# and only a merge is left (Justin's, or mine on a needs-approval pull request), one issue tells me,
# so it merges before new pushes run the checks again. GitHub emails a new issue to the repo's owner.
# Never two for one pull request; it's closed when the gate merges it, and Justin closes it when he does.
ready_title() { printf 'Ready to merge: %s (#%s)' "$(pr_field .title)" "$PR"; }
open_ready_issues() {
  gh api "repos/$REPO/issues?state=open&labels=ready-to-merge&per_page=100" 2>/dev/null |
    jq -r --arg t "$(ready_title)" '.[] | select(.title == $t) | .number' 2>/dev/null
}
ready_alert() {
  local found
  if ! found="$(open_ready_issues)"; then log "Couldn't read the open ready-to-merge issues, so no alert."; return 0; fi
  [ -z "$found" ] || return 0
  gh api -X POST "repos/$REPO/issues" -f title="$(ready_title)" -f 'labels[]=ready-to-merge' \
    -f body="**Release gate**"$'\n\n'"$(pr_field .html_url) passed every gate check on commit $(pr_field .head.sha). $1 Merging it soon keeps new pushes from running its checks again. This issue is closed when it merges." >/dev/null ||
    log "Couldn't open the ready-to-merge alert."
}
close_ready_alert() {
  local n
  while IFS= read -r n; do
    [ -n "$n" ] || continue
    gh api -X PATCH "repos/$REPO/issues/$n" -f state=closed >/dev/null || log "Couldn't close the ready-to-merge alert #$n."
  done < <(open_ready_issues || true)
}

# only_waits_on_me: every problem is my approval (the needs-approval label, a sensitive change).
only_waits_on_me() {
  local p
  (( ${#problems[@]} > 0 )) || return 1
  for p in "${problems[@]}"; do
    [[ "$p" == "Needs approval:"* || "$p" == "Sensitive change:"* ]] || return 1
  done
}

count_built() {
  local c n=0
  for c in "${ALL_CHECKS[@]}"; do
    if declare -F "check_$c" >/dev/null; then n=$((n + 1)); fi
  done
  echo "$n"
}

report() {
  local sha built total
  sha="$(pr_field .head.sha)"
  built="$(count_built)"
  total="${#ALL_CHECKS[@]}"
  if (( ${#problems[@]} > 0 )); then
    local list="" p
    for p in "${problems[@]}"; do list+="- $p"$'\n'; done
    post_comment "Release gate: not merged. Checked commit $sha."$'\n\n'"$list"$'\n'"Fix these and push: the gate looks again after every push. A new comment (like Hyma's report) doesn't start it, so after one, re-run this PR's own **Release gate** check with **Re-run all jobs** (Checks tab), or merge it yourself."
    log "Not merged: ${#problems[@]} problem(s)."
    if only_waits_on_me; then ready_alert "It waits only for your approval: take \`needs-approval\` off (or tell Claude to), or merge it yourself."; fi
    return 0
  fi
  if (( built < total )) || [ "$(setting dry_run true)" = true ] || ! declare -F merge_pr >/dev/null; then
    post_comment "Release gate: would merge. Checked commit $sha. The gate only reports until every gate check is built ($built of $total so far) and \`dry_run\` is off in \`.github/release-gate.json\`."
    log "Would merge (report only)."
    ready_alert "Justin can merge it now."
    return 0
  fi
  merge_pr
}

main() {
  PR="${1:?usage: release-gate.sh <pr-number>}"
  if [[ ! "$PR" =~ ^[0-9]+$ ]]; then log "PR must be a number, not '$PR'."; return 2; fi
  REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is not set}"
  CONFIG="${GATE_CONFIG:-.github/release-gate.json}"
  local event="${GATE_EVENT:-workflow_dispatch}" wait c

  load_pr
  if ! eligible; then log "PR $PR isn't an open feature PR into a release branch. Nothing to do."; return 0; fi

  # A manual run looks now. Otherwise look once, first_look_minutes after the PR opened.
  if [ "$event" != workflow_dispatch ]; then
    wait="$(seconds_until_first_look "$(pr_field .created_at)" "$(date -u +%s)" "$(setting first_look_minutes 5)")"
    log "Waiting ${wait}s for the first look."
    sleep "$wait"
    load_pr
    if ! eligible; then log "PR $PR was closed or changed. Nothing to do."; return 0; fi
  fi

  for c in "${ALL_CHECKS[@]}"; do
    if declare -F "check_$c" >/dev/null; then "check_$c"; fi
  done
  report
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then main "$@"; fi
