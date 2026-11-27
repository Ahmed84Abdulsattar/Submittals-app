# Motion and visual polish (v2)

Motion conveys state. The only "delight" moments are the first-paint hero tiles and one light sweep. Everything is CSS (transitions, keyframes, clip-path) except the KPI count-up and the recharts entrance. No motion library. Source: `docs/design/v2-direction.md` section 6.

## Tokens (`packages/ui/src/tokens-motion.css`, mirrored in `tokens.ts` as `motion`)
| Token | Value | Use |
|---|---|---|
| `--motion-instant` | 100 ms | tooltip fade, chart hover dim |
| `--motion-fast` | 150 ms | colour, press, tile hover, card hover |
| `--motion-base` | 220 ms | rail clip-path, drawer, modal, toast in |
| `--motion-slow` | 400 ms | first-paint reveal, bar width morph |
| `--motion-entrance` | 600 ms | chart entrance (bars grow, donut sweeps, lines draw) |
| `--ease-out` (= `--ease-brand`, `ease-brand`) | `cubic-bezier(0.25, 1, 0.5, 1)` quart | default |
| `--ease-out-expo` | `cubic-bezier(0.16, 1, 0.3, 1)` | count-up, light sweep, bar wipe, donut ring |
| `--ease-in` | `cubic-bezier(0.5, 0, 0.75, 0)` | exits (about 75 % of the enter time) |

No bounce, no elastic, no `ease` / `linear` for UI (only the loading shimmer is linear). A test fails on a negative bezier control point.

## What moves
| Piece | Behaviour |
|---|---|
| Hero tiles, first paint | `Reveal index step={40}`: fade + rise 8 px, 40 ms stagger (six tiles land in 200 ms), 400 ms |
| `KpiTile` figure | counts from the **previous** value to the new one (from 0 only on first paint), 700 ms ease-out-expo, last frame is exactly the API value. Works for `countUp` and for `rate` |
| Hero light sweep | `PageHero`: one 30 degree band crosses the panel once per session (`sessionStorage` key `innovo.hero-sweep`), 1200 ms ease-out-expo, starts 700 ms after mount, never loops, unmounts itself. `sweep={false}` turns it off |
| Tile hover (clickable) | lift 2 px, top highlight brightens, aqua glare fades in (150 ms). The glare follows the pointer through `--mx` / `--my` written in `requestAnimationFrame` (no re-render), fine pointers only |
| Cards | static at rest; clickable cards opt in with `lift` (2 px + `shadow-raised`) |
| Charts, first paint | bars wipe in from the baseline (`.ui-wipe`, 20 ms stagger, capped at 200 ms), donut ring sweeps clockwise from 12 o'clock (`.ui-donut-sweep`), recharts bars and lines animate 600 ms |
| Charts, data change | marks morph (bar width 400 ms, recharts 600 ms from previous values); the entrance does not replay (elements persist) |
| Chart hover | other marks dim to 40 %, tooltip fades in 100 ms |
| Refetch | previous render stays at 60 % opacity, no skeleton flash (`refetching` prop) |
| Sidebar | rail background reveals with `clip-path` (220 ms out-quart); labels fade and slide 8 px (150 ms, 40 ms after the rail on expand, first on collapse); content column changes width once |
| `Drawer side="start"` | slides in from the inline start (220 ms), scrim fades |
| `Tabs`, `DataTable`, `Modal`, `Toast`, `Button` | unchanged from v1 (shorter base duration) |

## Reduced motion
`prefers-reduced-motion: reduce` is honoured everywhere: final values at once.
- No count-up (`canAnimate()` is false; also false without `matchMedia`, so jsdom tests see final values).
- No light sweep (not rendered), no glare layer (`display: none`), no lift translate (shadow change kept).
- Bars, donut, recharts series paint in their final state (`chartMotion()` and `.ui-wipe` / `.ui-donut-sweep` off).
- Rail background and labels change instantly; drawers and dialogs fade or appear (`.ui-motion` off).
- Colour and opacity changes of 150 ms or less stay.

## Rules
- Use the tokens; never hard-code durations or easings in features.
- Animate `transform`, `opacity`, `clip-path`, `box-shadow`, colour only. `will-change` only while animating. Bar width morph uses `flex-grow` on a few marks, never page layout.
- Glass (sheen, highlight, glare) is for the hero panel, its tiles and the login panel only. Never on chart plots, tables or text-heavy cards.
- One concentric-circle graphic per page: `PageHero` is it on the dashboard.
- Tests that read exact text should run with reduced motion (or without `matchMedia`), or wait 700 ms for the count-up.

## v4 (20 Nov 2026, `v2-direction.md` section 14.4; where it differs from the sections above, v4 wins)
Tokens in `packages/ui/src/tokens-motion-v4.css`, mirrored in `tokens.ts` as `motionV4`. The v2 names stay as aliases.

| Token | Value | Use |
|---|---|---|
| `--ease-out-quart` | `cubic-bezier(0.25, 1, 0.5, 1)` | enter, hover, state |
| `--ease-out-expo` | `cubic-bezier(0.16, 1, 0.3, 1)` | numbers, chart draw, seal, reveals |
| `--ease-move` | `cubic-bezier(0.65, 0, 0.35, 1)` | things already on screen moving: FLIP, morphs, shared elements |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | drawers, sheets, toasts |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | elements leaving the viewport only |
| `--spring-settle` | `linear(...)` at `--dur-settle` 500 ms | the one moving pill (nav, segmented, tabs, section index), magnet snap-back: damped spring, 0.4 % overshoot, never bounces |
| `--dur-press` / `--dur-release` | 90 / 160 ms | press scale 0.97 |
| `--dur-hover-in` / `--dur-hover-out` | 140 / 220 ms | tints, glare, chevron nudge (`interaction.css` uses them) |
| `--dur-state` | 200 ms | colour, opacity, icon swaps |
| `--dur-move` | 320 ms | FLIP, morphs, shared elements |
| `--dur-enter` | 420 ms | page blocks |
| `--dur-count` / `--dur-tween` | 800 / 500 ms | digit roll / number tween |
| `--dur-draw` / `--dur-draw-line` | 700 / 900 ms | first chart view / lines |
| `--dur-route-out` / `--dur-fast-path` | 120 / 160 ms | old page fade / back-nav fade |
Exits are 60-75 % of entrances; nothing UI-facing is longer than 900 ms (exceptions: seal ripple, login reveal).

### Primitives
| Piece | API | Behaviour |
|---|---|---|
| Page entrance | `PageEntrance routeKey mode?` (shell, once) + `entranceStep('title' \| 'toolbar' \| 'primary' \| 'surface' \| 'table-row', { index, row, col })` on blocks | title 0 ms (6 px, 280 ms quart, cells 30 ms apart) · toolbar 60 ms (opacity only) · primary 100 ms (10 px, 420 ms expo; its `Figure` rolls from 160 ms) · surfaces 160 + 40 ms x grid row (max 4 rows, end-side card +30 ms) · table rows 100 + 16 ms each (rows 9+ with the 8th). Back / forward or a return within 30 s: one 160 ms fade. Settles after 1 s: later content (data, filters, refetch) mounts without an entrance. CSS: `entrance.css` |
| Numbers | `Figure value format precision animate="roll \| tween \| none" unitClassName mutedZero`, `CountOf value base` | fixed `0.62em` digit slots. roll: 0-9 strips, 800 ms expo, 30 ms apart from the most significant digit, unchanged digits still, a new leading slot fades in 160 ms, first paint from 0. tween: rAF 500 ms expo in the same slots. Last frame is exactly the formatted value; the DOM text is always one copy of the final value (roll glyphs are CSS-generated; sr-only final while moving). Reduced motion or `data-perf=low`: none. Formats: `lib/format.ts` |
| Continuity | `useViewTransition()` / `runViewTransition(update, { from, to })` | `document.startViewTransition` when the API exists, no reduced motion and `data-perf` not low; else `update()` directly. Names (`ref`, `status`, `kpi-value`, `kpi-chip`, `file-name`, `file-status`, `project-code`, `project-name`, `review-count`, `file-card`) set on the source before, on the target after the update, removed at the end; max 4. CSS (`view-transitions.css`): root not captured (side panel and canvas stay live), `main.ui-vt-page` is `page`; old page fades 120 ms, new page has no VT animation (the entrance runs); shared groups 320 ms `--ease-move` |
| Rich-motion guard | `canAnimateRich()`, `isLowPerf()`, `hasFinePointer()` | magnet, VT shared elements, digit animation, chart stagger, scan line and toast stack scaling need `canAnimateRich()`; magnet, glare and lift also need a fine pointer |

### Reduced motion (amends the section above)
Nothing changes position or size. What remains: opacity cross-fades of at most 150 ms for appearing overlays, toasts and
route changes; colour and tint changes on hover and press; focus rings (instant); the status lens dimming. Numbers,
charts, seals, scans and tracks show their final state at once.

### Round 2 (D39): palette, menus, selection bar, target cut
| Element | In | Out | Notes |
|---|---|---|---|
| Command palette (`.ui-palette`) | scale 0.98 → 1 + fade, 160 ms quart | fade 120 ms `--ease-exit` | origin top centre; scrim as dialogs |
| Menu / popover (`.ui-menu`) | scale 0.96 + translateY 4 px from the anchor side, 180 ms quart | same, 120 ms `--ease-exit` | `data-up` flips origin and direction |
| Sliding highlight (`.ui-slide-hl`) | translateY + block-size 120 ms quart | — | no transition before the first placement |
| Selection bar (`.ui-selection-bar`) | translateY 12 px → 0 + fade, 260 ms `--ease-drawer` | translateY 8 px + fade, 160 ms `--ease-exit` | sticky at the surface bottom |
| BarChart target cut | the two parts grow with the bar's recharts entry (700 ms first view) | — | parts separated by the 2 px surface gap |
Reduced motion: palette, menu and selection bar fade in 150 ms (out 120 ms), the highlight jumps (opacity only).

### D43 project photo (23 Nov): banner, mosaic, thumbnails
Tokens in `packages/ui/src/project-photo.css` (`@theme static`); colours are Option A only (deep ocean `#0a3440`, dark
canvas `#061113`, ocean, aqua, white; `project-photo.contrast.test.ts` fails on any other hex and checks AA over a white photo).

| Element | Motion | Reduced motion |
|---|---|---|
| Photo (`ProjectHero`, tiles, `ProjectThumb`) | brand surface first; the photo fades in on load, `--dur-photo-in` 420 ms quart; no spinner | 150 ms fade |
| `ProjectHero` first view | Ken Burns settle 1.04 → 1, `--dur-kenburns` 1600 ms expo, once per session per project (`innovo.hero-photo.<code>`); previews (`kenBurns={false}`) do not use it up | none |
| `ProjectMosaic` | spotlight cross-fades between tiles every `--dur-mosaic-dwell` 6 s (dim layer, `--dur-mosaic-fade` 1200 ms `--ease-move`); the lit photo drifts to scale 1.06 over the dwell. Hover / focus lights the pointed tile and pauses; also paused while the tab is hidden and by the pause button (WCAG 2.2.2) | static: no cycle, no drift, no pause button; hover still changes the dim layer |
Ambient exceptions to the 900 ms rule: the Ken Burns settle and the mosaic fade / drift (decoration, never in the way of input).
