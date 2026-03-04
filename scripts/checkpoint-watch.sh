#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

echo "[checkpoint-watch] Watching for .checkpoint file ..."

while true; do
  if [[ -f .checkpoint ]]; then
    echo ""
    echo "[checkpoint-watch] .checkpoint detected — running checkpoint ..."
    if bash scripts/checkpoint.sh; then
      rm -f .checkpoint
      echo "[checkpoint-watch] Success. .checkpoint removed."
    else
      echo "[checkpoint-watch] Failed. .checkpoint kept for retry after fixes."
    fi
    echo "[checkpoint-watch] Resuming watch ..."
  fi
  sleep 2
done
