# v0.9.4 Master Fix Plan

**Last updated:** 2026-04-06 (DJ-ready audit reconciliation)
**Sources:** DJ-ready code audit (2026-04-06), runtime validation notes (2026-04-01), original master fix plan, 30+ commits since handoff, repo truth

---

## Audit Reconciliation

### Where the new audit is STRONGER than old planning
- **Component inventory is complete.** Every panel, modal, flow mapped with code-level detail. Old plan had groupings but not specifics.
- **Set Builder / Practice mode honest assessment.** New audit correctly rates Practice as "demo, not practice tool" and Set Builder as "library explorer, not gig prep." Old plan deferred these as "concept redesigns" without clarity on what a DJ would actually say.
- **Stores enrichment system properly valued.** Audio fingerprinting + cross-service diff + field-level apply is a genuine differentiator. Old plan underplayed it.
- **Safety messaging validated across all destructive surfaces.** Sync, Organize, Backup, Export all have proper confirmation flows. Old plan flagged these as needing work but most were already fixed.
- **Copy quality confirmed professional.** DJ-literate, no marketing fluff, no emojis (after cleanup commits). This was a concern in old plan — now resolved.

### Where the new audit is TOO OPTIMISTIC
- **"92% ready" framing is dangerous.** The audit was code-only, not runtime. Nadim's runtime test exposed problems code review cannot see: text too small on real monitors, glass effects pixelated on non-retina, waveform quality gap, enrichment wrong matches.
- **Library panel rated "zero issues" — false.** Runtime notes say text is 9-10px (too small), hard to read on Viotek displays. The code is solid; the design values are wrong.
- **Health panel rated "smooth, professional" — partially false.** Code is great but runtime found cards "too dim to read, text too small" on real monitors.
- **"No dead buttons" claim needs runtime proof.** Code paths exist but several have never been exercised with real data (backup restore, organize conflicts, batch enrichment apply).
- **Waveform not mentioned in audit at all.** This is a core DJ feature — currently paused with 5 fixes committed but NOT runtime-verified. The audit skipped it entirely.

### Where older runtime truth STILL MATTERS MORE
1. **"Text all over is too small. Hard to read."** — This is Nadim's direct feedback from testing. The audit didn't catch this because it read code, not pixels.
2. **"People wouldn't know where to look or how to flow"** — Hierarchy problem. Audit confirmed components exist but couldn't assess visual hierarchy on screen.
3. **Waveform stays chunky on first load** — ANLZ data resolution gap. 5 fixes committed, none runtime-verified.
4. **Enrichment tag-write error on specific paths** — One observed runtime failure. decode_file_url fix is unit-tested but not proven in all edge cases.
5. **Backup restore confirmation NEVER runtime-tested** — Trust-critical. Code exists. Never clicked.
6. **Glass effects pixelated on non-retina (Viotek)** — Display quality policy defined but not fully applied.
7. **Community profile "ugly as fuck"** — Improved from raw form to inline prompt, but still needs Cadence branding.

### Where sources AGREE
- Engineering foundation is solid (virtual scroll, Activity Center, Commander, 119 Tauri commands)
- Health scan animation is premium
- Safety messaging on destructive ops is good (after fixes)
- Set Builder / Practice are correctly labeled "Early Preview"
- Copy quality is professional after emoji/polish cleanup
- Library handles 23K tracks without lag

### Where sources CONFLICT
- New audit says "ship Library as-is" — runtime notes say typography is too small
- New audit says "Health diagnostics best-in-class" — runtime notes say cards are too dim
- New audit rates Stores as "differentiator" — runtime notes say "empty search state, no browsable content"
- New audit found "zero TODO/FIXME in UI" — true, but missing the implicit TODOs (design token propagation, per-panel sizing fixes)

---

## Corrected Current Truth

### Confirmed Excellent — Ship As-Is
- **Virtual scrolling** at 21K+ tracks — runtime-verified smooth
- **Health scan choreography** — animated ring, 2.5s min per module, rAF chasing
- **Activity Center** — 8/8 workflows wired, grouped state display, badge behavior
- **Commander palette** — 23+ commands, fuzzy search, keyboard shortcuts
- **Camelot wheel** — interactive key filtering, color-coded, accurate compatibility
- **Sidebar navigation** — source tabs, collapsible sections, playlist create/rename
- **Sync workflow** — 3-direction, 4-stage, auto-backup, trust messaging
- **File Organizer** — conflict resolution, preview, DB auto-update, backup-before-move
- **USB Export** — playlist selection, dedup, folder structures, progress, safety note
- **Backup local/cloud** — quota display, restore confirmation, change logs
- **Enrichment backend** — Lucene escaping, trust filter, comma retry, artist/title splitting, artwork URLs
- **Splash screen** — animated wave bars, audio chime, DJ-literate copy
- **Stale Tracks rename** — across 7 files, correct naming
- **Source preference persistence** — sync init from localStorage
- **Start view** — All Tracks default (was Library Health)
- **Feedback banner** — dismissible with localStorage
- **Error toast sizing** — 420px, word-break
- **Subpixel borders** — 0.5px → 1px across 17 files

### Must Fix Before DJ Beta
| # | Issue | Root Cause | Why It Matters | Runtime Status |
|---|-------|-----------|----------------|----------------|
| 1 | **Waveform: chunky on first load, not runtime-verified** | ANLZ data resolution + 5 committed fixes never tested | Core DJ feature. A DJ will judge the app by its waveform quality. | 5 fixes committed, NONE runtime-verified |
| 2 | **Text too small across panels** | Hardcoded 9-13px values bypass design tokens | Nadim: "text all over is too small. hard to read." Direct user feedback. | Global token pass done but propagation limited |
| 3 | **Backup restore never runtime-tested** | Confirmation dialog code-verified only | Trust-critical. Overwrites live library. If it fails silently, DJ loses data trust. | NEVER tested at runtime |
| 4 | **Enrichment tag-write path edge cases** | decode_file_url unit-tested, one runtime failure observed | If DJ applies enrichment and it fails, trust is broken. | Partially verified |
| 5 | **Audio playback** | IPC fallback fix committed (c242b0f) | Can't preview tracks = useless. | Fix committed, needs re-test |

### Should Fix Before DJ Beta
| # | Issue | Why |
|---|-------|-----|
| 6 | **Set Builder: no track removal** | DJ can reorder but can't remove a bad track. Must rebuild. Feels broken. |
| 7 | **Command palette discoverability** | New users won't find Cmd+K. One-time toast would solve it. |
| 8 | **Health overview card readability** | Cards "too dim to read" (runtime feedback). Contrast bump done but may need more. |
| 9 | **Missing Tags UI hierarchy** | Toolbar cramped, review cards small. Layout/design problem. |
| 10 | **Vite security patch** | High-severity path traversal. npm audit fix. |

### Acceptable Beta Limitations (if clearly labeled)
- **Practice Mode** — crossfader + compatibility score. No waveform, effects, or loops. "Early Preview" label is honest and appropriate.
- **Set Builder** — generates from library, no seed tracks, no AI vision input. "Early Preview" label correct.
- **Light theme** — re-enabled with 688 CSS rules but still washed. Toggle exists, DJs mostly use dark anyway.
- **Community** — inline prompt, not fully Cadence-branded. Functional but not premium.
- **Stores** — enrichment works, but no browsable charts/top 100. Genre suggestion buttons on Apple Music empty state help.
- **Waveform premium quality** — improved but not Lexicon-quality. Acceptable for beta if it renders at all.
- **Energy arc visualization** — data not populated. Low priority.

### Longer-Term Opportunities (v0.9.5+)
- Set Builder full AI redesign (seed tracks, vision input, energy flow control)
- Practice dual-deck with waveforms, effects, looping
- Stores browsable content (charts, new releases, top 100)
- Community Cadence-branded profile
- Architecture extraction (LibraryPanel 3051 lines, lib.rs 5549 lines)
- Design token centralization (blur tiers, shadow tokens, spacing grid)
- Z-index documentation
- Enrichment Phase 2 scoring tuning
- Apple-style contextual tips system

---

## Priority Reset (from reconciled truth)

Ranked by: DJ trust > first-use credibility > daily-driver usability > premium feel > safety.

```
1. WAVEFORM RUNTIME VERIFICATION
   Why: Core DJ feature. 5 fixes committed, zero verified. If waveform is broken,
   the app fails the first 10 seconds of a DJ's evaluation.
   Affected: WaveformRenderer.tsx, lib.rs (ANLZ/FFT pipeline)
   Verification: npx tauri dev → select track → waveform renders instantly → zoom works

2. AUDIO PLAYBACK RE-TEST
   Why: Can't play a track = can't evaluate the app. IPC fallback fix committed.
   Affected: audio subsystem, convertFileSrc
   Verification: spacebar on selected track → audio plays

3. BACKUP RESTORE RUNTIME VERIFICATION
   Why: Trust-critical. If a DJ hits Restore and it fails or does something unexpected,
   they will never trust the app again. NEVER tested at runtime.
   Affected: BackupsPanel.tsx, backup Tauri commands
   Verification: Create backup → modify something → Restore → verify original state

4. ENRICHMENT TAG-WRITE EDGE CASES
   Why: One runtime failure observed. If "Apply" fails, DJ loses trust in enrichment.
   Affected: batch_write_tags_inner, decode_file_url
   Verification: Enrich 5 tracks → Apply → verify tags written to files

5. TEXT SIZE / READABILITY PASS
   Why: Nadim's #1 feedback. Every panel. "Hard to read."
   Affected: CSS across 30+ files, hardcoded px values
   Approach: Identify remaining hardcoded 9-13px values, bump to 13-15px minimum

6. SET BUILDER TRACK REMOVAL
   Why: Can't remove a track from generated set. Only option is rebuild.
   Affected: PrepPanel.tsx
   Approach: Add X button per track row, recalculate transitions on removal

7. VITE SECURITY PATCH
   Why: High-severity vulnerability. npm audit fix.
   Affected: package.json / lock file

8. COMMAND PALETTE DISCOVERABILITY
   Why: New user won't find Cmd+K without a hint.
   Affected: AppShell.tsx or Toast system
   Approach: One-time toast on first app launch

9. HEALTH CARD + MISSING TAGS READABILITY
   Why: Runtime feedback says cards too dim, toolbar cramped.
   Affected: HealthPanel.tsx, MissingTagsPanel CSS

10. COMMUNITY PROFILE BRANDING
    Why: "Ugly as fuck" → improved to inline prompt → still needs Cadence quality.
    Affected: CommunityPanel.tsx / ProfileSetup.tsx
```

---

## Release Gating (unchanged, but re-verified)
- [ ] Waveform renders on track load (runtime-verified)
- [ ] Audio playback works (runtime-verified)
- [ ] Backup restore confirmation dialog works (runtime-verified)
- [ ] Enrichment apply succeeds on real tracks (runtime-verified)
- [ ] Text readable across all panels on non-retina display
- [ ] All beta labels present on incomplete features
- [ ] Full manual walkthrough completed
- [ ] `NEXT_PUBLIC_APP_URL=https://cadencedj.com` confirmed on Vercel

## Protect What Works
Do NOT break these during fixes:
- Health scan animation (rotating ring, phase progression)
- Library table virtual scrolling at 21K+ tracks
- Activity Center (grouped states, amber/rose badge)
- Camelot key coloring
- Health overview repair-queue ordering
- Commander palette navigation
- Sidebar nav reorganization
- All safety messaging on destructive ops

---

## Tool Stack Used This Session

| Tool/Skill/Plugin | Why Chosen | Contribution |
|-------------------|-----------|--------------|
| Agent (Explore) x5 | Deep codebase exploration across all surfaces | Complete component inventory, CSS system audit, Rust backend audit, navigation mapping |
| Trail of Bits marketplace + plugins | Security audit context | audit-context-building, differential-review, static-analysis, second-opinion installed |
| Superpowers marketplace | Enhanced workflows | superpowers, superpowers-chrome, elements-of-style, episodic-memory installed |
| Skills-curated marketplace | Planning and extraction | planning-with-files, humanizer, skill-extractor installed |
| code-simplifier plugin | Code quality | Installed for future simplification passes |
| typescript-lsp plugin | TS analysis | Installed for type-level analysis |
| Grep (ripgrep) | Panic/unwrap audit in Rust | Found 3 panics (2 env-var, 1 GEOB safety net) + 32 unwraps (26 in tests, 6 in production-adjacent) |
| Git log/diff/status | Repo truth verification | 7 commits since handoff, 9 deleted screenshots in working tree |
| Read (4 planning docs) | Reconciliation source material | Runtime notes, master plan, current plan, session handoff |
| TypeScript compiler | Build verification | Clean compile confirmed |
