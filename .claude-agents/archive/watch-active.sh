#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATUS_DIR="$ROOT_DIR/.claude-agents/status"
ORCH_FILE="$STATUS_DIR/orchestrator.md"
POLL_INTERVAL="${POLL_INTERVAL:-3}"
TMUX_SESSION="${TMUX_SESSION:-1}"

ORCH_PANE="1"
BACKEND_PANE="3"
FRONTEND_PANE="4"
QA_PANE="5"

parse_active_agent() {
  [[ -f "$ORCH_FILE" ]] || return 1
  awk '
    BEGIN { found=0 }
    /^Active agent:/ { found=1; next }
    found && /^[[:space:]]*-[[:space:]]*/ {
      line=$0
      sub(/^[[:space:]]*-[[:space:]]*/, "", line)
      print line
      exit
    }
    found && !NF { next }
    found && !/^[[:space:]]*-/ { exit }
  ' "$ORCH_FILE"
}

parse_assignment_line() {
  local agent="$1"
  [[ -f "$ORCH_FILE" ]] || return 1
  awk -v target="$agent" '
    BEGIN { found=0 }
    /^Assignments:/ { found=1; next }
    found && /^[[:space:]]*-[[:space:]]*/ {
      line=$0
      sub(/^[[:space:]]*-[[:space:]]*/, "", line)
      if (index(line, target ":") == 1) {
        print line
        exit
      }
    }
    found && !NF { next }
    found && !/^[[:space:]]*-/ { exit }
  ' "$ORCH_FILE"
}

hash_file() {
  local f="$1"
  [[ -f "$f" ]] || { echo ""; return 0; }
  shasum "$f" | awk '{print $1}'
}

wake_orchestrator() {
  tmux send-keys -t "${TMUX_SESSION}:1.${ORCH_PANE}" \
    "[WAKE] Specialist status changed. Re-read .claude-agents/status/*.md. If the baton should move, rewrite orchestrator.md once." C-m
  echo "[$(date +%H:%M:%S)] specialist status changed -> wake orchestrator (pane ${ORCH_PANE})"
}

wake_specialist() {
  local agent="$1"
  local pane=""
  case "$agent" in
    backend) pane="$BACKEND_PANE" ;;
    frontend) pane="$FRONTEND_PANE" ;;
    qa) pane="$QA_PANE" ;;
    *)
      echo "[$(date +%H:%M:%S)] INVALID ACTIVE AGENT: ${agent:-<empty>}"
      return 0
      ;;
  esac

  tmux send-keys -t "${TMUX_SESSION}:1.${pane}" \
    "[WAKE] Re-read ONLY .claude-agents/status/orchestrator.md and your own status file. If ACTIVE, do exactly one task. If WAIT, say once that you are WAIT and stop." C-m
  echo "[$(date +%H:%M:%S)] baton change -> wake ${agent} (pane ${pane})"
}

echo "=== Cadence Agent Watcher ==="
echo "Watching: $ORCH_FILE"
echo "Also watching specialist files in: $STATUS_DIR"
echo "tmux session: $TMUX_SESSION"
echo "Poll interval: ${POLL_INTERVAL}s"
echo
echo "Pane layout (session=${TMUX_SESSION}):"
echo "  1 = orchestrator"
echo "  2 = watcher"
echo "  3 = backend"
echo "  4 = frontend"
echo "  5 = qa"
echo

initial_active="$(parse_active_agent || true)"
initial_assignment=""
if [[ -n "${initial_active:-}" ]]; then
  initial_assignment="$(parse_assignment_line "$initial_active" || true)"
fi

echo "Self-test:"
[[ -f "$ORCH_FILE" ]] && echo "  OK: orchestrator.md exists" || echo "  WARN: orchestrator.md missing"
echo "  OK: backend -> pane 3"
echo "  OK: frontend -> pane 4"
echo "  OK: qa -> pane 5"
if [[ -n "${initial_active:-}" ]]; then
  echo "  OK: active agent = $initial_active"
  echo "  OK: active assignment = ${initial_assignment:-<missing>}"
else
  echo "  WARN: no active agent parsed"
fi
echo
echo "Press Ctrl-C to stop."
echo

orch_hash="$(hash_file "$ORCH_FILE")"
backend_hash="$(hash_file "$STATUS_DIR/backend.md")"
frontend_hash="$(hash_file "$STATUS_DIR/frontend.md")"
qa_hash="$(hash_file "$STATUS_DIR/qa.md")"

last_active="${initial_active:-}"
last_assignment="${initial_assignment:-}"

echo "[$(date +%H:%M:%S)] Initial orchestrator state: active=${last_active:-unknown}"
if [[ -n "${last_active:-}" ]]; then
  wake_specialist "$last_active"
fi

while true; do
  new_backend_hash="$(hash_file "$STATUS_DIR/backend.md")"
  new_frontend_hash="$(hash_file "$STATUS_DIR/frontend.md")"
  new_qa_hash="$(hash_file "$STATUS_DIR/qa.md")"

  if [[ "$new_backend_hash" != "$backend_hash" ]] || [[ "$new_frontend_hash" != "$frontend_hash" ]] || [[ "$new_qa_hash" != "$qa_hash" ]]; then
    backend_hash="$new_backend_hash"
    frontend_hash="$new_frontend_hash"
    qa_hash="$new_qa_hash"
    wake_orchestrator
  fi

  new_orch_hash="$(hash_file "$ORCH_FILE")"
  if [[ "$new_orch_hash" != "$orch_hash" ]]; then
    orch_hash="$new_orch_hash"
    active="$(parse_active_agent || true)"
    assignment=""
    if [[ -n "${active:-}" ]]; then
      assignment="$(parse_assignment_line "$active" || true)"
    fi

    if [[ -z "${active:-}" ]]; then
      echo "[$(date +%H:%M:%S)] WARNING: Could not parse active agent from $ORCH_FILE"
    elif [[ "$active" != "$last_active" ]] || [[ "$assignment" != "$last_assignment" ]]; then
      last_active="$active"
      last_assignment="$assignment"
      wake_specialist "$active"
    else
      echo "[$(date +%H:%M:%S)] orchestrator.md changed but baton unchanged (${active})"
    fi
  fi

  sleep "$POLL_INTERVAL"
done
