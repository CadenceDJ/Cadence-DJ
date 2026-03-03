#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
msg="${1:-checkpoint}"
tag_prefix="${2:-v0.5.2}"   # set this to your current stream, or replace with reading VERSION
# If no changes, exit quietly
if [[ -z "$(git status --porcelain)" ]]; then
  echo "No changes. Skipping checkpoint."
  exit 0
fi
# OPTIONAL: never commit local Claude settings
if git status --porcelain | grep -q "\.claude/settings\.local\.json"; then
  echo "Refusing: .claude/settings.local.json modified. Stash or reset it first."
  exit 1
fi
ts="$(date +%Y-%m-%d-%H%M%S)"
tag="${tag_prefix}-checkpoint-${ts}"
git add -A
git commit -m "checkpoint: ${msg}"
git tag -a "${tag}" -m "Cadence ${tag}"
echo "Checkpoint saved: ${tag}"
