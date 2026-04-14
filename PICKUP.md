# Cadence — Session Pickup

**Version:** 0.9.6
**HEAD:** 3ae8f4d
**Last updated:** 2026-04-14
**Resume keyword:** cadence-v0.9.6-auth-verify

## State in one paragraph

Desktop auth sign-in root cause fixed. Website-side fix (state passthrough in
`desktop-callback` + Apple OAuth cookie `SameSite=None; Secure`) is proven live
on production as `08058de`. Desktop-side hardening (visible error on state
mismatch instead of silent 30s stall) is committed locally as `2343eab` but
not yet pushed or shipped in a binary. The three-method runtime retest is the
only remaining gap before the auth issue can be closed.

## Open items

- **Must fix before beta (1/2):** Retest email/password, Google, Apple
  against installed 0.9.6. Collect autonomously by default; user-side
  screenshots are a fallback. The precise remaining constraint is working
  sign-in credentials for the Turnstile-gated forms.
- **Must fix before beta (2/2):** Route long-running remediation actions
  through Activity (Task Center) so the app stays usable under load.
  Duplicate cleanup apply, `batch_relocate_tracks`, `relocate_track`, and
  `export_rekordbox_cleanup_xml` currently bypass `addTask` and freeze the
  panel. Architecture is in place — see `plans/current-plan.md` → Beta
  blockers for the call-site list and scope.
- Ship desktop hardening (`2343eab`) in the next build — no version bump, no
  approval beyond the normal release gate.
- Track: add an end-to-end auth round-trip smoke test covering Cadence.app →
  browser → deep-link → signed-in state for all three methods.

## Where to look

- Current plan: plans/current-plan.md
- Operating standard: plans/CADENCE-OPERATING-STANDARD.md
- North star: plans/product-north-star.md
- Architecture proposals: plans/ARCHITECTURE-PROPOSALS.md
- Previous pickup: plans/archive/v0.9.5/PICKUP-0407-v095.md
- Where things live: WHERE.md

## Working state

Tree clean at 3ae8f4d on main. Cleanup commit (plans/docs archive + canonical
refresh + WHERE.md) is local-only, not pushed. Resume from plans/current-plan.md.
