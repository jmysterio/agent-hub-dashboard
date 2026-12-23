#!/usr/bin/env bash
# Prints the next version tag for this repo. A release or hotfix merged into main gets a dated
# tag: v2026.12.15 for the first one that day (Eastern time), then v2026.12.15b, c and so on.
# Run by .github/workflows/version-tag.yml. Agent Hub's own tag workflow runs this same file.
# Usage: bash .github/scripts/next-version-tag.sh
#   It reads this repo's tags, so fetch them first (actions/checkout with fetch-depth: 0).
#   VERSION_DATE=2026.12.15 picks the day (the tests use this).
set -euo pipefail

day="${VERSION_DATE:-$(TZ=America/New_York date +%Y.%m.%d)}"
if ! [[ "$day" =~ ^[0-9]{4}\.[0-9]{2}\.[0-9]{2}$ ]]; then
  echo "\"$day\" isn't a date like 2026.12.15." >&2
  exit 1
fi
if ! git rev-parse --git-dir >/dev/null 2>&1; then
  echo "Run this inside a git repo." >&2
  exit 1
fi

# The plain date counts as the first letter; the next tag takes the letter after the last one used.
letters=("" b c d e f g h i j k l m n o p q r s t u v w x y z)
last=-1
for i in "${!letters[@]}"; do
  if git rev-parse -q --verify "refs/tags/v$day${letters[$i]}" >/dev/null; then
    last=$i
  fi
done
next=$((last + 1))
if [ "$next" -ge "${#letters[@]}" ]; then
  echo "v${day}z is already taken. No letter left for today." >&2
  exit 1
fi
echo "v$day${letters[$next]}"
