# Cadence — Session Pickup

**Version:** 0.9.6
**HEAD:** 3ae8f4d
**Last updated:** 2026-04-14
**Resume keyword:** cadence-v0.9.6-auth-verify

## State in one paragraph

Desktop auth sign-in root cause fixed. Website-side fix (state passthrough in
`desktop-callback` + Apple OAuth cookie `SameSite=None; Secure`) was pushed
as `08058de`, and GitHub's Vercel integration reports that deploy as
Production `success`; a single behavioral probe of the live route is
consistent with the new code, but that is build-and-deploy evidence plus a
point-in-time probe, not a full end-to-end retest. Desktop-side hardening
(visible error on state mismatch instead of silent 30s stall) is committed
locally as `2343eab`, unpushed, not yet in any binary. A three-method runtime
retest is the remaining gap before the auth issue can be fully closed, and
it is currently input-blocked by credentials + Turnstile + the standing
Tauri-no-computer-use preference on the desktop-side deep-link receipt.

## Open items

- **Must fix before beta (1/2):** Retest email/password, Google, Apple
  against installed 0.9.6. Currently input-blocked: no credentials,
  Turnstile captcha on the forms, and the desktop-side deep-link receipt
  depends on Cadence.app under the standing Tauri preference. Shortest
  path to closure is a user-supplied three-screenshot artifact.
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
