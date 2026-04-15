# Cadence — Session Pickup

## State in one paragraph

Desktop auth sign-in root cause is fixed and the website-side fix (state
passthrough in `desktop-callback` + Apple OAuth cookie `SameSite=None; Secure`)
has been pushed and deployed — GitHub's Vercel integration reports that
commit as Production `success`, and a single behavioral probe of the live
route matches the new code. That is build-and-deploy evidence plus a
point-in-time probe, not a full end-to-end retest. Desktop-side hardening
(visible error on state mismatch instead of silent 30s stall) is committed
locally but not yet in any binary. A three-method runtime retest is the
remaining gap before the auth issue can be fully closed, and it is
currently input-blocked by credentials + Turnstile + the standing
Tauri-no-computer-use preference on the desktop-side deep-link receipt.

The active implementation lane is routing long-running remediation actions
through the top-right Activity flow so the app stays usable under load.
Duplicate cleanup apply and the three relocate call sites are landed.
`handleBatchRemove` and `batch_resolve_sync_conflicts` are the next call
sites. `doRestore` and `undo_last_relocate` are deferred until each is
confirmed to be on the current iCloud-era backup path. The rekordbox
cleanup XML export is intentionally left unrouted — it is on a stale path
and is not extended by this lane.

## Open items

- **Must fix before beta (1/2):** Three-method auth retest. Currently
  input-blocked: no credentials, Turnstile captcha on the forms, and the
  desktop-side deep-link receipt depends on Cadence.app under the standing
  Tauri preference. Shortest path to closure is a user-supplied
  three-screenshot artifact.
- **Must fix before beta (2/2):** Finish routing remaining long-running
  remediation actions through Activity. See `plans/current-plan.md` → Beta
  blockers for the authoritative call-site list, current direction rules
  (rekordbox DB-file workflow, iCloud backup), and deferred/stale paths.
- Ship the committed desktop auth hardening in the next binary build — no
  version bump needed, no approval beyond the normal release gate.
- Track: add an end-to-end auth round-trip smoke test covering
  Cadence.app → browser → deep-link → signed-in state for all three
  methods.

## Where to look

- Current plan: plans/current-plan.md
- Operating standard: plans/CADENCE-OPERATING-STANDARD.md
- North star: plans/product-north-star.md
- Architecture proposals: plans/ARCHITECTURE-PROPOSALS.md
- Where things live: WHERE.md
- Frozen history: plans/archive/

## Working state

Working tree is clean on main. Both the lane's code commits and brain
refresh commits are local-only — nothing has been pushed. Resume from
`plans/current-plan.md`.
