# Read-First Protocol — Cadence (binding for future sessions)

> Future Claude / Codex / human session: read this file's rules, then `CADENCE-CURRENT-EXECUTION.md`, then stop. Do not load anything else until you have a specific need.

## Hard rule: load on demand, not on entry

Cadence guidance has been organized so a fresh session needs **<5 KB of context** to know what's authoritative and what's pending. Do not load:
- the 38 KB `CADENCE-MASTER-STATUS.md` unless you have a specific lookup
- the 23 KB `04-TRUST-FLOW-MAP.md` unless you're about to touch a trust flow
- the 19 KB rewrite watchlist unless you're scoping a rewrite
- ANY `.context/*` file beyond seeing the redirect stubs
- ANY `PICKUP.md`, `MEMORY.md`, or `session-*.md` for execution truth

## Entry sequence (every fresh session)

1. **Project CLAUDE.md** — auto-loaded. Source-of-truth pointers.
2. **`plans/CADENCE-CURRENT-EXECUTION.md`** — read in full (compact).
3. **STOP.** Wait for the user's actual ask.
4. Then load the smallest possible additional file based on the ask.

## On-demand reads (specific question → specific file)

| Question | Read |
|----------|------|
| "What ships in 0.9.7?" | `CADENCE-CURRENT-EXECUTION.md` § Confirmed 0.9.7 blockers |
| "What rewrites for 1.0?" | `plans/audit-2026-04-25-pre-release/05-REWRITE-WATCHLIST.md` |
| "Trust contract for flow X?" | `plans/audit-2026-04-25-pre-release/04-TRUST-FLOW-MAP.md` (grep for flow name first) + relevant `evidence/A2-*-*.md` |
| "Hardcoded count for file X?" | `plans/audit-2026-04-25-pre-release/03-HARDCODED-DEBT.md` (grep first) |
| "File-size / concern-count for monolith X?" | `02-STRUCTURAL-INVENTORY.md` |
| "Phase 1A/1B contract for IPC X?" | grep `AUDIT-PHASE-1A-EVIDENCE.md` and `1B-EVIDENCE.md`, then `evidence/A2-1-rust-code-trace.md` |
| "What audit pass next?" | `06-AUDIT-EXECUTION-PLAN.md` § Phase A2 |
| "What was decided / when?" | `.context/DECISIONS.md` (banner-stamped, append-only, append-only intent) |
| "What's the operating standard / role / discipline?" | `CADENCE-OPERATING-STANDARD.md` |
| "What's the product vision?" | `product-north-star.md` |
| "What were the premium standards locked?" | `07-PREMIUM-STANDARDS-ADDENDUM.md` |
| "What's the latest history?" | `git log --oneline -30` (NOT `PICKUP.md`) |

## Do NOT read for execution truth (will drift you)

- `PICKUP.md` — handoff-skill draft; banner-stamped; tooling-required path
- `.context/TRUTH.md` — redirect stub
- `.context/ISSUES.md` — redirect stub
- `.context/DECISIONS.md` — judgment context only, not current state
- `.context/VERIFY.md` — checklist starter
- `plans/archive/*` — historical
- `~/.claude/projects/-Users-nadim/memory/MEMORY.md` — cross-project router; auto-loaded; not Cadence execution truth
- `~/.claude/projects/-Users-nadim/memory/session-*.md` — low-trust hint; not execution authority
- ANY file flagged in `LOW-TRUST-FILE-MAP.md`

## Targeted-read patterns (replace giant loads)

```bash
# Get a flow's terminal mapping without loading 14 KB:
grep -nA 8 "Sync execute" plans/audit-2026-04-25-pre-release/04-TRUST-FLOW-MAP.md

# Find a specific file's hardcode count without loading 8 KB:
grep -A 1 "HealthPanel.css" plans/audit-2026-04-25-pre-release/03-HARDCODED-DEBT.md

# Locate a specific Rust command in lib.rs (6,728 lines):
grep -n "fn replace_audio_file" src-tauri/src/lib.rs src-tauri/src/core/*.rs

# Recent commit context:
git log --oneline -20

# Working-tree state:
git status --short
```

## Authority cascade

When sources disagree, this is the order of precedence:

1. **Repo HEAD code** — truth-by-execution
2. **A2 evidence** — most recent rigorous trace
3. **Phase 1A / 1B evidence** — verified contracts
4. **`CADENCE-MASTER-STATUS.md`** — sprint board + Release Gate
5. **`CADENCE-OPERATING-STANDARD.md`** — operating discipline
6. **`product-north-star.md`** — vision

A claim in master-status that contradicts repo HEAD or A2 evidence loses.

## When to update files

- **`CADENCE-CURRENT-EXECUTION.md`** — when phase advances (A2.4 → A2.5 → A2.6 → ...) OR when a new blocker is added or resolved.
- **`CADENCE-MASTER-STATUS.md`** — when a sprint formally closes; not for every patch.
- **`AUDIT-PHASE-1A/1B-EVIDENCE.md`** — append only when a new contract is verified or refuted.
- **`audit-2026-04-25-pre-release/evidence/A2-*.md`** — new file per pass; never overwrite earlier ones.
- **`PICKUP.md`** — let `handoff` skill write at session end.
- **`.context/DECISIONS.md`** — append for genuine durable decisions.
- **`.context/TRUTH.md`** / **`ISSUES.md`** stubs — do not edit; redirect-only by design.
- **archived files** — do not edit; they're frozen by archive timestamp.

## Anti-pattern

- "Let me read all the audit files to understand the state" — NO. Read `CADENCE-CURRENT-EXECUTION.md`, then ask the user what they want.
- "Let me re-read PICKUP.md to see what's current" — NO. PICKUP is low-trust by policy.
- "Let me check what `current-plan.md` says" — that file is archived; if you found it, you're reading from archive/. Stop.
- "Let me load master-status for context" — only if a question requires it; else grep.

## Compliance check (for future audit-of-audit)

A new agent starting a Cadence session should be able to answer "what ships in 0.9.7?" and "what's the next audit pass?" within 2 minutes by reading only `CADENCE-CURRENT-EXECUTION.md`. If they had to load anything else first, the protocol failed.
