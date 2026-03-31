#!/bin/bash
# watch-active.sh — Two-way watcher for Cadence multi-agent coordination
#
# Watches:
#   1. orchestrator.md changes  → wake the active specialist
#   2. specialist status files  → wake the orchestrator so it can dispatch next
#
# Usage: bash .claude-agents/watch-active.sh
# Stop:  Ctrl-C
# Compatible with macOS bash 3.x (no associative arrays)

set -euo pipefail

REPO="/Users/nadim/Projects/Cadence-Rust"
STATUS_DIR="$REPO/.claude-agents/status"
ORCH_FILE="$STATUS_DIR/orchestrator.md"
TMUX_SESSION="${TMUX_SESSION:-cadence}"
POLL_INTERVAL=5  # seconds

# Specialist status files to watch (triggers orchestrator wake)
SPECIALIST_FILES="frontend.md backend.md qa.md"

WAKE_SPECIALIST='[WAKE] Orchestrator updated your assignment. Re-read .claude-agents/status/orchestrator.md and your own status file, then act on your current assignment.'
WAKE_ORCHESTRATOR='[WAKE] A specialist status file changed. Re-read all status files in .claude-agents/status/, determine if the active task is complete, and dispatch the next task.'

# Pane layout (session:1.*)
#   1 = orchestrator
#   2 = watcher (this script — not wakeable)
#   3 = backend
#   4 = frontend
#   5 = qa
agent_to_pane() {
  case "$1" in
    backend)               echo "3" ;;
    frontend)              echo "4" ;;
    qa)                    echo "5" ;;
    *)                     echo "" ;;
  esac
}

file_checksum() {
  md5 -q "$1" 2>/dev/null || md5sum "$1" 2>/dev/null | cut -d' ' -f1
}

parse_active_agent() {
  # Returns "AGENT" or "MULTI:FIRST" (if violation detected)
  # Handles both formats:
  #   Active agent: backend
  #   Active agent:\n- backend
  local singles multis all count first
  singles=$(sed -n 's/^Active agent:[[:space:]]*\([a-z_-]*\)$/\1/p' "$ORCH_FILE" 2>/dev/null)
  multis=$(awk '
    /^Active agents?:/ { found=1; next }
    found && /^[[:space:]]*-[[:space:]]/ {
      line=$0
      sub(/^[[:space:]]*-[[:space:]]*/, "", line)
      sub(/[[:space:]]*\(.*$/, "", line)
      printf "%s\n", line
      next
    }
    found && /^[^-[:space:]]/ { exit }
    found && /^$/ { next }
  ' "$ORCH_FILE" 2>/dev/null)

  all=""
  [ -n "$singles" ] && all="$singles"
  if [ -n "$multis" ]; then
    [ -n "$all" ] && all="$all
$multis" || all="$multis"
  fi

  all=$(echo "$all" | sed '/^[[:space:]]*$/d')
  count=$(echo "$all" | wc -l | tr -d ' ')
  first=$(echo "$all" | head -1 | tr -d ' ')

  if [ "$count" -gt 1 ]; then
    printf 'MULTI:%s' "$first"
  else
    printf '%s' "$first"
  fi
}

send_to_pane() {
  local pane_idx="$1"
  local msg="$2"
  local target="${TMUX_SESSION}:1.${pane_idx}"
  if tmux list-panes -t "$target" >/dev/null 2>&1; then
    tmux send-keys -t "$target" "$msg" Enter
    return 0
  fi
  return 1
}

# --- Startup self-test ---
echo "=== Cadence Agent Watcher ==="
echo "Watching: $STATUS_DIR"
echo "Poll interval: ${POLL_INTERVAL}s"
echo ""
echo "Pane layout (session=$TMUX_SESSION):"
echo "  1 = orchestrator          (woken when specialists update)"
echo "  2 = watcher               (this script)"
echo "  3 = backend               (woken when orchestrator assigns)"
echo "  4 = frontend              (woken when orchestrator assigns)"
echo "  5 = qa                    (woken when orchestrator assigns)"
echo ""

RAW_AGENT=$(parse_active_agent)
case "$RAW_AGENT" in
  MULTI:*)
    SELFTEST="${RAW_AGENT#MULTI:}"
    echo "!!! VIOLATION: multiple active agents in orchestrator.md !!!"
    echo "!!! Only waking first: '$SELFTEST'. Fix orchestrator.md to list exactly one. !!!"
    ;;
  none)
    SELFTEST=""
    echo "WARNING: Active agent is 'none' — orchestrator must assign a real specialist (frontend/backend/qa)."
    ;;
  "")
    SELFTEST=""
    echo "WARNING: Could not parse any active agent from $ORCH_FILE"
    grep -A4 'Active agent' "$ORCH_FILE" 2>/dev/null || echo "(field not found)"
    ;;
  *)
    SELFTEST="$RAW_AGENT"
    ;;
esac
if [ -n "$SELFTEST" ]; then
  echo "Active agent: $SELFTEST"
  SELFPANE=$(agent_to_pane "$SELFTEST")
  if [ -n "$SELFPANE" ]; then
    echo "  OK: $SELFTEST -> pane $SELFPANE"
  else
    echo "  WARN: $SELFTEST has no pane mapped"
  fi
fi
echo ""
echo "Press Ctrl-C to stop."
echo ""

# --- Initialize checksums ---
ORCH_SUM=""
FRONT_SUM=""
BACK_SUM=""
QA_SUM=""

get_specialist_sum() {
  local f="$STATUS_DIR/$1"
  if [ -f "$f" ]; then file_checksum "$f"; else echo ""; fi
}

while true; do
  # --- Watch orchestrator.md → wake active specialist ---
  if [ -f "$ORCH_FILE" ]; then
    CUR_ORCH=$(file_checksum "$ORCH_FILE")
    if [ "$CUR_ORCH" != "$ORCH_SUM" ]; then
      if [ -n "$ORCH_SUM" ]; then
        RAW=$(parse_active_agent)
        case "$RAW" in
          MULTI:*)
            ACTIVE="${RAW#MULTI:}"
            echo "[$(date +%H:%M:%S)] !!! VIOLATION: multiple active agents — waking only first: '$ACTIVE' !!!"
            echo "[$(date +%H:%M:%S)] !!! Fix orchestrator.md to list exactly one active agent. !!!"
            ;;
          none|"")
            ACTIVE=""
            echo "[$(date +%H:%M:%S)] WARNING: no valid active agent in orchestrator.md"
            ;;
          *)
            ACTIVE="$RAW"
            ;;
        esac
        if [ -n "$ACTIVE" ]; then
          PANE=$(agent_to_pane "$ACTIVE")
          if [ -n "$PANE" ]; then
            if send_to_pane "$PANE" "$WAKE_SPECIALIST"; then
              echo "[$(date +%H:%M:%S)] orchestrator.md changed -> wake $ACTIVE (pane $PANE)"
            else
              echo "[$(date +%H:%M:%S)] orchestrator.md changed -> $ACTIVE pane $PANE not found"
            fi
          else
            echo "[$(date +%H:%M:%S)] orchestrator.md changed -> unknown agent: $ACTIVE (no pane mapped)"
          fi
        fi
      else
        RAW=$(parse_active_agent)
        case "$RAW" in MULTI:*) RAW="${RAW#MULTI:}" ;; esac
        echo "[$(date +%H:%M:%S)] Initial orchestrator state: active=$RAW"
      fi
      ORCH_SUM="$CUR_ORCH"
    fi
  fi

  # --- Watch specialist files → wake orchestrator ---
  ORCH_NEEDS_WAKE=0
  CHANGED_SPECIALISTS=""

  for spec in frontend backend qa; do
    CUR=$(get_specialist_sum "$spec.md")
    case "$spec" in
      frontend)             PREV="$FRONT_SUM" ;;
      backend)              PREV="$BACK_SUM" ;;
      qa)                   PREV="$QA_SUM" ;;
    esac

    if [ "$CUR" != "$PREV" ] && [ -n "$PREV" ]; then
      ORCH_NEEDS_WAKE=1
      CHANGED_SPECIALISTS="$CHANGED_SPECIALISTS $spec"
    fi

    case "$spec" in
      frontend)             FRONT_SUM="$CUR" ;;
      backend)              BACK_SUM="$CUR" ;;
      qa)                   QA_SUM="$CUR" ;;
    esac
  done

  if [ "$ORCH_NEEDS_WAKE" -eq 1 ]; then
    echo "[$(date +%H:%M:%S)]${CHANGED_SPECIALISTS} changed (orchestrator not auto-waked — manual coordination)"
  fi

  sleep "$POLL_INTERVAL"
done
