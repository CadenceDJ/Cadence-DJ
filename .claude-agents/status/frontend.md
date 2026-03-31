# Frontend Agent — Waveform rendering regression fix

## Status: COMPLETE

## Task
Fix waveform draw layer missing at runtime — container/grid/playhead visible but the actual frequency-colored waveform canvas was blank.

## Root Cause
Race condition between offscreen pre-render (Effect 2) and blit setup (Effect 3) in `WaveformBar`. The offscreen canvas was stored in a **ref** (`offscreenRef`), which is not reactive. When `data` and `canvasSize` arrived in different render cycles, Effect 3 could run before Effect 2 completed, find `offscreenRef.current === null`, and fall through to the grey placeholder branch — permanently painting a dead placeholder with `blitRef.current = () => {}`.

Since refs don't trigger re-renders, Effect 3 never re-ran when the offscreen was later created by Effect 2.

## What Changed

### WaveformRenderer.tsx — `WaveformBar` component
- **`offscreenRef` → `offscreenCanvas` (useState)**: Converted from `useRef` to `useState` so the blit setup effect properly re-triggers when the offscreen canvas becomes available.
- **Effect 2 (pre-render)**: Now calls `setOffscreenCanvas(offscreen)` instead of `offscreenRef.current = offscreen`, and uses `offscreenCanvas` in its skip-guard.
- **Effect 3 (blit setup)**: Now checks `offscreenCanvas` (state) instead of `offscreenRef.current` (ref), and includes `offscreenCanvas` in its dependency array. This guarantees re-evaluation when the offscreen is ready.

## Files Changed
1. `src/components/WaveformRenderer.tsx` — 5 lines changed (ref→state, dependency fix)

## Verification
- `npx tsc --noEmit` — clean (0 errors)
- `npx vite build` — clean (built in 940ms)

## What Remains
- Runtime validation: visually confirm waveform draws correctly with real track data (requires running app)
- WaveformOverview uses its own independent offscreenRef — not affected (it's a simpler single-pass render)

## Likely Next Lane
- QA: verify waveform fix with real track
- Backend: B2 backup_serato + both-target atomicity (queued)
