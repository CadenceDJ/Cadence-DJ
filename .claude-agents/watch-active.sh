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
POLL_INTERVAL=5  # seconds

# Auto-detect tmux session — use current session if inside tmux, else first session
if [ -n "${TMUX:-}" ]; then
  TMUX_SESSION=$(tmux display-message -p '#{session_name}')
else
  TMUX_SESSION=$(tmux list-sessions -F '#{session_name}' 2>/dev/null | head -1)
fi
if [ -z "$TMUX_SESSION" ]; then
  echo "FATAL: No tmux session found. Run inside tmux."
  exit 1
fi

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
  # Handles formats:
  #   Active agent: backend
  #   Active agent: **backend**
  #   Active agent: `backend`
  #   Active agents:\n- backend
  if [ ! -f "$ORCH_FILE" ]; then
    printf ''
    return
  fi

  local singles multis all count first

  # Match "Active agent: NAME" — strip markdown formatting (backticks, bold)
  singles=$(sed -n 's/^Active agent:[[:space:]]*[*`]*\([a-z_-]*\)[*`]*/\1/p' "$ORCH_FILE" 2>/dev/null | head -1)

  # Match multi-line "Active agents:" block
  multis=$(awk '
    /^Active agents?:/ && !/: *[a-z]/ { found=1; next }
    found && /^[[:space:]]*-[[:space:]]/ {
      line=$0
      sub(/^[[:space:]]*-[[:space:]]*/, "", line)
      sub(/[[:space:]]*\(.*$/, "", line)
      gsub(/[*`]/, "", line)
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", line)
      if (line != "") printf "%s\n", line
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

  # Dedupe and clean
  all=$(echo "$all" | sed '/^[[:space:]]*$/d' | sort -u)
  count=$(echo "$all" | grep -c '[a-z]' || true)
  first=$(echo "$all" | head -1 | tr -d ' ')

  if [ "$count" -gt 1 ]; then
    printf 'MULTI:%s' "$first"
  elif [ "$count" -eq 1 ]; then
    printf '%s' "$first"
  else
    printf ''
  fi
}

send_to_pane() {
  local pane_idx="$1"
  local msg="$2"
  # Detect the first window index in this session (could be 0 or 1)
  local win_idx
  win_idx=$(tmux list-windows -t "$TMUX_SESSION" -F '#{window_index}' 2>/dev/null | head -1)
  if [ -z "$win_idx" ]; then
    echo "[$(date +%H:%M:%S)] ERROR: no windows in session $TMUX_SESSION"
    return 1
  fi
  local target="${TMUX_SESSION}:${win_idx}.${pane_idx}"
  if tmux list-panes -t "${TMUX_SESSION}:${win_idx}" -F '#{pane_index}' 2>/dev/null | grep -qx "$pane_idx"; then
    tmux send-keys -t "$target" "$msg" Enter
    return 0
  fi
  echo "[$(date +%H:%M:%S)] ERROR: pane $pane_idx not found in ${TMUX_SESSION}:${win_idx}"
  return 1
}

# --- Startup self-test ---
echo "=== Cadence Agent Watcher ==="
echo "Watching: $ORCH_FILE"
echo "Also watching specialist files in: $STATUS_DIR"
echo "tmux session: $TMUX_SESSION"
echo "Poll interval: ${POLL_INTERVAL}s"
echo ""
echo "Pane layout (session=$TMUX_SESSION):"
echo "  1 = orchestrator          (woken when specialists update)"
echo "  2 = watcher               (this script)"
echo "  3 = backend               (woken when orchestrator assigns)"
echo "  4 = frontend              (woken when orchestrator assigns)"
echo "  5 = qa                    (woken when orchestrator assigns)"
echo ""

echo "Self-test:"

# Verify orchestrator.md exists
if [ ! -f "$ORCH_FILE" ]; then
  echo "  FAIL: $ORCH_FILE not found"
  exit 1
else
  echo "  OK: orchestrator.md exists"
fi

# Verify tmux panes
PANE_OK=1
WIN_IDX=$(tmux list-windows -t "$TMUX_SESSION" -F '#{window_index}' 2>/dev/null | head -1)
for agent_check in backend:3 frontend:4 qa:5; do
  A_NAME="${agent_check%%:*}"
  A_PANE="${agent_check##*:}"
  if tmux list-panes -t "${TMUX_SESSION}:${WIN_IDX}" -F '#{pane_index}' 2>/dev/null | grep -qx "$A_PANE"; then
    echo "  OK: $A_NAME -> pane $A_PANE"
  else
    echo "  FAIL: $A_NAME pane $A_PANE not found in ${TMUX_SESSION}:${WIN_IDX}"
    PANE_OK=0
  fi
done

# Parse and verify active agent
RAW_AGENT=$(parse_active_agent)
case "$RAW_AGENT" in
  MULTI:*)
    SELFTEST="${RAW_AGENT#MULTI:}"
    echo "  WARN: multiple active agents — will wake only: $SELFTEST"
    ;;
  none)
    SELFTEST=""
    echo "  WARN: Active agent is 'none' — orchestrator must assign a real specialist"
    ;;
  "")
    SELFTEST=""
    echo "  WARN: Could not parse active agent from orchestrator.md"
    echo "  Expected format: 'Active agent: backend' (or frontend/qa)"
    ;;
  *)
    SELFTEST="$RAW_AGENT"
    ;;
esac

if [ -n "$SELFTEST" ]; then
  SELFPANE=$(agent_to_pane "$SELFTEST")
  if [ -n "$SELFPANE" ]; then
    echo "  OK: active agent = $SELFTEST (pane $SELFPANE)"
  else
    echo "  WARN: active agent '$SELFTEST' has no pane mapping"
  fi
fi

echo ""
if [ "$PANE_OK" -eq 1 ] && [ -n "$SELFTEST" ]; then
  echo "Self-test: PASS"
else
  echo "Self-test: PARTIAL (see warnings above)"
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
    if send_to_pane "1" "$WAKE_ORCHESTRATOR"; then
      echo "[$(date +%H:%M:%S)]${CHANGED_SPECIALISTS} changed -> wake orchestrator (pane 1)"
    else
      echo "[$(date +%H:%M:%S)]${CHANGED_SPECIALISTS} changed -> orchestrator pane 1 not found"
    fi
  fi

  sleep "$POLL_INTERVAL"
done
