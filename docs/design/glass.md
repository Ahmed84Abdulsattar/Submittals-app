# Glass (UX v2.1): how the ui package implements section 9 of `v2-direction.md`

Section 9 of `v2-direction.md` wins over sections 2, 4.5, 5 and 6 where they differ. This file is the builder's reference.

## Files (`packages/ui/src`)
| File | Holds |
|---|---|
| `glass.css` | `--glass-*` fills per theme, blur per material, aura tokens, `--grid-line`, `--line-row`, `--field-fill`, `--bg-tint`, the classes `.glass-chrome`, `.glass-chrome-fill` / `.glass-chrome-frame` (side panel), `.glass-hero`, `.glass-overlay`, `.glass-tooltip`, `.glass-sticky`, `.glass-card`, `.ui-aura` |
| `glass-fallback.css` | the opaque version of every material, in one place: no `backdrop-filter`, `prefers-reduced-transparency`, `forced-colors` (CanvasText borders), and the opt-in `.ui-no-glass` ancestor |
| `tokens.css` | new radii (`rounded-3xl` 28 hero, `rounded-card` 20, `rounded-tile` 18, `rounded-xl` 16 overlay, `rounded-control` 10), `text-title` 17, `text-kpi` 44, dark page `#0E1A1C`, scrim slate 32 % (no blur) |
| `tokens-motion.css` | `--ease-spring`, `--motion-panel` 280, `--motion-drawer` 320, `--motion-thumb` 260, `--motion-popover` 180, `--motion-dialog` 240, keyframes `ui-pop` (scale .96 to 1) and `ui-popover` |

## Three materials
| Material | Class | Used by | Real blur |
|---|---|---|---|
| Chrome (smoked slate) | `.glass-chrome`, `.glass-hero` | `Sidebar`, nav `Drawer`, `PageHero` (KPI hero) | yes (28 / 40 px) |
| Overlay (frosted) | `.glass-overlay`, `.glass-tooltip`, `.glass-sticky` | `Modal`, `Drawer`, `Tooltip`, chart tooltip, `StatusKey`, `Toast`, sticky `FilterBar` | yes (32 / 20 / 24 px) |
| Content (translucent paper) | `.glass-card` | `Card`, `ChartContainer`, `DataTable`, light `KpiTile`, filter panel | **no** |

Rules: blur only on fixed or overlay surfaces, never animated (a test fails on `transition ... backdrop-filter`), radius at most 40 px, at most 3 blurred layers on screen (panel, sticky bar, one overlay), never glass inside glass with its own blur (hero tiles are plain 7 % white plates), never on table rows, chart plots or marks. Status marks stay opaque.

## Minimum opacities (checked in `tokens.contrast.test.ts`)
Light / dark fills: chrome 80 %, hero 84 % (+ 7 % white plate), overlay 85 / 88 %, tooltip 92 / 94 %, sticky 88 %, card 72 %. Each is tested on its worst backdrop with the weakest text (slate 70 % on light glass, white 72 % on smoked glass) at 4.5:1; hero white text on the plate at 7:1. Raise a fill in `glass.css`, never lower it, and re-run the test. Re-run `validate_palette.js` with `--surface "#F5F8FA"` after palette changes.

## App shell contract (shell stream)
- Render `<Aura />` once at the root (fixed, `z-index: -1`, static; hides itself in the fallbacks).
- `Sidebar` is an inset floating panel: it brings its own 12 px margin on every side and is 248 / 72 px wide, so it occupies width + 24 px in the layout. Give it a full-height parent (e.g. sticky top-0 h-dvh) and size the sidebar grid column (or the content padding) to width + 24 px: 272 px expanded, 96 px collapsed.
- Phone top bar: use `className="glass-chrome sticky top-0 h-14"`.
- Page title: `text-3xl font-semibold tracking-[-0.02em]` (32 / 1.15).

## Components changed
`Card` (content glass, 20 px, 24 px padding, no extra border), `ChartContainer` (on Card, gridlines `--grid-line`, glass tooltip), `KpiTile` (hero plate 18 px, light variant = content glass, label two lines max in a fixed two-line slot, chips on the value row, figure 44 px, meter in a white 12 % track), `PageHero` (28 px glass tray, 10 px padding), `Sidebar` (inset panel, spring collapse, toggle in the header, collapsed rail keeps every icon visible, clickable, 44 px, `aria-label`, glass tooltip, active pill aqua 16 % + highlight), `Drawer` / `Modal` (overlay glass, drawers round the open edge, spring slide 320 ms, dialog scale .96 to 1 in 240 ms), `Tooltip`, `StatusKey` (popover from its anchor, 180 ms), `Toast`, `Button` (pills, tinted secondary, press scale 0.97 in 100 ms), `Tabs` (pill-segment track), `DataTable` (row dividers only, sticky header at 96 % card fill, no blur), `Input` / `Select` / `DatePicker` (radius 10, filled rest, 1 px boundary), `FilterBar` (sticky glass).
New: `SegmentedControl` (radio group, sliding thumb, 260 ms spring) and `Aura`.
Not glass: the native `<select>` option list is drawn by the browser and cannot be styled; the closed control follows the control look.

## Storybook
`Foundations/Glass (v2.1)` has `Materials` and `OpaqueFallback` (`.ui-no-glass`); use the Theme toolbar for dark. axe runs on all stories.
