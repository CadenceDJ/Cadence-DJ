#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

# ── Resolve message: argv[1] > .checkpoint first line > default ──
if [[ -n "${1:-}" ]]; then
  msg="$1"
elif [[ -f .checkpoint ]]; then
  msg="$(head -1 .checkpoint | tr -d '\r')"
  msg="${msg:-checkpoint}"
else
  msg="checkpoint"
fi

# ── Guard: refuse if .claude/settings.local.json is dirty ──
if git status --porcelain | grep -q '\.claude/settings\.local\.json'; then
  echo "REFUSE: .claude/settings.local.json is modified. Stash or reset it first."
  exit 1
fi

# ── No changes → exit quietly ──
if [[ -z "$(git status --porcelain)" ]]; then
  echo "No changes. Skipping checkpoint."
  exit 0
fi

# ── Determine changed files ──
changed_files="$(git diff --name-only HEAD 2>/dev/null || true)"
# Include untracked files
untracked="$(git ls-files --others --exclude-standard)"
if [[ -n "$untracked" ]]; then
  changed_files="${changed_files}${changed_files:+$'\n'}${untracked}"
fi
echo "── Changed files ──"
echo "$changed_files"
echo ""

# ── Verification ──
branch="$(git rev-parse --abbrev-ref HEAD)"
errors=""
failed_tool=""

# Always run TypeScript check
echo "Running: npx tsc --noEmit ..."
tsc_out="$(npx tsc --noEmit 2>&1)" || {
  errors="$tsc_out"
  failed_tool="TypeScript (tsc)"
}

# If any src-tauri/ file changed, also run cargo check
if [[ -z "$failed_tool" ]] && echo "$changed_files" | grep -q '^src-tauri/'; then
  echo "Running: cargo check (src-tauri changed) ..."
  cargo_out="$(cd src-tauri && cargo check 2>&1)" || {
    errors="$cargo_out"
    failed_tool="Rust (cargo check)"
  }
fi

# ── Failure report ──
if [[ -n "$failed_tool" ]]; then
  echo ""
  echo "╔══════════════════════════════════════════════════╗"
  echo "║           CHECKPOINT FAILED                     ║"
  echo "╚══════════════════════════════════════════════════╝"
  echo ""
  echo "Branch:  $branch"
  echo "Message: $msg"
  echo ""
  echo "── Changed files ──"
  echo "$changed_files"
  echo ""
  echo "── Failed: $failed_tool ──"
  echo "$errors" | head -200
  echo ""
  echo "Hint: fix the $failed_tool errors above, then re-run:"
  echo "  ./scripts/checkpoint.sh"
  exit 1
fi

# ── Verification passed → commit + tag ──
ts="$(date +%Y-%m-%d-%H%M%S)"
tag="checkpoint-${ts}"

git add -A
git commit -m "checkpoint: ${msg}"
git tag -a "$tag" -m "Cadence $tag"

commit_hash="$(git rev-parse --short HEAD)"

echo ""
echo "╔══════════════════════════════════════════════════╗"
echo "║           CHECKPOINT OK                         ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""
echo "Commit:  $commit_hash"
echo "Tag:     $tag"
echo "Message: $msg"
echo ""
echo "── Files committed ──"
echo "$changed_files"
