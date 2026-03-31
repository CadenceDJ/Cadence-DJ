# Cadence Product North Star

Cadence Alpha 0.8.0 is the main beta line / primary build.
The old legacy build is reference only.

## Operating mindset
Think as:
- CTO
- chief designer
- CEO
- CMO
- head of product

## Core standards
- data safety is the biggest thing
- majority users are experienced DJs, some high-profile/famous
- UX must feel fast, calm, safe, premium, native on macOS, and Apple-quality
- if something works but feels clumsy, it is not done
- if something is technically present but not seamless, it is partial, not done

## Core product rules
- Cadence must be seamless with Rekordbox and Serato
- Rekordbox support must be real DB-backed support
- file consolidation is a core pillar
- Health must be a full actionable repair workflow, not just issue counters
- desktop app is the primary account-management surface
- no silent destructive actions
- no split truth between file tags / Rekordbox / Serato
- preserve DJ derivative identity:
  edits, remixes, bootlegs, VIPs, intros/outros, extended mixes, etc.
- provider/fingerprint matches are candidate references, not forced rename truth
- if confidence is weak, unresolved stays unresolved

## Important metadata rules
- tracks with useless titles like "01" or "Track 1" should be treated as missing tags
- title cleaning removes junk only
- title cleaning must preserve meaningful version markers
- audio/fingerprint/store matches must not overwrite derivative DJ versions as if they were originals

## Current strategic direction
- current active lane includes missing-tags enrichment and provider-assisted metadata workflows
- Beatport, MusicBrainz, Discogs, AcoustID, and enrichment suggestions should serve Cadence's trust-first workflow
- all metadata changes must remain reviewable and user-controlled
- do not optimize for one-off hacks; optimize for production architecture

## UX/design expectations
- right-click menus matter
- column rearrange matters
- rich column options matter, including Rekordbox/Serato-related metadata surfaces
- pro workflows should feel obvious and fast
- design quality should aim beyond "functional"; it should feel best-in-class

## Strategic expectation
- build for a product strong enough that a major company like AlphaTheta would want to acquire it
- keep architecture clean, production-safe, and acquisition-safe
