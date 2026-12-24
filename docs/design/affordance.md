# v2.2: delight and affordance (builder reference for section 10 of `v2-direction.md`)

> **Superseded in part (21 Dec 2026):** the current look is the quiet-gloss direction in `design-system.md`
> ("Current direction"). Where this file differs on radius, motion, glare, lift, canvas layers or type sizes, that section wins.

## Motion (tokens in `tokens-motion.css`, rules in `motion.md`)
| Piece | Behaviour |
|---|---|
| `Reveal index step` | rises 12 px + fades, 450 ms `--ease-spring`, 50 ms stagger, first 8 only (the rest land with the 8th). Waits for `IntersectionObserver` (threshold 0.2), runs once, never replays on scroll back, refetch or filter. Reduced motion or no IntersectionObserver: shown at once |
| Chart draw-in | `useChartMotion()` (recharts bars and lines): 600 ms on first view, then every data change morphs in 300 ms and never replays. `PercentBarChart` bars scale from the baseline (`.ui-wipe`, 20 ms stagger capped 200 ms), segment letters and donut letters fade in last (`.ui-letter-in`), donut sweeps from 12 o'clock (stroke-dashoffset mask) |
| Card glare | every `Card` (`.ui-glare`): pointer glare, 150 ms, fine pointers |
| Clickable card / tile | `Card interactive href|onClick`: arrow-up-right in the top-end corner at rest, lift 2 px, raised shadow on a `::before` layer cross-faded by opacity (`.ui-clickable`), press scale 0.98 in 100 ms |
| Sidebar active pill | ONE element (`ActivePill`) slides with `translateY` (320 ms spring) to the current item; item colours cross-fade; no animation on first placement |
| Skeleton | `Skeleton delay=200`: final-layout block, invisible until the load lasts 200 ms, then a soft `#FFFFFF66` band sweeps (transform, 1400 ms) |
| Aura drift | `.ui-aura::before/::after` drift at most 3 % of the viewport on transform, 48 s and 64 s alternate. The shell sets `data-aura-paused="true"` on the root while the tab is hidden or an overlay is open. First thing to drop if the 55 fps budget fails |
Reduced motion = none: no entrance, no draw-in, no glare, no lift, no drift, no shimmer band (static tint).

## Controls (all states, section 10.3)
Rest: visible container, edge, underline or chevron, `cursor: pointer`. Hover: fill +6 % (`bg-tint-hover`). Pressed: `scale(0.97)` 100 ms and fill +10 % (`bg-tint-press`). Focus-visible: 2 px ring, 2 px offset (`ui-focus`, aqua on slate). Selected: aqua 16 % pill. Disabled: 40 % opacity (`--opacity-disabled`), no edge or shadow, `cursor: not-allowed`.
- `Button variant`: `primary` slate pill; `secondary` field-filled pill with a 1 px edge; `tertiary` tinted pill with a 1 px tint edge (`border-edge-tint`), label 14 / 600, always with an icon or chevron (a chevron is added when you pass none; `trailingIcon` sets it); `ghost` = tinted pill without edge or automatic chevron; `danger` (rejected tint, no underline).
- `IconButton icon label pressed`: 36 px tinted circle, 44 px hit area, tooltip, aria-label = label.
- `linkClass` (D36): the **action link** is a button, never underlined text: tertiary pill, 36 px tall (`min-h-9`), tinted fill + 1 px tint edge, label 14 / 600, trailing chevron drawn by `.ui-action::before` (so `<Link className={linkClass}>` gets it with no feature edit). Use it for "Show all", "All files", "Details", "Review rows", "Change", "Open register", "Clear filters".
- `inlineLinkClass`: the only underlined style, for a link **inside running text** or a name that is itself the link (a file name in a sentence): slate, underlined at rest, hover 2 px with an aqua tint.
- `Disclosure title open defaultOpen onOpenChange`: tinted pill with a chevron that rotates 90 degrees (spring).
- `ShowAll` (inside charts): tertiary pill with chevron. `Pagination`: Previous / Next are secondary pills with chevrons; disabled = 40 %, no edge, not-allowed.
- `ChartContainer`: Chart | Table two-segment icon toggle (`role="group"`, two `aria-pressed` buttons, names "Show as chart" and "Show as table").
- `DataTable`: sort headers show both arrows always (muted), active direction full strength, hover pill, `aria-sort`; `onRowClick` adds a trailing chevron column (40 % at rest, 100 % on hover and focus; header text "Open" is visually hidden), hover tint, inset focus ring.
- `StatusKey`, `FilterToggle`, `FilterChips` "Clear all": tinted pills.

## Hover and press motion (D36, `interaction.css`)
One shared, unlayered class set; components never write their own hover transition or `active:scale`.

| Class | Used by | Hover | Press (`:active`) |
|---|---|---|---|
| `ui-press` | every control (base) | colour / fill / edge / shadow fade | `scale: 0.97`, 100 ms |
| `ui-raise` | `Button` (all variants), action link, `Disclosure`, `StatusKey`, `FilterToggle`, `ShowAll`, `Pagination` | lift 1 px + glow on a `::after` layer (opacity 0 to 1; ocean-blue soft shadow in light, aqua rim + glow in dark and on slate) | lift drops to 0, glow 60 % |
| `ui-pop` | `IconButton`, sidebar collapse, Chart / Table toggle, Modal / Drawer close, Toast dismiss, chip remove, field info, `StatusChip` tooltip | `scale: 1.06` | 0.97 |
| `ui-tint` | sidebar items, `DataTable` rows, checkbox rows, fields (`Input`, `Select`, `DatePicker`), inline links | fill and colour fade only; text fields (`input`, `textarea`, `select`) fade only their edge and ring, text and fill change at once (a field that turns on after loading never shows faint text) | component press tint (`active:bg-*`), no scale |
| `ui-nudge-end / -start / -down / -up` | chevrons in `Button` (automatic by icon name), row chevron, `Select` chevron, `FilterToggle` chevron, action-link chevron | moves 2 px towards where it points when its host (`ui-press` or `ui-nudge-host`) is hovered | - |
| `ui-lift`, `ui-clickable` | `Card interactive` | lift 2 px + raised shadow (cards are bigger, so 2 px) | 0.98 |

- Timing: `--motion-hover` 180 ms with `--ease-spring` (`cubic-bezier(0.32, 0.72, 0, 1)`, no overshoot); press `--motion-instant` 100 ms.
- Properties: `translate`, `scale` (individual transform properties, so a component's own `rotate` composes), `opacity`, colours, `box-shadow`. Never width, height, padding or filter.
- Nothing moves at rest (no lingering transform; text stays crisp). Lift, pop and nudge only under `@media (hover: hover) and (pointer: fine)` (no sticky lift after a tap); the press scale works for every pointer.
- Disabled (`:disabled`, `aria-disabled="true"`) never moves or glows; it keeps 40 % opacity and `cursor: not-allowed`. A `ui-nudge-host` whose direct child is disabled (a disabled `Select`) does not nudge.
- `prefers-reduced-motion: reduce`: colour, fill and glow still fade; every translate and scale is dropped (`translate: none; scale: none`).
- Cursor: the D28 base rule gives every interactive selector `cursor: pointer` (now also `label:has(> input:not(:disabled))` for wrapping checkbox labels).
- Feature code: for a menu item or a custom row use `ui-tint` + your own `hover:bg-*` / `active:bg-*`; for a custom pill use `ui-press ui-raise`; for an icon-only control `ui-press ui-pop`.

## Field geometry (section 10.2)
- `Field` (via `Input`, `Select`, `DatePicker`, `Textarea`): 20 px label line (13 px / 500) with an optional `info` icon button (16 px, tooltip on hover and focus, `aria-describedby`), 6 px gap, 44 px control.
- `layout="inline"` (the default inside `FilterBar`, through `FieldLayoutContext`): never a hint under the control (a `hint` becomes the info icon) and never a message; use `align-items: end` rows so control bottoms line up. A control without a label (Filters, Key, Search with icon) sits on the control line.
- `reserveMessage`: a reserved 20 px message slot under every field of a multi-column form row, so an error never shifts its neighbours. Single-column forms show messages inline (default `stacked`).
- `SegmentedControl showLabel info`: the same 20 px label line, so "Log" aligns with its neighbours.
- Placeholder only as a format example ("e.g. SC-05-MT-067"), never an instruction.
