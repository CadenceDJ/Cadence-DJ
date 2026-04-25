# CLAUDE.md — Cadence Project Rules

## Source of Truth
- The latest local repo state is the source of truth
- Do not follow stale tmux/orchestrator/multi-agent direction
- Canonical planning lives in `plans/` — not in `.claude-agents/`
- **Read first (compact, <250 lines):** `plans/CADENCE-CURRENT-EXECUTION.md`
- Primary canon: `plans/CADENCE-MASTER-STATUS.md` (with 2026-04-25 supersession note for numerics)
- Current audit workspace: `plans/audit-2026-04-25-pre-release/` (00–07 + `evidence/A2-0..A2-4`)
- Product vision: `plans/product-north-star.md`
- Operating discipline: `plans/CADENCE-OPERATING-STANDARD.md`
- **Do NOT use as execution truth:** `PICKUP.md`, `.context/TRUTH.md`, `.context/ISSUES.md`, `.context/DECISIONS.md`, `.context/VERIFY.md`, `~/.claude/projects/.../memory/session-*.md`. See `plans/context-diet-2026-04-25/LOW-TRUST-FILE-MAP.md`.
- **Archived 2026-04-25 (superseded):** `plans/archive/superseded-2026-04-25/current-plan.md` and `SPRINT-BACKLOG.md`. Do not resurrect.
- Session memory files in `~/.claude/` are reference only, not active direction

## Working Style
- Think before acting. Diagnose before patching.
- Prefer the smallest correct change — unless a larger change materially improves product quality, maintainability, safety, or UX. Then take the larger move.
- Do not stay trapped in tiny conservative changes out of habit.
- Do not do random rewrites or cleanup for its own sake.
- Checkpoint after meaningful work: what changed, verification result, commit, what remains.
- After each major task, include a Self-Review (see `plans/CADENCE-OPERATING-STANDARD.md` for the full continuous improvement loop).

## Tool Usage (Mandatory)
For EVERY major task, re-evaluate the best tools:
- Perform a task-specific tool audit before starting
- Use MCPs, CLIs, skills, plugins, build tools, devtools, runtime tools, browser tools, screenshot tools, and any other stronger capability available
- Do NOT default to plain code reading / local reasoning when better tools exist
- Do NOT assume the same tools are right for every task
- If the current tool stack is insufficient, consider/propose safe additions
- Use skills (`/ux-heuristics`, `/refactoring-ui`, `/design-system`, `/click-path-audit`, `/browser-qa`, etc.) when the task is UI/UX/design, not just code
- Use dev-only automation, seeded states, and runtime inspection to reduce human testing dependency

## Autonomous Execution
- Do NOT stop for routine permission when the path is clear
- Do NOT say "ready for next direction" or "the ball is in your court"
- Do NOT drift into checkpoint/summary mode while real work remains
- Continue automatically until hitting a true blocker or approval gate
- True blockers: destructive decisions, credentials, production changes, major structural rewrites
- NOT blockers: choosing between reasonable implementation options, CSS decisions, copy improvements

## Major Change Rule
Larger structural changes are allowed and sometimes necessary. But:
- Propose first for approval before implementing
- Use the Major Change Proposal format (what, why, risks, alternatives, recommendation)
- Do not silently rewrite architecture, data models, or navigation structure

## Anti-Drift Rules
- Do NOT overstate readiness. "Code exists" ≠ "works" ≠ "trustworthy" ≠ "beta-ready"
- Do NOT polish CSS while real functional uncertainty remains
- Do NOT treat visual improvement as equivalent to functional completeness
- Every panel must be judged on BOTH visual quality AND functional depth
- After each pass of work, do a self-review: what was solved, what wasn't, what worsened
- Use grouped root-problem planning, not flat todo lists

## Execution Rules
- Always inspect relevant files before editing.
- Reuse existing logic when correct. Do not inherit bad patterns just because they exist.
- Keep patches focused. If a task can be solved in 1-3 files, prefer that.
- Do not run unrelated formatting/cleanup unless explicitly requested.
- After editing: run validation (tsc, build, tests), report what changed, note risks.

## Product Standard
- Cadence is a premium DJ library operating system, not a dev build with features.
- Optimize for v0.9.5 beta quality and v1.0 product quality.
- Trust, safety, and clarity before destructive actions are non-negotiable.
- Do not overstate completeness. Separate confirmed / inferred / unknown.
- Do not pretend something worked if it did not.

## Code Quality
- Immutability by default. New objects, not mutation.
- Files under 800 lines preferred. Extract when files grow dangerous.
- Functions under 50 lines. No deep nesting beyond 4 levels.
- Handle errors explicitly. No silent swallowing.
- Validate at system boundaries. No hardcoded secrets.

## UI / UX Rules
- Beauty through discipline, not decoration.
- Strong hierarchy, spacing, and composition over effects.
- Premium interfaces feel controlled, not noisy.
- Motion supports comprehension. No gimmicky animation.
- Different screens should feel meaningfully different.

## Git / Safety
- Never assume destructive git operations are acceptable.
- Do not bump versions, create tags, or push unless explicitly asked.
- Prefer additive, reversible changes.
- No Co-Authored-By tags. No Anthropic/Claude references in anything we build.

## Architecture
- Preserve the product's core purpose.
- If implementation reveals a structural issue, state it clearly.
- If a surface needs redesign rather than polish, say so.
- Do not quietly patch around architecture problems.

## Ask Before
- Deleting files or dependency installation
- Schema/data migrations
- Auth/config changes with production impact
- Irreversible or environment-wide actions

Note: Larger refactors are explicitly allowed when they materially improve product quality, maintainability, or safety. The "ask before" rule applies to destructive or irreversible operations, not to justified restructuring.
