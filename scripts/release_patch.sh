#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
# Require clean working tree
if [[ -n "$(git status --porcelain)" ]]; then
  echo "STOP: working tree not clean."
  git status -sb
  exit 1
fi
# Require VERSION file
if [[ ! -f VERSION ]]; then
  echo "STOP: VERSION file missing. Create it first (e.g. echo 0.5.3 > VERSION)."
  exit 1
fi
current="$(cat VERSION | tr -d ' \t\r\n')"
# Expect format 0.x.y
if [[ ! "$current" =~ ^0\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "STOP: VERSION must look like 0.<minor>.<patch>. Got: '$current'"
  exit 1
fi
minor="${BASH_REMATCH[1]}"
patch="${BASH_REMATCH[2]}"
next_patch=$((patch + 1))
next="0.${minor}.${next_patch}"
echo "$next" > VERSION
git add VERSION
git commit -m "chore: bump version to ${next}"
git tag -a "v${next}" -m "Cadence v${next}"
echo "Done: v${next}"
