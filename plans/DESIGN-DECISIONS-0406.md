# Design Decisions — 2026-04-06 Session

## Typography
- 12px floor everywhere. 38 documented exceptions for compact badges/headers.
- Type scale: 12 / 13 / 14 / 16 / 18 / 20 / 24 / 32 / 40px
- Opacity floor: --text-3 at 0.58, --text-4 at 0.42, --text-muted at 0.25

## Checkboxes
- Global premium checkbox style in App.css
- Gradient checked state (rose→indigo), CSS checkmark via border transform
- 16px size, 5px border-radius, focus-visible ring
- Dark + light theme support

## Orb Glows
- Removed `filter: blur()` from background orbs
- Orbs already use radial-gradient with transparent falloff
- The blur filter was causing gradient banding on non-retina displays
- Without the filter, glows render as clean HD gradients

## Content Widths
- Removed restrictive max-width (640-800px) from data-dense panels
- New limits: 900-1100px, appropriate for 24"+ monitors
- Forms and configs keep reasonable max-width for readability

## Hierarchy Pattern
- Health cards: issue count is the hero (24px 800-weight)
- Card labels: 13px 700-weight at 0.55 opacity
- Card descriptions: 12px at 0.38 opacity
- This matches CleanMyMac's pattern

## Banner Policy
- Max 1 info banner at a time (What's New > feedback nudge)
- What's New hidden for first-time users (no "old" to compare to)
- Version stamped on first launch for correct future detection
- All BetaNotes under 15 words

## Empty State Policy
- Health drilldowns: "Next: [category] →" button in repair order
- Stores: genre suggestion chips on empty search
- Practice: smart track suggestions on focus (compatible keys)
- Community: actionable guidance ("Publish one..." / "Create yours...")

## Sparse Panel Centering
- Set Builder and Practice vertically center content
- Prevents "unfinished void" when content doesn't fill viewport

## First-Launch Sequence
1. Splash (600ms min, premium animation)
2. Onboarding (library detection, preferences)
3. All Tracks (deck collapsed, clean)
4. Cmd+K toast at 3s
5. Health nudge at 6s
