# Current Plan

Repo: /Users/nadim/Projects/Cadence-Rust
Branch: main

## Grounded in: product-north-star.md

## Lane 1: Enrichment Pipeline — COMPLETE
- [x] Tier 1 bulk enrich UI ("Enrich Selected" in Missing Tags)
- [x] Frontend perf fix (library cache)
- [x] Backend rekordbox write completeness (all 10 fields)
- [x] Backend keychain blocker fix (file-based dev credentials)
- [x] Backend AcoustID in batch pipeline (Tier 2)
- [x] Backend focus steal fix
- [x] Frontend Tier 2 integration + derivative warning + fillMode fix
- [x] QA validation — all checks PASS

## Lane 2: Health Repair Workflows — COMPLETE
- [x] Frontend + backend inspection of 5 Health categories
- [x] Backend batch_flag_tracks + batch_relocate_tracks
- [x] Frontend multi-select + batch toolbar (all 5 drilldowns)
- [x] Backend batch_resolve_sync_conflicts + FK fix
- [x] QA validation — all checks PASS

## Lane 3: UX Polish — COMPLETE
- [x] UX gap inspection
- [x] Health drilldown right-click context menus
- [x] Sort improvements
- [x] Health → Library round-trip navigation
- [x] QA validation — 20/20 PASS
- [ ] Multi-column sort (deferred — tracked as Issue #10)

## Deferred: Manual Desktop Validation (M1-M23)
23 manual checks across all 3 lanes. User runs when convenient.

## Commit Checkpoint
Three lanes of work are code-complete and QA-validated. Recommend a commit checkpoint before starting the next lane.

## Known Gaps (documented, not blocking)
- Multi-column sort (Issue #10, deferred)
- Entitlement guard on batch actions (LOW)
- Serato field-level sync write (deferred)
- Audit trail old_value (LOW)
- MusicBrainz label extraction (LOW)
- Discogs connect UI (LOW)
- lib.rs monolith (tech debt)
- No frontend tests, 25 Rust unit tests
- 23 manual desktop checks unexecuted

## File Ownership
| Agent | Owns |
|-------|------|
| Backend | `src-tauri/` |
| Frontend | `src/` |
| QA | validation conclusions, test planning, pass/fail reporting |
| Desktop Automation | real GUI execution + control-lane duties |
