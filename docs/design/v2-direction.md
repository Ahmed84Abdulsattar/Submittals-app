# UX v2: design direction

> **Superseded in part (21 Dec 2026):** the current look is the quiet-gloss direction in `design-system.md`
> ("Current direction"). Where this file differs on radius, motion, glare, lift, canvas layers or type sizes, that section wins.

Status: **proposal** (16 Nov 2026). Phase 1 output: research and decisions only, no code.
Owner: design. Source of truth for colours and type stays `docs/branding/brand-notes.md`; this file adds the
web-specific decisions for v2 and supersedes the matching parts of `docs/design/design-system.md`, `motion.md` and
`screens.md` once accepted.

References (tag after each decision):
**[imp]** product design principles (product register, shared design laws, critique, colour, motion) ·
**[viz]** data-visualisation guidelines (form, colour formula, validation, anti-patterns) ·
**[hev]** high-end visual design references (material, bezel, highlight, easing; applied selectively, see §2.4).
Product context was taken from `CONTRIBUTING.md`, `docs/05`, the brand notes and the product owner's requests. No live
browser run was possible (no builds in this phase), so the critique is from the F3 screenshots and the source.

---

## 0. Decisions at a glance
1. **Concept "Lightbox"**: the dashboard reads like a drawing office light table. One dark slate instrument panel (the
   hero) holds the KPIs as raised glass plates with a soft aqua glare; everything below is calm white paper with
   precise hairlines. Gloss lives in one place, data lives everywhere else. [imp][hev]
2. **New status palette**: 8 distinct colours, one per status letter, in KPI families (approved = greens, revise /
   rejected = reds, under review = deep ocean, information = violet, not submitted = sand gold, terminated = grey).
   The 7 chart statuses pass the colour-blind and normal-vision checks on **all pairs**, light and dark. [viz]
3. **Letters only** in legends, chart labels and tile chips; the description lives in the tooltip and accessible name.
4. **Side navigation**: 248 px expanded / 72 px rail, persisted; drawer on phones. Top tab bar removed.
5. **Bento grid**: 12 columns, symmetric rows; a chart spans wider only when its content needs it (§4).
6. **Motion**: 150 to 250 ms for state, one glare sweep and chart entrance on first paint, count-up between values;
   everything still under `prefers-reduced-motion`.
7. **Filters** collapse from a 9-field block to one row (project, log, "Filters (n)" disclosure, active chips). [viz]

---

## 1. Critique of the current UI (F3 screenshots)

Overall: tidy, on-brand and accessible, but it reads as a stock dashboard: identical white tiles with coloured side
stripes, every chart in the same white card, a filter form that dominates the page, and colours that do not carry
meaning consistently. Heuristic health (Nielsen, 0 to 4): visibility 3, real-world match 3, control 3, consistency **1**,
error prevention 3, recognition **2**, efficiency **2**, aesthetic **1**, recovery 3, help 2 → **23/40**. [imp]

| Screen | What fails | Why it matters | v2 fix |
|---|---|---|---|
| Portfolio dashboard (`dashboard-1440`) | **Donut is all sand.** Root cause: `donutSlices()` colours a slice by the project's status group; the portfolio has no project, so every slice falls back to `'sand'` (`apps/web/src/features/dashboard/chart-data.ts`). | The headline chart says nothing. | Colour by status letter, never by project (§3). |
| Both dashboards | **A and B share teal** in the donut, but in "Status by group" B is sky and E is cream; in "By discipline" the bars are buckets with a grey "Other". The same status has 2 to 3 colours across one page. | Readers relearn the key on every chart. | One status → one colour everywhere (§3.4). |
| Both dashboards | Legends spell "B · Approved as Noted 58", wrapping to 2 to 3 lines; y-axis labels like "0.01 Site Logistics & Temporary Works (3)" wrap into 3 lines and collide. | Noise, slow scanning. | Letter chips; label column rules (§3.5). |
| Both dashboards | "Shop drawings and material" bars stop at ~75 % because NS and Other are left out of the series. | Looks like a rendering bug. | Show every bucket so bars total 100 %. |
| Both dashboards | KPI tiles use a **coloured side stripe** (banned pattern) and white plates on slate (very high contrast blocks); "Revise and resubmit" wraps and pushes its number down, so numbers do not align. | Generic, uneven baseline. | Glass tiles on the panel, fixed label line, letter chips, meter (§2.3). |
| Both dashboards | The filter block (9 fields, 3 rows) sits between the KPIs and the charts. | Pushes the charts below the fold at 1440. | One-row filter bar (§4.4). |
| Both dashboards | Six identical cards with "Show as table" in the same spot; every chart same weight. | "Made by a template" look. | Bento rhythm, header toolbar per chart (§4). |
| Project dashboard | Rejection vs target comes after all three breakdowns, near the bottom; category chart is 25+ rows of full-width teal. | The one target the PM is measured on is buried. | Rejection moves to row 2; category shows top 12 with "Show all". |
| Progress (`progress-1440`) | Bars + cumulative line on **two y-axes** (counts left, % right). Slate "Submitted" bars beside teal "Approved" read as near-black vs green. | Dual axis invents correlation [viz]. | Two aligned panels sharing the month axis (§3.6). |
| Progress | The month list (13 rows of identical "Not closed" pills) takes a third of the width. | Low information density. | Month list becomes a compact selector (closed months show version), status shown once. |
| Register (`submittals-1440`) | 13 filters above the table; the table starts at y≈720. | The register is the work screen; it is hidden. | Same one-row filter bar + chips; table gets the space. |
| Subcontractors | Same filter wall; KPI strip duplicates the dashboard style with side stripes. | Same as above. | Shared filter bar; summary strip uses the new `KpiTile`. |
| Login | Correct but empty; no brand moment. | First impression. | Lightbox panel on the left (concentric circles, the page's one graphic), form on the right; stacked at 360. |
| 360 px (`dashboard-360`) | KPI numbers clipped ("56.3 %" cut); tab bar cut off at "Import"; projects table cut. | Fails the 360 rule in practice. | 2-column tiles with 28 px numbers; drawer nav; project rows stack (§4.3). |

What works and stays: brand palette and Poppins, AA contrast tests in `tokens.contrast.test.ts`, "Show as table"
fallback on every chart, icon + text on every status badge, reduced-motion handling, the one-graphic rule.

---

## 2. Visual direction

### 2.1 Scene and theme
"A document controller or Technical Manager at a site office or head office, on a 24 inch monitor under fluorescent
light in the working day, checking which submittals are stuck before the weekly consultant meeting; a PM checks the same
figures on a phone outside in daylight." → **light theme is the default**; dark stays available (toggle in the sidebar
footer) for evening use. The hero panel and the sidebar are slate in both themes. [imp]

Colour strategy: **Restrained** surfaces (slate, white, aqua dominate as the brand demands) with a **Full palette**
reserved for data (the status colours). Nothing decorative uses a status colour. [imp]

### 2.2 Surfaces and elevation
| Layer | Light | Dark | Treatment |
|---|---|---|---|
| Page | `#F4F6F6` | `#122023` | flat |
| Rail / sidebar | `#122023` | `#0E1A1C` | flat, 1px inner-end hairline `#FFFFFF14` |
| Hero panel | `#122023` | `#0E1A1C` + 1px `#9EF3EE29` border | radius 24, aqua glow (below) |
| Hero tile (glass plate) | `#1B2D31` | `#1B2D31` | radius 16, top highlight, sheen, hover glare |
| Card (charts, tables) | `#FFFFFF` | `#1B2D31` | radius 16, hairline `#1220231A` (dark `#FFFFFF14`), ambient shadow (light only) |
| Overlay (popover, drawer, tooltip) | `#FFFFFF` | `#22363B` | radius 12, `--shadow-overlay` |

Shadows (light only; dark uses lighter surfaces for depth [imp]):
- `--shadow-ambient: 0 1px 1px #1220230A, 0 8px 24px -12px #1220231F` (cards at rest)
- `--shadow-raised: 0 2px 4px #12202314, 0 16px 32px -16px #12202333` (card hover)
No harsh dark drop shadows. [hev]

### 2.3 Glare and sheen (readable)
Applied **only** to the hero panel and its tiles (and the login panel). Never on chart plot areas, tables or text-heavy
cards. [imp: purposeful, not default glass]
1. **Top highlight**: `box-shadow: inset 0 1px 0 #9EF3EE2E` on hero tiles (a machined edge catching light). [hev]
2. **Static sheen**: tile background `linear-gradient(180deg, #FFFFFF0F 0%, #FFFFFF00 45%)` over `#1B2D31`.
   Worst case under text is `#2A3B3F`; white text there is **11.2:1**, white 72 % stays above 6:1. Rule: a sheen may
   lift the background by at most +6 % white where text sits.
3. **Pointer glare** (hover, fine pointers only): a radial gradient at the pointer, `radial-gradient(240px circle at
   var(--mx) var(--my), #9EF3EE1F, transparent 60%)` on a `::after` layer, opacity 0 → 1 in 150 ms. Pointer position is
   written to CSS variables in `requestAnimationFrame`; no re-render.
4. **Panel glow**: a single soft aqua radial (`#9EF3EE14`, 480 px) behind the concentric circles at the hero's end
   side. It is the light source the tiles "reflect". Not a gradient mesh, not purple. [imp: category reflex check]
5. **Light sweep**: once per session on the dashboard, a 30° band of `#FFFFFF14` crosses the hero in 1200 ms after the
   tiles have landed (§6). Never loops.
Rejected: glassmorphism on cards, backdrop blur on scrolling content, gradient text, noise overlays. [imp][hev]
The sticky filter bar is the one place with a backdrop blur (sticky element, `#F4F6F6E6` + `blur(12px)`). [hev]

### 2.4 What was taken from the high-end visual design references and what was not
Taken: double-bezel feel for the hero (tiles as plates sitting in a slate tray: 8 px tray padding, concentric radii
24 / 16), inner top highlight, diffused shadows, custom exponential easing, transform/opacity-only motion, blur only on
sticky elements. Not taken (conflicts with brand or the product register): its font list (Poppins is fixed by the
brand), pill CTAs with nested icon circles everywhere, 96 px+ section padding (this is a dense work tool), scroll-reveal
on every element, edge-floating island nav. Where the two references disagreed, the product design principles won.

### 2.5 Radius and spacing
Radius: 4 (tags), 8 (controls, as today), 12 (overlays, chips container), **16 (cards, tiles; new `--radius-xl`)**,
**24 (hero tray; new `--radius-2xl`)**, full (letter chips, badges). Spacing rhythm varies on purpose [imp]: grid gap
20 (16 below 768), card padding 20 (16 at 360), card header to plot 12, hero tray padding 8 around tiles, page top 24.

### 2.6 Type scale (Poppins 300 to 600, self-hosted)
| Role | Size / line | Weight | Notes |
|---|---|---|---|
| Page title | 24 / 1.2 | 600 | one per page, in the page header |
| Card title | 16 / 1.3 | 600 | description below in 13 / 1.45, 400, `fg-muted` |
| KPI value | 40 / 1.0 (28 at < 400 px) | 600 | letter-spacing −0.02em, proportional figures; the `%` sign at 0.6em, 500, 72 % |
| KPI label | 14 / 1.3 | 500 | single line, truncates; full text in `title` |
| KPI secondary ("71 of 126") | 13 / 1.4 | 400 | `tabular-nums` |
| Body / table | 14 / 1.5 | 400 | tables `tabular-nums` |
| Axis ticks, chart labels | 12 / 1.3 | 400 (500 for letters) | `fg-muted` |
| Letter chip | 11 / 1 | 600 | letter-spacing 0.02em |
Product UI keeps a fixed rem scale, ~1.2 ratio. [imp]

---

## 3. Status palette and chart rules

### 3.1 The palette
Derived from the brand support hues (teal, coral, ocean, periwinkle, sand) and grey, stepped in OKLCH lightness so each
letter is distinct. B (mint, teal hue) and D (crimson, coral hue) are new steps of existing brand hues: a web-specific
derivation in the sense of `brand-notes.md`; **brand owner sign-off needed** (one line in brand-notes).

| Code | Meaning | Light mark | Light ink on mark | Light edge* | Dark mark | Dark ink on mark |
|---|---|---|---|---|---|---|
| A | Approved | `#2A9A82` (3.48:1 on white) | slate 4.81 | (mark) | `#3AA78E` (4.84 on card) | slate 5.65 |
| B | Approved as noted | `#85E9B6` (1.47) | slate 11.40 | `#17895B` 4.41 | `#93F7C3` (11.14) | slate 13.00 |
| C | Revise and resubmit | `#CB4644` (4.67) | white 4.67 | (mark) | `#E8605B` (4.27) | slate 4.98 |
| D | Rejected | `#8E0D39` (9.26) | white 9.26 | (mark) | `#AA2E4E` (2.19) | white 6.54 |
| E | For information / record | `#6E67BD` (4.84) | white 4.84 | (mark) | `#6E67BD` (2.96) | white 4.84 |
| UR | Under review | `#005381` (8.22) | white 8.22 | (mark) | `#6FC1F6` (7.25) | slate 8.46 |
| NS | Not submitted (planned) | `#C6A758` (2.32) | slate 7.22 | `#8A6E1F` 4.85 | `#D3B465` (7.15) | slate 8.34 |
| TR | Terminated | `#A2ACAB` (2.33, brand grey) | slate 7.18 | `#6F8695` 3.80 | `#6F8695` (3.76) | white 3.80 (use outline chip) |

\* **Edge** = border / ring colour for chips, badges and legend swatches whose fill is below 3:1 (WCAG 1.4.11). Light
surface measured on `#FFFFFF` (page `#F4F6F6` is ~0.3 lower); dark on card `#1B2D31`. "Ink" is the letter colour
inside a segment or chip and meets 4.5:1 (12 px semibold is not large text).

Bucket colours (charts the API returns per KPI bucket, labelled with letters): **A·B** = A, **C·D** = C, **UR** = UR,
**NS** = NS, **E·TR** = E. Same colour meaning as the letter charts, subset of the validated set.

Badges (Register, drawer, revision history): tint = mark colour at 16 % over the card (dark: 24 %), text `fg`, ring =
edge colour, icon per tone as today. Add every fg-on-tint pair to `tokens.contrast.test.ts`.

### 3.2 Colour-blind and contrast check (computed, not eyeballed) [viz]
Validator: `dataviz/scripts/validate_palette.js`, Machado 2009 at severity 1.0, OKLab ΔE ×100, chart order
A B C D E UR NS (TR never appears in KPI charts: terminated rows are excluded by the KPI rules).

| Check | Light (on `#FFFFFF`) | Dark (on `#1B2D31`) |
|---|---|---|
| CVD separation, **all pairs** (target ≥ 8) | **PASS**, worst C↔A 8.6 (deutan), tritan 10.6 | **PASS**, worst C↔A 8.4 (deutan), tritan 11.5 |
| Normal-vision floor, all pairs (≥ 15) | **PASS**, worst UR↔E 16.2 | **PASS**, worst UR↔A 16.6 |
| Contrast vs surface (≥ 3) | relief needed: B 1.47, NS 2.32 | relief needed: D 2.19, E 2.96 |
| Lightness band / chroma floor | outside the categorical band on purpose | same |

All-pairs matters because stacked segments become neighbours when a status in between is zero, so the adjacent-only test
would hide collapses. The band "fail" is intentional: a wide lightness spread (strong A vs light B, light C vs dark D) is
what makes 7 colours separable; the validator's band applies to nominal categorical series, not to this status scale
[viz: scope note]. The contrast relief is mandatory and is provided by: 2 px surface gaps between segments, letter labels
on segments that fit, letter chips with an edge ring in legends, the tooltip and the "Show as table" view.
Re-run after any token change:
`node validate_palette.js "#2A9A82,#85E9B6,#CB4644,#8E0D39,#6E67BD,#005381,#C6A758" --mode light --surface "#FFFFFF" --pairs all`
`node validate_palette.js "#3AA78E,#93F7C3,#E8605B,#AA2E4E,#6E67BD,#6FC1F6,#D3B465" --mode dark --surface "#1B2D31" --pairs all`

Non-status series: Shop Drawings = slate (dark: white), Material = sky `#8BA8C8`; non-status rates (Overdue, Late vs
plan) use the aqua meter on the hero. Status colours are never reused for "series 4". [viz]

### 3.3 Letters-only rule
- Legends, segment labels, donut labels and KPI chips show the **code only** (A, B, C, D, E, UR, NS, TR).
- Every letter chip has `aria-label` / visually hidden text "B, Approved as noted" and a tooltip on hover **and focus**
  with the description from the API (the status list is project data; the chip never hard-codes meaning).
- Each chart's "Show as table" view lists code **and** description (the WCAG-clean twin).
- A small "Key" link in the dashboard header opens a popover listing all codes with descriptions (for new users).

### 3.4 Consistent colour meaning
One map `Status → colour key` (and `Bucket → colour key`) in one place, used by every chart, chip and badge. Survivors
keep their colour when a filter removes a status [viz: colour follows the entity]. No chart may pick a fallback colour;
an unknown status renders grey with a "?" chip and logs a dev warning.

### 3.5 Chart anatomy rules [viz]
- **Marks**: bars 20 px thick (16 at 360), 2 px surface gap between stacked segments and between bars, 4 px radius on the
  data end only (anchored to the baseline). Lines 2 px, markers 8 px with a 2 px surface ring.
- **Segment labels**: the letter inside a segment only when the segment is ≥ 28 px wide; otherwise nothing (tooltip and
  table carry it). Never a number on every segment.
- **Category labels**: fixed label column (176 px desktop, 120 px tablet); one line, truncate with ellipsis, full label
  in the tooltip and table. Category codes lead ("1.04 Concrete works"). At < 640 px the label sits **above** its bar
  and the bar takes the full width. The bar count goes to the end of the bar as muted "12" in `tabular-nums`, not
  inside the label.
- **Axes and grid**: solid hairline gridlines `--line`, only at 0 / 25 / 50 / 75 / 100 % for percent bars (4 to 5 ticks
  for counts); no axis line except the baseline; ticks 12 px `fg-muted`. Never dashed gridlines. Target lines are the
  only dashed line: 1.5 px `fg`, label "Target 10%" at the line end.
- **Sorting**: ordinal categories keep the template's code order (groups 0 to 5, categories 0.01 …, months); nominal
  ones sort by total descending (disciplines, Location 2, subcontractors, projects); the rejection chart sorts by rate
  descending. "Unassigned" (`?`) is always last.
- **Long lists**: top 12 rows, then "Show all (n)" expands in place (no modal). [imp]
- **Hover layer**: per-segment tooltip (letter chip, description, count, % of the bar); other segments dim to 40 %;
  keyboard focus on a bar shows the same tooltip. Hit area at least 24 px.
- **Refetch**: keep the previous render at 60 % opacity, no skeleton flash. [viz]
- **Legend**: always present for ≥ 2 series, one row of letter chips under the title (not at the bottom), wraps to a
  second row only at 360.

### 3.6 Which chart for which figure [viz: form first]
| Figure | Form | Notes |
|---|---|---|
| KPI tiles | stat tile + thin meter | no chart; meter = the rate, in the status colour |
| Status split | donut, ≤ 7 segments, letter labels outside arcs ≥ 18°, centre = Total | beside it (≥ 1024) a letter list: chip, % first, count secondary |
| Shop drawings vs Material | two 100 % stacked bars, all buckets (A·B C·D UR NS E·TR) | bars sum to 100 % |
| Rejection vs target | horizontal bars, sorted desc; bars above target in C, below in steel `#6F8695`; dashed target | emphasis form: highlight what breaks the target |
| Status by group / discipline / category / Location 2 | 100 % stacked horizontal bars | letters where the API gives letters, buckets otherwise |
| Projects (portfolio) | table with inline meters (approval %, overdue %) | not a chart; % first, count secondary (summary rule) |
| Monthly progress | **two panels sharing the month axis**: top grouped bars Submitted (slate) / Approved (A), bottom line cumulative approval % (0 to 100 %, `fg` 2 px, end label) | replaces the dual-axis `ProgressChart` |
| Subcontractors | table, counts as in Excel, approval rate with an inline meter | detailed tab: counts first |

Percent display stays as `docs/05` §10.9: summaries % first with the count as secondary text, Total a number; detailed
tabs show counts and raw values. Every figure comes from the API (`packages/domain`); charts only format.

---

## 4. Dashboard grid

### 4.1 Desktop ≥ 1280 (12 columns, gap 20, content max 1440 minus the sidebar)
Rows are symmetric; every card in a row has the same height (`align-items: stretch`). A card spans more only when its
content needs it. [hev: bento] [imp: predictable grid]

**Project dashboard**
| Row | Tiles (span) | Why |
|---|---|---|
| Header | title, project switcher, log segmented control (SD / MS / Both), Filters (n), "Excel saved …" | one row; sticky filter bar |
| R1 hero | Total · Approved · Under review · Revise / rejected · Overdue · Late vs plan (2 each) | six equal plates, symmetric |
| R2 | Status split (4) · Rejection vs target (4) · Shop drawings vs Material (4) | three compact, square-ish charts; the measured target is now above the fold |
| R3 | Status by group (12) | 6 to 7 groups × up to 7 letter segments need width for in-segment letters |
| R4 | By discipline (6) · By Location 2 (6) | similar row counts, pair well; if Location 2 is absent (MS only) discipline spans 12 with a 960 px max plot width |
| R5 | By category (12) | 20+ long labels; top 12 + "Show all" |
| R6 | Monthly progress (12) | 12 months on a shared axis need the full width (two panels, §3.6) |

**Portfolio dashboard**
| Row | Tiles (span) | Why |
|---|---|---|
| R1 hero | same six plates | |
| R2 | Projects table (8) · Status split (4) | the comparison is the portfolio's main question; the table needs width for 6 columns |
| R3 | Rejection by project vs target (6) · Shop drawings vs Material (6) | |
| R4 | Status by group (12) | |
| R5 | By discipline (6) · By category top 12 (6) | |
| R6 | Monthly progress (12) | as on the project dashboard |

Row heights: R2 360 px, others grow with content (no nested scrollbars [viz]).

### 4.2 Tablet 768 to 1279 (6 columns, rail collapsed)
Hero 3 × 2 plates (span 2). R2: Status split (3) · Shop drawings vs Material (3); Rejection (6); Projects (6); all
breakdowns span 6.

### 4.3 Phone < 768 (1 column, 16 px gutters, 360 must work)
Hero: 2-column plates (Total spans 2 with the SD / MS split bar), KPI value 28 px, label one line. Order: hero, status
split (donut 200 px, letter list below), rejection, shop drawings vs material, projects as stacked rows (name, approval %
meter, total), group, discipline, Location 2, category. Bars put labels above themselves. No horizontal page scroll.

### 4.4 Filter bar (dashboard, register, subcontractors)
One row: Project select, log segmented control, date range, **"Filters (n)"** button that opens an inline disclosure
panel below the bar (discipline, group, category, subcontractor, locations, status, revisions, toggles); active filters
show as removable chips with "Clear all". Sticky under the page header. At 360: project select full width, then
"Filters (n)". [viz: one filter row above everything it scopes] [imp: no modal first]

### 4.5 KPI tile (on the hero)
Label (one line) with the letter chips it counts (Approved: `A` `B`; Revise / rejected: `C` `D`; Under review: `UR`),
value (% first), "71 of 126" secondary, context line ("Excel saved 19 Oct 2026, 09:00" with a clock icon on Overdue),
and a 4 px meter at the bottom edge in the status colour (aqua for Overdue and Late vs plan). Total shows the number and a
two-part SD / MS bar. No side stripes. Tiles differ by content, not by decoration. Click goes to the register filtered.

---

## 5. Side panel (navigation)

| Property | Spec |
|---|---|
| Widths | expanded **248 px**; collapsed rail **72 px** (icons 20 px in 44 × 44 targets) |
| Breakpoints | ≥ 1280: user preference, default expanded, pushes content. 768 to 1279: rail by default; expanding overlays the content (shadow, no scrim), closes on navigation or Esc. < 768: hidden; a 56 px slate top bar holds the menu button, logo and user avatar; the menu opens a **drawer** |
| Content | header: white logo (expanded only; the logo's 80 px minimum does not fit the rail, so the rail shows no logo); sections: **Overview** (Dashboard, Progress), **Logs** (Register, Subcontractors, Issues), **Data** (Import), **Admin** (Users, only with the permission); footer: theme toggle, user menu (initials, name, role), collapse toggle |
| Item states | rest: white 72 % icon + label; hover: `#FFFFFF0F` fill; active: aqua 14 % pill fill, aqua icon, white label 600 (no side stripe [imp ban]); focus: 2 px aqua ring, 2 px offset; disabled: not shown |
| Collapsed | labels visually hidden but in the accessible name; tooltip to the inline end on hover and focus (150 ms delay, `role="tooltip"`); section labels become 1 px dividers |
| Persistence | cookie `innovo.nav=expanded|collapsed` (cookie, not localStorage, so the server renders the right width and nothing jumps); mobile drawer state never persisted |
| ARIA / keys | `<nav aria-label="Main">` with a list of links, `aria-current="page"`; toggle is a `<button aria-expanded aria-controls>` named "Collapse navigation" / "Expand navigation"; shortcut `[` toggles when focus is not in a field; Tab order: skip link, nav, main |
| Drawer (< 768) | from inline start, 300 px (max 85 vw), slate, full labels; focus trap, Esc, scrim click, scroll lock, focus returns to the menu button (the existing `Drawer` gains `side="start"`); closes on navigation |
| Motion | the rail's slate background animates with `clip-path` (220 ms out-quart); labels fade and slide 8 px (150 ms, 40 ms after the rail on expand, first on collapse); the content column changes width once and charts get one debounced (100 ms) resize, never per frame |

---

## 6. Motion spec

Tokens (replace the three in `motion.md`):
`--motion-instant 100ms` · `--motion-fast 150ms` · `--motion-base 220ms` · `--motion-slow 400ms` ·
`--motion-entrance 600ms` · `--ease-out` `cubic-bezier(0.25, 1, 0.5, 1)` (quart, default; `--ease-brand` becomes an
alias) · `--ease-out-expo` `cubic-bezier(0.16, 1, 0.3, 1)` (count-up, sweep) · `--ease-in` `cubic-bezier(0.5, 0, 0.75, 0)`
(exits, ~75 % of the enter time). No bounce, no elastic, no `ease` / `linear` for UI. [imp][hev]

| What | Behaviour | Duration |
|---|---|---|
| Hero tiles, first paint | fade + rise 8 px, stagger 40 ms (6 tiles = 200 ms) | 400 |
| KPI count-up | from the **previous** value to the new one (from 0 only on first paint); last frame is exactly the API value | 700, expo |
| Light sweep | once per session on the dashboard, after the tiles | 1200, expo |
| Charts, first paint | bars grow from the baseline (stagger 20 ms, capped 200 ms), donut sweeps, lines draw | 600 |
| Charts, filter change | marks morph to new values; no replay of the entrance | 300 |
| Tile hover | lift 2 px, highlight brightens, pointer glare fades in | 150 |
| Card hover (clickable cards only) | `--shadow-raised` | 150 |
| Chart hover | other marks dim to 40 %, tooltip fades in | 120 |
| Nav | see §5 | 150 to 220 |
| Drawer / popover / toast | slide or fade in, exit faster | 220 in / 160 out |
| Page change | content fade only, no stagger | 200 |

Reduced motion: final values at once (no count-up), no sweep, no glare, no lift translate (shadow change kept), charts
paint in their final state, drawers fade instead of sliding, colour and opacity changes ≤ 150 ms stay. Product rule:
motion conveys state, the only "delight" moments are the first-paint tiles and the one sweep. [imp]
Performance: animate `transform`, `opacity`, `clip-path`, `box-shadow` only; glare via CSS variables; `will-change`
only while animating.

---

## 7. Build split (component change list)

### packages/ui (designer)
- **tokens.css / tokens.ts**: status primitives `--status-{a,b,c,d,e,tr,ur,ns}` with `-ink`, `-edge`, `-tint` per theme
  (§3.1); bucket aliases; `--radius-xl` 16, `--radius-2xl` 24; `--shadow-ambient`, `--shadow-raised`; surfaces
  `--bg-rail`, `--bg-hero`, `--bg-hero-tile`, `--highlight-top`; motion tokens (§6); `--nav-w-expanded` 248,
  `--nav-w-collapsed` 72. Update `tokens.contrast.test.ts` (ink on mark, fg on tint, edge on card, both themes).
- **chart-theme.ts**: colour keys by status code and bucket; remove the `sand` fallback path; hairline grid; new
  tooltip style; `chartMotion()` 600 ms + update morph.
- **New `StatusChip`** (letter, tooltip, accessible name, edge ring for light fills); used by legends, KPI tiles, Badge
  `display="code"`.
- **New `Tooltip`** primitive (hover + focus, Esc closes) for chips and the rail.
- **ChartLegend**: letter chips in one row under the title.
- **DonutChart**: letters outside arcs, 2 px gaps, hover dim, optional side letter list.
- **PercentBarChart / BarChart**: label column and truncation rules, count at bar end, in-segment letters when they fit,
  `emphasis` (above / below target) for the rejection chart, "Show all (n)".
- **ProgressChart**: split into two aligned panels (no dual axis).
- **ChartContainer**: header toolbar (title, description, table toggle as an icon button), debounced resize, hold
  previous render on refetch.
- **KpiTile**: remove side stripe; `codes`, `meter`, `variant="hero"` (glass, sheen, glare); count-up from previous.
- **Card**: radius 16, ambient shadow, hairline; no sheen.
- **PageHero**: tray styling, aqua glow, one-time sweep.
- **New `Sidebar`** (`SidebarSection`, `SidebarItem`, `SidebarToggle`); **Drawer** gains `side="start"`.
- **Icons**: add 20 px nav icons (dashboard, progress, register, import, issues, subcontractors, users, theme, collapse),
  1.5 px stroke.
- Storybook: new stories in light and dark; axe on all.

### apps/web
- **shared/layout** (admin stream): `AppShell` becomes a grid with `Sidebar`; `TopBar` becomes the phone-only bar;
  `nav-items.ts` gains `icon` and `section`; nav state hook with the cookie; `main-nav` retired; skip link kept.
- **shared filter bar** (register stream, used by dashboard, register, subcontractors): one row + disclosure + chips.
- **features/dashboard** (dashboard stream): bento grid per §4; `chart-data.ts` colours by status letter (fixes the brown
  portfolio donut), bucket labels A·B / C·D / UR / NS / E·TR, all buckets in Shop drawings vs Material, sorting rules;
  rejection chart moved to R2; projects table with meters.
- **shared/kpi** (dashboard stream): `SummaryTiles` with codes and meters; Subcontractors summary uses it.
- **features/progress** (dashboard stream): two-panel monthly progress; compact month selector.
- **qa**: update `e2e/screenshots.spec.ts` captures (1440, 768, 360, light and dark); add e2e for nav collapse
  persistence and drawer keyboard flow.

Open points: (1) brand owner sign-off for the two derived steps (B mint, D crimson); (2) the monthly
progress split changes the look of the template's own chart: confirm with the product owner; (3) per-letter breakdowns
for discipline / category / location would need a contracts change; v2 works without it using buckets.

## 8. Product-owner decisions (16 Nov 2026)
1. The two new shades are approved: B = mint `#85E9B6`, D = crimson `#8E0D39` (the brand owner may still fine-tune the hex).
2. Monthly progress is split into two stacked panels sharing the month axis (counts on top, cumulative approval % below).
3. Compact filters approved: Project, Log and Date stay visible; the rest go behind "Filters (n)" with removable chips.

---

## 9. v2.1: Apple-style glass (amends §2, §4.5, §5 and §6)

Status: **direction for the build** (17 Nov 2026), from the product owner's request "make the style glassy and like the
Apple website and apps design". Everything in §3 (status palette by letter, letters-only charts, chart rules), §4.4
(compact filters), §3.6 (split progress) and the side panel widths 248 / 72 stays. Where §9 and §2 / §4.5 / §5 / §6
disagree, **§9 wins**. References: [imp] product register and the glass ban ("rare and purposeful"), [hev] material, bezel,
blur-only-on-fixed, easing; [viz] marks stay opaque.

### 9.1 Principle: glass is a layer, not a decoration
Apple's own rule, and ours: **controls and navigation float in glass above the content; the content itself is calm and
legible.** So there are exactly three materials, and real blur is used only where something can move underneath:
| Material | Where | Real `backdrop-filter`? |
|---|---|---|
| **Chrome glass** (smoked slate) | side panel, phone top bar, KPI hero | yes (fixed or single) |
| **Overlay glass** (frosted light; dark in dark mode) | popovers, menus, select lists, tooltips, Status key, drawers, dialogs, toasts, sticky filter bar | yes |
| **Content glass** (translucent paper) | cards (charts, tables), light KPI tiles (Progress, Subcontractors), login card | **no**: a translucent fill over the soft canvas reads as frosted at zero GPU cost |
Never: glass inside glass with its own blur, glass on table rows, chart plot areas or chart marks, blur radius animated.

### 9.2 Canvas (the depth backdrop that makes glass read as glass)
- Light: page `#F4F6F6` plus a **fixed "aura" layer** (`body::before`, `position: fixed; inset: 0; pointer-events: none;
  z-index: -1`): two very soft radial fields, aqua `#9EF3EE` at 28 % (top end, 900 px) and sky `#8BA8C8` at 22 % (bottom
  start, 1100 px), on a white-to-`#F4F6F6` vertical wash. Static: never animated, never moves on scroll.
- Dark: `#0E1A1C` with aqua at 10 % and sky at 8 %.
- Brand check: only slate, aqua, white and sky (secondary, small quantity) are used; support colours never touch
  backgrounds; the concentric circles stay the one graphic (hero or login), never in the aura.

### 9.3 Material tokens (light / dark) and the AA minimum opacity
Fills below are the **minimum** opacity; contrast computed on the worst backdrop each surface can sit on (white text at
72 % and slate text at 70 % are the weakest text styles on each surface). Blur and saturation: `blur(Npx) saturate(180%)`.
| Token | Light | Dark | Blur | Worst backdrop → weakest text |
|---|---|---|---|---|
| `--glass-chrome` | slate `#122023` **≥ 90 %** | `#0E1A1C` ≥ 90 % | 28 px | white page → white 72 %: **7.3:1** |
| `--glass-hero` | slate **≥ 90 %** + aqua hairline | `#0E1A1C` ≥ 90 % | 40 px | aura peak → white 72 % on tile: **6.3:1** |
| `--glass-hero-tile` | white 7 % plate, no blur | same | none | white 100 % **10.4:1** |
| `--glass-overlay` | white **≥ 85 %** | `#22363B` **≥ 88 %** | 32 px | slate or crimson content → slate 70 %: **5.3:1**; dark over mint → white 72 %: **5.7:1** |
| `--glass-tooltip` | white ≥ 92 % | `#22363B` ≥ 94 % | 20 px | small text, so higher floor |
| `--glass-sticky` (filter bar) | `#F4F6F6` **≥ 88 %** | `#0E1A1C` ≥ 88 % | 24 px | slate hero scrolling under → slate 70 %: **≥ 5:1** |
| `--glass-card` | white **≥ 72 %** | `#1B2D31` ≥ 72 % | none | aura peak `#DDE5EC` → surface `#F5F8FA`, slate 70 %: **6.0:1** |
Amended 18 Nov 2026: chrome and hero raised from 80 / 84 % to 90 % because the v2.1 build read mid-grey
(`#404C4E`), not slate.
Shared: `--glass-edge` 1 px `#FFFFFF8C` (dark `#FFFFFF14`) as the only border; `--glass-highlight` `inset 0 1px 0
#FFFFFFB3` (dark `#FFFFFF1F`, hero `#9EF3EE2E`); `--glass-shadow` `0 1px 2px #1220230A, 0 12px 32px -12px #1220231F`
(light only; dark uses lighter fills for depth). Status marks stay **opaque**: on the card composite `#F5F8FA` the only
change is A at 3.25:1 (still ≥ 3); B and NS keep their edge rings (§3.1). Re-run `validate_palette.js` with
`--surface "#F5F8FA"` after any token change and add every pair above to `tokens.contrast.test.ts`.
**Hero rule:** the hero is dark in both themes, so every chip, meter and label on it uses the **dark** status tokens (UR
`#6FC1F6`, C `#E8605B`, D chip outlined). Meters there are redundant with the printed value.

### 9.4 Fallbacks
- `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` and
  `@media (prefers-reduced-transparency: reduce)`: every glass token becomes its opaque §2.2 value (chrome `#122023`,
  overlay `#FFFFFF` / `#22363B`, card `#FFFFFF` / `#1B2D31`), aura hidden. Same in `forced-colors: active`, plus
  `CanvasText` borders. One mixin per material so the fallback is in one place.
- The UI must read correctly with the fallback; glass is enhancement, never information.

### 9.5 Performance limits
- Blur only on: side panel, phone top bar, hero (one element), sticky filter bar, open overlays. **At most 3 blurred
  layers on screen at once** (panel + filter bar + one overlay); radius ≤ 40 px; no blur on anything inside a scroller.
- Never animate `backdrop-filter` or blur radius; overlays animate `opacity` and `transform` only.
- Budget: dashboard scroll ≥ 55 fps at 1440 on a mid-range laptop with integrated GPU (Chrome performance panel, 4×
  CPU throttle as smoke test). If it fails, drop in this order: sticky bar blur → hero blur → panel blur (fills stay).

### 9.6 Shape, spacing and type (Apple rhythm, Innovo type)
- **Radius** (concentric): hero 28, cards 20, hero tiles 18 (hero padding 10), overlays and drawers 16 (drawers round the
  open edge only), controls 10, buttons and segmented controls full pill, chips full. Replaces §2.5 16 / 24.
- **Fewer lines:** cards lose their outer hairline (edge + highlight + shadow do the work); tables keep only row dividers
  `#1220230F`, no header fill, no vertical rules; section dividers removed where whitespace separates. Form fields keep a
  1 px boundary (WCAG 1.4.11) at radius 10 with a filled `#12202308` rest state.
- **Whitespace:** page padding 32 (24 < 1280, 16 < 768); grid gap 24 (16 < 768); card padding 24 (16 at 360); 40 px
  between dashboard bands (hero → filters → charts).
- **Type** (Poppins 300 to 600, unchanged family): page title **32 / 1.15, 600, −0.02em** ("large title" in the page
  header); card title 17 / 1.3, 600, −0.01em; KPI value 44 / 1.0 hero (28 < 400 px); body 14 / 1.5; secondary 13 / 1.45
  slate 70 %; captions 12. Section eyebrows (sidebar group labels) 11 / 600 / +0.06em, 56 % white.
- **Buttons:** primary = slate pill (aqua pill on dark surfaces), secondary = tinted pill `#1220230F` no border, tertiary =
  text. Press state `scale(0.97)` for 100 ms. Log choice becomes a **SegmentedControl** (SD / MS / Both) with a sliding
  white thumb.

### 9.7 Motion (spring-like, short)
- `--ease-spring: cubic-bezier(0.32, 0.72, 0, 1)` (critically damped feel, no overshoot: [imp] bans bounce) for
  drawers, sheets, segmented thumb, panel collapse; `--ease-out` (quart) stays for small state changes.
- Popover / menu / Status key: fade + `scale(0.96 → 1)` from the anchor, 180 ms; exit 120 ms.
- Dialog: fade + `scale(0.96 → 1)` 240 ms, scrim slate 32 % fade (no blur on the scrim).
- Drawer: slide 320 ms spring, exit 220 ms ease-in. Segmented thumb 260 ms spring. Panel collapse 280 ms spring
  (`clip-path`, §5 mechanics unchanged).
- Hero: tiles rise 8 px with 40 ms stagger, count-up, and the one-time light sweep (now a specular band on the glass)
  stay as §6. Cards do not lift on hover; only clickable tiles lift 2 px. Reduced motion rules of §6 unchanged.

### 9.8 Decision on the KPI hero: **stays dark, as smoked glass**
Reasons: slate is the brand's primary colour and must dominate (brand-notes); a dark stage holding the key figures is
Apple's own product-page pattern; white figures on smoked slate are the highest-contrast, most readable surface we have;
and the aura behind it gives the glass a visible tint shift. Tiles become **plates without their own blur** (no nested
glass). Light KPI tiles elsewhere (Progress, Subcontractors) use content glass.

### 9.9 Amendments to §4.5 (KPI tile) and §5 (side panel)
- **§4.5:** label on its own full-width line, never truncated at ≥ 360 (wraps to 2 lines max, fixed 2-line slot so values
  align); **letter chips move to the value row**, end-aligned on the value baseline; meter 4 px in a white 12 % track.
- **§5:** the panel becomes an **inset floating glass panel**: 12 px from the viewport edges, full height minus 24, radius
  24, `--glass-chrome`; widths 248 / 72 unchanged (content offset = width + 24). **Collapsed rail: every icon stays
  visible and clickable** (20 px icon in a 44 × 44 target), name in a glass tooltip on hover and focus, `aria-label` on
  the link; active item = aqua 16 % pill + `--glass-highlight`, aqua icon. Logo: white wordmark expanded; collapsed shows
  no logo (80 px minimum) but keeps the toggle at the top. Tablet overlay and phone drawer use the same material with the
  spring timings above. Phone top bar: 56 px `--glass-chrome`, sticky, blur.

### 9.10 Change list per owner
**designer (packages/ui)**
- `tokens.css` / `tokens.ts`: glass tokens of §9.3 per theme, aura, radii, spacing, type, `--ease-spring`, fallbacks of
  §9.4 in one `glass.css` (`.glass-chrome`, `.glass-hero`, `.glass-overlay`, `.glass-tooltip`, `.glass-sticky`,
  `.glass-card`); contrast tests for every row of §9.3 on its worst backdrop.
- `Card`: content glass, radius 20, padding 24, no outer hairline. `ChartContainer`: on Card; plot area transparent,
  gridlines `#12202314`; chart tooltip uses `.glass-tooltip`.
- `KpiTile`: hero plate and light variant; chips to the value row (§9.9); dark status tokens on the hero.
- `PageHero`: `.glass-hero`, radius 28, tray 10, sweep as specular band.
- `Sidebar`: inset floating panel, rail icons clickable with tooltips, active pill, spring collapse.
- `Drawer`, `Modal`, `Tooltip`, `StatusKey`, `Select` list, `Toast`, Filters popover: overlay glass + §9.7 motion.
- `Button` (pills, tinted secondary, press scale), new `SegmentedControl`, `Tabs` (pill-segment style), `DataTable`
  (dividers only, sticky header with 96 % card fill, no blur), `Input` / `Select` / `DatePicker` (radius 10, filled rest,
  native date indicator hidden). Storybook: light, dark and fallback (reduced transparency) stories; axe on all.
**shell stream (shared/layout, login)**: `AppShell` renders the aura and offsets content for the inset panel; phone
`TopBar` in chrome glass; page header with the 32 px large title; **login**: aura canvas with the concentric circles at
large scale behind, centred content-glass card (radius 20, 400 px, slate logo 120 px above the form), full width minus 32
at 360.
**dashboard stream**: hero with dark-token chips and meters; grid gaps and band spacing of §9.6; light tiles on Progress and
Subcontractors via `SummaryTiles`; Status key button in the dashboard header; Progress month selector as a glass
popover menu.
**register stream**: filter bar as `.glass-sticky` (one row, §4.4) with the Log `SegmentedControl`; Filters disclosure keeps
the inline panel inside the sticky bar; Register table on a content-glass card with page-level scroll; detail drawer uses
the new Drawer.

---

## 10. v2.2: delight and affordance (amends §6, §9.6, §9.7)

Status: **direction for the build** (18 Nov 2026), from three product-owner requests: "more impressive and fancy, add
animations"; "align the fill-in fields"; "make anything clickable look clickable". §10 wins over §6 / §9.7 where they
differ. Principle [imp][hev]: motion explains structure and state (where things come from, what changed, what you can
touch); nothing loops on screen except the aura drift and a loading shimmer. Apple-grade means short, damped, and
consistent, not more.

### 10.1 Motion catalogue
| Moment | Behaviour | Timing |
|---|---|---|
| Page entrance (route first paint) | page header fades in; cards **rise 12 px + fade**, staggered **50 ms** in reading order; first 8 cards staggered, the rest land with the 8th | 450 ms `--ease-spring`, total ≤ 800 ms |
| Below the fold | same rise, triggered once per card by `IntersectionObserver` (threshold 0.2); never replays on scroll back | 450 ms |
| Chart draw-in (first view only) | bars grow from the baseline (`scaleX` / `scaleY`, origin at the baseline, stagger 20 ms capped 200 ms); donut sweeps clockwise from 12 o'clock; lines draw left to right, markers pop in after (`scale 0.6 → 1` + fade); segment letters fade in last | 600 ms `--ease-out-expo` |
| Filter / data change | marks morph from old to new values; no entrance replay; held previous render at 60 % (§3.5) | 300 ms |
| KPI count-up | as §6 (from previous value, exact last frame) | 700 ms expo |
| Glass card hover (all cards, fine pointers) | pointer glare (`::after` radial `#FFFFFF1F`, opacity 0 → 1) | 150 ms |
| **Clickable** card / KPI tile hover | glare + **lift 2 px** + raised shadow (shadow on a `::before` layer, cross-faded by opacity); press `scale(0.98)` | 150 ms, press 100 ms |
| Side panel active pill | **one** pill element slides (`translateY`) to the new item; icon and label colour cross-fade | 320 ms spring |
| Segmented control thumb | slides (`translateX`) and resizes by `scaleX` from the measured width | 260 ms spring |
| Popover / menu / Key / tooltip | fade + `scale(0.96 → 1)` from the anchor; exit faster | 180 in / 120 out |
| Drawer / dialog / toast | as §9.7 (spring 320 ms drawer, 240 ms dialog, toast slides from the bottom end) | |
| Skeleton | blocks in the final layout's shapes; a soft `#FFFFFF66` band sweeps across (`translateX`), shown only if loading takes > 200 ms | 1400 ms loop |
| Aura drift | the two aura fields drift ≤ 3 % of the viewport on `transform` only, 48 s and 64 s alternate loops; paused when the tab is hidden and while any overlay is open | continuous, very slow |

Rules: `transform` and `opacity` only. The single exception is SVG `stroke-dashoffset` for the donut sweep and line
draw (small paint areas, first view only). Never animate blur, width, height or top / left. `will-change` only during an
animation. Stagger and draw-in run once per route visit (not on refetch, filter or theme change).
**Reduced motion = none**: no entrance, no draw-in (charts paint final), no count-up, no glare, no lift, no drift, no
shimmer (static tint); state changes switch instantly. **Budget**: ≥ 55 fps on the dashboard during entrance and scroll
(mid-range laptop, integrated GPU). If it fails, drop in this order: aura drift → glare → entrance stagger → §9.5 blur list.
Aura drift moves pixels under blurred surfaces, so it is the first to go.

### 10.2 Field alignment (filter rows and form rows)
- **No helper text under inputs** anywhere in a filter row or a multi-column form row. A hint goes into an **info icon
  (16 px, a real `<button>` with `aria-describedby`) on the label line** with a tooltip on hover and focus, or into the
  placeholder **only** when it is a format example ("e.g. SC-05-MT-067"), never an instruction.
- One geometry per row: label line 20 px (13 / 500) + 6 px gap + **control 44 px** for every control: select, input,
  search, date, segmented control, Filters, Key and row buttons. Row uses `align-items: end`, so control bottoms line up.
  A control without its own label (Filters, Key, Search with icon) sits on the control line. The Log segmented control
  gets a visible **"Log"** label like its neighbours.
- Validation in forms: one reserved 20 px message slot under **every** field of a multi-column row (so an error never
  shifts its neighbours); single-column forms show messages inline. Filter rows never show messages.
- Seen in the screenshots: Lessons "Title, description or recommendation" under Search (label 22 px above From / To);
  "Date submitted; not-submitted rows use the planned date" (v2, now an info icon on the dashboard: keep it everywhere,
  incl. Register and Subcontractors); segmented Log has no label, so it floats between the label and control lines; Lessons
  From / To at a different height from Search; Import "Users who can see the project" checkbox box at 18 px text.

### 10.3 Affordance: everything clickable looks clickable at rest
**No bare-text buttons.** Hierarchy: primary = slate pill; secondary = tinted pill (`#1220230F` fill + 1 px
`#12202326` edge); tertiary = tinted pill without edge, **always with an icon or chevron**; icon button = 36 px visible
tinted circle (44 px hit area) + tooltip. Links: slate text, **underlined at rest** (1 px, `#12202366`); hover thickens
to 2 px slate with a `#9EF3EE40` tint behind.
| State | Rule (all controls) |
|---|---|
| Rest | visible container, edge, underline or chevron; `cursor: pointer` |
| Hover | fill +6 % slate (on slate surfaces +8 % white); clickable rows / cards add glare or tint (§10.1) |
| Pressed | `scale(0.97)` 100 ms + fill +10 % |
| Focus-visible | 2 px slate ring, 2 px offset (aqua on slate and on the hero); never `outline: none` without it |
| Selected | aqua 16 % pill + slate text (light) / aqua icon (slate) |
| Disabled | 40 % opacity, no edge or shadow, `cursor: not-allowed`, `aria-disabled`; must not look like an enabled tertiary |
Clickable rows (Register, Projects, Subcontractors, Sync runs if they open detail): hover tint `#1220230A`, trailing
**chevron column** (16 px, 40 % at rest, 100 % on hover), whole row is the target, focus ring inset. Clickable cards
(KPI tiles → filtered register, lesson cards, project rows at 360): a small **arrow-up-right** in the top-end corner at
rest + lift on hover. Sort headers: both arrows always visible (muted), active direction in slate, hover pill,
`aria-sort`. Chart "view as table": a 2-segment icon toggle **Chart | Table** in the card header (both states visible).
**Places seen in the screenshots that read as plain text:** "Filters ⌄" (filter bar); "Show all (35)" / "Show all (9)";
"Key" (hero); the table-view grid icons in every chart header; "Export to Excel" (Register header); "Previous / Next"
(Lessons, Issues, Import: disabled and enabled look the same); segmented "Shop drawings" / "Material"; sort chevrons in
table headers; the collapse "«" in the side panel; the user block (Amira Admin) with no chevron; Issues tabs "Impact log";
Import "Manual upload (fallback)" native ▶ disclosure; KPI tiles and Register rows (clickable, no cue at all).

### 10.4 Change list per owner
**designer (packages/ui)**: motion tokens + `Reveal` (stagger index, `IntersectionObserver`, once); chart draw-in in
`BarChart`, `PercentBarChart`, `DonutChart`, `LineChart` / `ProgressChart` (first view, morph on update); `Card` glare
for all + `interactive` variant (lift, press, arrow); `KpiTile` `href` affordance; `Sidebar` sliding active pill;
`SegmentedControl` thumb slide + label support; new `Skeleton` (shimmer); `Button` hierarchy (no bare text), `IconButton`
container + tooltip; `Field` label line with `info` slot, 44 px controls, no hint below in `inline` layout, reserved
message slot in form rows; `DataTable` sort affordance, `onRowClick` with chevron column; `ChartContainer` Chart | Table
toggle; `ShowAll` as a tertiary pill with chevron; `Pagination` states; `Disclosure` (chevron rotate); focus and disabled
tokens; aura drift keyframes in `glass.css`. Stories for every state (rest, hover, pressed, focus, disabled), light + dark.
**shell stream**: `AppShell` route entrance wrapper and aura drift controller (pause on hidden, overlay open, reduced
motion); side panel collapse as an `IconButton` with tooltip; user block as a menu button with chevron; login fields on
the §10.2 geometry.
**dashboard stream**: stagger order on Dashboard, Project dashboard, Progress, Subcontractors; KPI tiles as clickable cards
(arrow + lift) to the filtered register; Projects rows clickable with chevron; Key and Show all as tertiary pills; chart
headers use the Chart | Table toggle; month selector as a secondary pill with chevron.
**register stream**: filter bar on the §10.2 geometry (Log label, info icon for dates, Filters as secondary pill with count
badge); Register rows clickable with chevron; Export to Excel as a secondary pill; Issues and Users pagination, tabs and
forms on the system components.
Ownership (18 Nov 2026): **Lessons = dashboard stream** (search hint → info icon, From / To geometry, pagination,
lesson cards as clickable cards); **Import = shell stream** (Manual upload as `Disclosure`, checkbox text 14 px, pagination);
**Issues + Users = register stream**. The side-panel user block opens a menu, so it gets the chevron (shell stream).

## 11. v2.3 polish (18 Nov)

Status: **direction for the polish round** (design, 18 Nov 2026), from the product owner's "the design is too bad,
circles and cards feel pixelated, dark text not visible". Judged at 1x on `UX-v2.2/*` and `audit-dark/*-1x`. Not repeated
here (designer is already on them): dark contrast and the invisible page title, chip and letter sizes, header text, icon
pixel grid, GPU-layer text, search placeholder clip, hero-to-filters gap. Check after the fix: the dark page titles on
Register, Lessons and Import are still near-invisible in the audit shots (re-shoot to confirm).

Honest read: the app is correct and tidy but reads as a **default component kit**: every control has a black 1 px outline,
every table has black rules, every text is the same weight, every card is white on near-white. Nothing is wrong enough to
be called a bug, nothing is distinctive enough to be called designed. The glass of §9 is not perceptible in light mode
(flat white cards on a barely tinted page); the one dark slab (hero) carries all the drama. Fix by removing noise and
setting hierarchy, not by adding effects.

| # | Fix (screen, element, values) | Owner |
|---|---|---|
| 1 | **Hairlines, not black rules.** Tables (Register, Projects, Progress, Import, Subcontractors): row dividers 1 px at 8 % slate (dark: 8 % white), header bottom rule 1 px at 14 %; no outer table border; row hover tint 4 %. Dark currently shows near-white rules (Import, Dashboard Projects) which is the harshest thing on screen. | designer (`DataTable`) |
| 2 | **Controls: filled, soft, not outlined.** Select, date, search, Filters, Key, Export: 44 px, fill 6 % slate (dark 8 % white), 1 px edge at 10 %, radius 12, no black border at rest; slate 2 px ring on focus only. Segmented control: track 6 % tint, thumb solid white (dark: 14 % white) with a 1 px edge and shadow `0 1px 2px #1220231F`; today the thumb is invisible in light. Progress shows a lone "Material" pill that looks like a button: render a real 3-option segmented or nothing. | designer (`Field`, `SegmentedControl`, `Button`) |
| 3 | **Type hierarchy.** Everything is ~500 weight. Set: page title 28 / 600 / -0.02em; card title 16 / 600; card subtitle 13 / 400 muted (>= 4.5:1); table header 11 / 600, +0.06em, muted (not slate, not bold black); table body 14 / 400; Submittal Ref. 14 / 600 tabular; secondary columns (Log, Category, Discipline) muted. KPI value 44 / 600 tabular with the "%" at 40 % size and muted. | designer (tokens, `DataTable`, `KpiTile`) |
| 4 | **KPI strip is a card-in-card with uneven tiles.** Hero slab contains six boxed tiles whose contents differ in height (chips row, SD/MS bar, Excel-saved line). Flatten: one hero, six columns separated by 1 px 10 % dividers, no inner boxes; every column = label (13) / value (44) / one secondary line (13, chips inline right of the label, not on their own row). Move "Excel saved 19 Oct 2026, 09:00" to a single caption under the strip. Bottom progress bars: 3 px, inset 16 px from the edges (they are clipped by the corner radius now). Hero height 148 px max (now 306). | designer (`KpiTile`) + dashboard stream |
| 5 | **Filter bar is orphaned.** 80 px void under the hero, then three loose rows (Project, Log, dates / Key + Filters). One 56 px toolbar row directly under the hero (16 px gap): Project, Log, dates left; Key and Filters right-aligned in the same row (wrap only below 1100 px). Make it sticky at the top with the glass surface when scrolled. Register, Subcontractors, Lessons use the same toolbar component so pages stop differing by 20 px. | dashboard stream (dashboard) / register stream (`shared/filters`) |
| 6 | **Card heights leave dead space.** Dashboard: Projects card has 40 px empty at the bottom, "Shop drawings and material" is half empty beside the Rejection chart, "By discipline" ends 700 px before "By category" (13 rows, unbounded). Rules: row cards `align-items: stretch`, content vertically fills (bars row height scales, min 28 px); category list capped at 8 rows + "Show all (n)" pill; pair cards by similar row count or stack full width. | dashboard stream |
| 7 | **Register table readability.** Log column repeats "Material" on every row, yet Category and Title are truncated ("3.02 Screed, Waterpr…"). Remove Log (the filter already scopes it) or show it as a 2-letter tag (SD / MS) 48 px wide; give Title 2 lines (line-clamp 2, 56 px rows) or flex width; Rev as a small muted tag right next to the Ref; Status letter chip 28 px at 12 / 700; chevron column per §10.3. | register stream |
| 8 | **Make glass visible in light mode, quietly.** Page background gets a stronger two-tone aura (aqua 14 % top-right, slate 6 % bottom-left, on the page layer so blur has something to refract); cards: fill 72 % white, 1 px inner top highlight `#FFFFFFB3`, edge 1 px 8 % slate, shadow `0 1px 2px #1220230A, 0 12px 32px #12202310`. Chips and letters sit on a **solid** fill (no backdrop-filter, no translucency) so letters stay crisp, which is the owner's "pixelated circles". | designer (`glass.css`, `Card`, `Chip`) |
| 9 | **Dark elevation ladder and muted text.** Page `#0A1315`, card `#111E21`, raised (tiles, popovers) `#172A2E`, edges 8 % white; today page, card and tile are three nearly equal teal-blacks. Muted text >= `#A7BCBD` (7:1 on card), disabled "Previous / Next" 45 % but never below 3:1. Dark donut / bar colours: keep letter text on segments `#0A1315` or white by contrast, never mid-grey. | designer (dark tokens) |
| 10 | **Chart clarity.** Rejection chart: all bars grey-blue, axis 11 px low contrast; make bars 16 px, red only above target, slate-teal otherwise, value label at bar end 13 / 600, axis labels 12 muted. Donut: put the outside letters (NS, A, UR, C, B) inside the ring segments at 12 / 700 or remove them (legend already has them); legend rows 32 px with chip 24 px. Progress chart: Submitted bars are near-black (heaviest element on the page); use slate at 70 % and Approved aqua-green. | dashboard stream (charts) / designer (`BarChart`, `DonutChart`) |
| 11 | **Empty and sparse pages look unfinished.** Lessons: three cards then 600 px void and a "12 per page" selector for 3 items; hide pagination when there is one page, add a quiet "Add a lesson" empty tile after the last card. Progress: "Compare with another month" is a full card holding one sentence: make it a secondary pill + popover; the grey info banner gets an icon and an action ("Close months"); the monthly figures table sits behind the chart's Table toggle. Import: Source files and Sync runs show raw ETag and plain-text "Superseded / Active": status as chips, ETag behind a "details" row, Sync now primary. | dashboard stream (Lessons, Progress) / shell stream (Import) |
| 12 | **Consistency pass.** One page header component: title 28 / 600, subtitle 14 muted, actions right, 24 px below it; today Register and Lessons put actions at different heights and the Dashboard title lives inside the hero. Side panel: section labels 11 / 600 at 60 % (they are fine), nav 14 / 500, active pill aqua 16 %; collapse button as a visible 32 px circle. Buttons: primary slate pill, secondary tinted pill, same 44 px height on every page (Export to Excel and New lesson differ in fill language now). | shell stream (header, shell) / designer (`PageHeader`) |

Acceptance for the polish round (check at 1x, light and dark): no 1 px black or white-bright rule anywhere except focus;
no text under 12 px; every chip solid with 24 px (tiles / legends) or 28 px (table) circles; no card with more than 24 px of
empty space inside; toolbar identical on Dashboard, Register, Subcontractors, Lessons.

## 12. v3 art direction (18 Nov)

Status: **direction for the v3 build** (design, 18 Nov 2026). Product owner: "the background is so white and plain,
not glossy; make the design incredibly good". §12 wins over §2, §9 and §10 where they differ; all §11 hierarchy fixes stay
(hairlines, type scale, flat hero, one toolbar, no dead space). Inspiration is the craft of the best product web apps
(restraint, depth, precise spacing, motion that explains), not any product's look. Brand amendment: `brand-notes.md` says
"white content area, `#F4F6F6` page". v3 replaces the flat page with a canvas built **only from brand colours** (slate,
aqua, sky, ocean, teal, periwinkle); logo, palette and status colours are untouched. Requested by the product owner; it
is recorded as a dated amendment to the brand notes.

### 12.0 Concept: "light through glass, drawn with circles"
Signature, so it does not look like a generic kit: (1) **the concentric-circle brand motif** is the one recurring graphic:
large faint watermark on the canvas, inside the hero and side panel, in empty states, login, loading, behind the donut
centre; (2) **aqua rim light**: slate and dark surfaces catch a 1 px aqua-tinted top highlight, the only "glow" in the
product; (3) **big quiet numerals** (Poppins 600, tight) over small precise labels; (4) hairline precision, no heavy
outlines. Avoid the tells of generic template UI: purple-blue gradients, gradient text, glow on everything, icons in tinted squares
on every card, identical card trios, emoji, stock illustration, 8 radii and 5 shadows. One radius family (24 panel, 20
card, 16 tile, 14 control, 999 pill), one shadow ramp, one easing.

### 12.1 Canvas (page background, both themes)
One fixed element `.canvas` (`position: fixed; inset: 0; z-index: -1; contain: strict; pointer-events: none`), painted
**once**. Layers, bottom to top:
| Layer | Light | Dark |
|---|---|---|
| L0 base | `linear-gradient(180deg, #EEF4F5 0%, #E2EBED 100%)` | `linear-gradient(180deg, #0B1517 0%, #070E10 100%)` |
| L1 mesh (4 radial blobs, transparent at 70 %) | aqua `#9EF3EE` 70 % at 88 % -6 %, 62vw x 52vh; sky `#8BA8C8` 55 % at 6 % 18 %, 58vw x 56vh; ocean `#208AAE` 22 % at 72 % 108 %, 52vw x 46vh; periwinkle `#91A6FF` 20 % at 30 % 104 %, 40vw x 40vh | aqua 15 % at 88 % -8 %; ocean 24 % at 4 % 28 %; teal `#157A6E` 26 % at 62 % 110 %; periwinkle 10 % at 100 % 68 % (same sizes) |
| L2 top light | `linear-gradient(180deg, #FFFFFFCC 0, #FFFFFF00 360px)` | `linear-gradient(180deg, #FFFFFF12 0, #FFFFFF00 300px)` |
| L3 watermark | 9 concentric circles (logo motif), 1 px stroke slate 7 %, diameter 1400 px, centred on the top-end corner offset -18 % / -24 %, radial mask to 0 at 70 % | same, stroke aqua 9 % |
| L4 grain | 128 px pre-rendered noise PNG tile (about 8 kB, bundled, **no** runtime `feTurbulence`), opacity 5 %, `multiply` | opacity 7 %, `overlay` (kills banding) |
Motion: **static by default.** Optional drift (blobs only, `transform`, 60 s alternate, <= 3 % of viewport) only when
`(pointer: fine) and (min-width: 1280px)`, no reduced motion, tab visible, no overlay open, `data-perf != low` (§12.8).
Contrast guard: worst-case composite of a glass card over the strongest mesh stop must keep text >= AA (light: card
composite luminance >= 0.78, so slate 70 % muted text is >= 5.5:1); the designer adds a unit test that composites the
stops and asserts AA for text, muted text and every status chip.

### 12.2 Glass surfaces (must read as glass on that canvas)
Glass reads from **translucent fill over a coloured canvas + lit rim + layered shadow**, not from blur (blur of a smooth
gradient is invisible). So body cards use fill + rim + shadow and **no `backdrop-filter`**; only surfaces overlapping
moving content blur (sticky toolbar, table header, popovers, drawers, dialogs, side panel below 1024 px).
| Token | Light | Dark |
|---|---|---|
| `--glass-card-fill` | `linear-gradient(180deg, #FFFFFFB8 0%, #FFFFFF8A 100%)` | `linear-gradient(180deg, #FFFFFF16 0%, #FFFFFF08 100%)` |
| `--glass-rim` (inset) | `inset 0 1px 0 #FFFFFFF2, inset 0 0 0 1px #FFFFFF73` | `inset 0 1px 0 #FFFFFF2E, inset 0 0 0 1px #FFFFFF12` |
| `--glass-edge` (outer hairline) | `0 0 0 1px #1220231A` | `0 0 0 1px #000000A6` |
| `--shadow-1` | `0 1px 1px #12202308, 0 3px 8px #1220230A` | `0 1px 1px #00000040, 0 4px 12px #00000040` |
| `--shadow-2` | shadow-1 + `0 12px 32px #12202312` | shadow-1 + `0 16px 40px #00000059` |
| `--shadow-3` | shadow-2 + `0 28px 64px #1220231F` | shadow-2 + `0 32px 80px #00000073` |
| `--glass-blur` (overlap surfaces) | `blur(24px) saturate(160%)` | `blur(28px) saturate(140%)` |
| `--glass-raised-fill` | `#FFFFFFD9` | `#FFFFFF1F` over `#0F1B1E` |
Cards: shadow-1 at rest, shadow-2 on hover (clickable), shadow-3 popovers / dialogs. Radius 20, padding 24 (16 at 360),
gap 20. `@supports not (backdrop-filter)` and `prefers-reduced-transparency` fall back to solid `#FFFFFFEB` / `#111E21F5`
(still with rim). Max **4** blurred surfaces visible at once; blur <= 28 px; never on an element that animates size.
Dark ladder (§11.9): page `#0A1315`, raised `#172A2E`, muted text >= `#A7BCBD`.

### 12.3 Side panel (floating glass, stays put)
- Structure: `position: fixed; inset-block: 12px; inset-inline-start: 12px; width: 248px; height: calc(100dvh - 24px);
  border-radius: 24px`, **outside** any scroll container (the document scrolls, the panel does not move). Main content
  `margin-inline-start: 272px` (collapsed: 76 px panel, 100 px margin). Nav list scrolls inside on short viewports
  (`overflow-y: auto`, scrollbar hidden until hover).
- Surface: slate glass in **both themes**: `linear-gradient(180deg, #1A2F33F2 0%, #0F1A1CF2 100%)`, rim `inset 0 1px 0
  #9EF3EE33, inset 0 0 0 1px #FFFFFF14`, outer `0 24px 60px #12202340`, rings watermark at the foot (aqua 8 %, clipped).
- Items: 40 px, radius 12, icon 20 px / stroke 1.5 (pixel-snapped), label 14 / 500, rest `#FFFFFFB8` (>= 7:1), hover fill
  `#FFFFFF0F`. Section labels 11 / 600, +0.08 em, `#FFFFFF8C`. **Active pill**: one element, aqua 16 %, `inset 0 0 0
  1px #9EF3EE40`, glow `0 0 24px #9EF3EE26`, slides with `translateY` 320 ms `--ease-spring`; label white 600.
- Below 1024 px: off-canvas drawer (380 ms, scrim `#0A131566`, blur on the panel); at 360 a sticky glass top bar (56 px)
  with logo, menu button, user. Collapse: visible 32 px circle with tooltip. User block: menu button with chevron.

### 12.4 Filters panel and the popover / drawer family
One easing: `--ease-panel: cubic-bezier(0.32, 0.72, 0, 1)` (damped, no overshoot; the CSS `linear()` spring only for the
sidebar pill and toggles).
- **Filters panel** (inline, pushes content): wrapper `display: grid; grid-template-rows: 0fr -> 1fr; transition:
  grid-template-rows 420ms var(--ease-panel)` (close 260 ms); inner `overflow: hidden` with `opacity 0 -> 1` and
  `translateY(-8px -> 0)` over 320 ms delayed 60 ms (close: opacity 140 ms, no delay). Closed = `inert` +
  `visibility: hidden` after the transition (no stray tab stops). Trigger "Filters": secondary pill with count badge,
  chevron rotates 180 deg / 260 ms, `aria-expanded`, `aria-controls`. Panel surface: glass card, radius 20, padding 20,
  controls on the §10.2 geometry; footer: "Clear all" (tertiary) and "Apply" (primary) only when changes are pending.
- **Applied-filter chips** (row under the toolbar): enter `scale 0.85 -> 1` + fade, 220 ms, stagger 30 ms; exit `scale
  0.9` + fade 140 ms; the rest slide into place by FLIP (`transform`). Chip 32 px, **solid** fill, label 13 / 500 + 16 px
  close icon with 32 px hit area; the row wraps, never scrolls sideways.
- Popovers (Key, selects, date, menus): `scale 0.96 -> 1` + `translateY(4px -> 0)` from the anchor, 200 ms in / 120 ms
  out, blur + shadow-3. Drawers: `translateX(100% -> 0)` 380 ms (bottom sheet at 360, drag handle), scrim 240 ms.
  Dialogs: `scale 0.97 -> 1` + fade 240 ms. Exits are faster than entrances. Reduced motion: opacity only, 1 ms.

### 12.5 Components: the premium details
**Type (Poppins only; weights are the pairing).** Display = 600 / -0.025 em; body = 400; labels, buttons = 500; overline =
600 caps +0.08 em. Scale (size / line): 11 / 16 overline, 12 / 16, 13 / 20, 14 / 22 body, 16 / 24 card title, 20 / 28, 28 /
34 page title, **48 / 52 KPI value**. `font-variant-numeric: tabular-nums lining-nums` wherever numbers align (verify
Poppins ships `tnum`; if not, right-align in fixed-width columns). KPI "%" at 40 % size, weight 500, 55 % opacity,
baseline-aligned. Spacing 4 / 8 / 12 / 16 / 20 / 24 / 32 / 48 only.
**Hero / KPI band.** Slate glass slab `linear-gradient(160deg, #1D3337 0%, #0E181A 100%)`, aqua radial `#9EF3EE33` at the
top-end, rings watermark aqua 10 % clipped inside, rim as the side panel, radius 24, **height <= 148 px**. Six columns
with 1 px `#FFFFFF14` dividers; label 13 / 500 `#FFFFFFB8`, value 48 white, one secondary line 13, solid 24 px letter chips
beside the label. Clickable column: hover fill `#FFFFFF0A`, arrow-up-right appears, press `scale(0.985)`; count-up 700 ms;
3 px aqua progress bar inset 16 px at the foot.
**Cards.** §12.2 surface; header = title 16 / 600 / -0.01 em, subtitle 13 muted, actions end-aligned (Chart | Table
toggle); no inner boxes, no icon tiles. Interactive: hover lift 2 px + shadow-2 + glare, 150 ms.
**Tables.** In a card, no outer border; sticky header fill 80 % + `blur(12px)`, 11 / 600 muted caps; rows 52 px (compact 44),
hairlines per §11.1; **row hover** `linear-gradient(90deg, #9EF3EE40, #9EF3EE0D)` + 2 px teal `#157A6E` indicator at the inline
start (dark: aqua), chevron nudges 2 px; selected row aqua 20 %; Ref 14 / 600 tabular, other columns 400, secondary muted.
Letter chips solid, 28 px, 12 / 700.
**Buttons.** Primary: `linear-gradient(180deg, #1F363A, #122023)`, `inset 0 1px 0 #FFFFFF2E`, shadow `0 1px 2px #12202340, 0
8px 20px #12202333`, white 14 / 500, 44 px pill; hover lift 1 px + lighter top; press `scale(0.97)`. Dark-theme primary: aqua
`linear-gradient(180deg, #B4F7F2, #8DEBE4)`, slate text, glow `0 8px 24px #9EF3EE26`. Secondary: glass pill (`#FFFFFF99` /
`#FFFFFF14`, rim, hairline). Tertiary: tint pill with icon or chevron. Compact 36 px.
**Inputs.** 44 px, radius 14, recessed: fill `#FFFFFF99` (dark `#FFFFFF0F`), `inset 0 1px 2px #1220230F`, hairline `#12202314`
(dark `#FFFFFF1F`); hover edge 22 %; **focus**: 2 px slate ring, offset 2, plus `0 0 0 6px #9EF3EE59` (dark: 2 px aqua ring +
`0 0 0 6px #9EF3EE26`). Segmented: tinted track, solid thumb with rim, slide 260 ms.
**Charts.** Gridlines 1 px 6 %, no axis lines; stacked segments separated by **2 px card-coloured gaps**, top radius 6;
flat solid fills (letters need contrast), 1 px inner top highlight `#FFFFFF40`; hover dims the rest to 40 %; tooltip =
glass popover; rings behind the donut centre at 6 %; draw-in as §10.1.
**Empty / loading / login.** Empty: rings 160 px (slate 12 %) + one sentence + one action. Loading: rings pulse outward
(opacity only, 1.6 s) instead of spinners; skeletons per §10.1. Login: full canvas, one 420 px glass card, logo above,
rings at 14 %.
**Micro-interactions (transform / opacity only):** nav pill slide; KPI count-up; primary button sheen, one 500 ms pass on
first hover; toggle thumb spring; checkbox tick draw 180 ms; toast from the bottom end with a progress hairline; sort arrow
rotation; save / copy confirmations morph the icon to a check.

### 12.6 Layout
Content max 1440, gutters 24 (16 at 360). 12 columns, gap 20. Page header per §11.12. Cards in a row share height. One
toolbar (§11.5), sticky with glass when scrolled. Symmetry: pair cards 6 + 6 or 8 + 4, never 7 + 5.

### 12.7 Accessibility
AA in both themes for every text / surface pair **as composited** (unit test, §12.1). Aqua is never text on light. Focus
ring on every interactive element incl. inside glass and slate (aqua on slate). Targets >= 44 px (dense table icons 24 px
with a 44 px hit area). Colour never alone (letters on chips). `prefers-reduced-motion`: no entrance, draw-in, count-up,
glare, lift, drift, sheen, pulse; panels and popovers switch instantly. `prefers-reduced-transparency` and
`prefers-contrast: more`: solid surfaces, edges 40 %. 360 px works with no horizontal scroll.

### 12.8 Performance and crispness guardrails
- >= 55 fps on the dashboard (mid-range laptop, integrated GPU) during entrance, scroll and panel open. Guard: during the
  first entrance the shell measures frame time; average > 20 ms sets `data-perf="low"` on `<html>` (no drift, blur only on
  overlays, no glare, no stagger) and remembers it in `localStorage`.
- One canvas layer, painted once; no `background-attachment: fixed`; no `filter: blur` (only `backdrop-filter`); blur only
  on overlap surfaces, <= 4 at once; static shadows (hover shadow cross-faded by opacity on a pseudo layer); nothing
  animates `width`, `height`, `top`, `left` or blur. One deliberate exception: the Filters panel `grid-template-rows`
  (one element, `contain: layout paint`).
- **1x crispness (the "pixelated" complaint):** chips, badges, KPI chips and legend dots are **solid fills**, never
  translucent and never over `backdrop-filter`; letters 12 px / 700 on a 24 px circle (28 px in tables) so strokes land on
  whole pixels; radii from CSS (not rasterised SVG); icons on a 20 px grid, stroke 1.5, pixel-snapped; no text inside an
  element that is transformed at rest: drop `transform` / `will-change` when the animation ends, snap offsets to whole px,
  no fractional `scale` hover on text cards (lift by whole-px `translateY`); never `opacity < 1` on small text at rest.
- Fonts, grain PNG and ring SVG bundled (no CDN).

### 12.9 Change list per owner
**designer-2 (packages/ui)**: tokens and `glass.css` per §12.1-12.2 (canvas layers as variables, glass fill / rim / edge /
shadow ramp / blur, dark ladder, solid fallbacks); `Canvas` (mesh, top light, rings SVG, grain tile, drift hook reading
`data-perf`); `RingsMark` (watermark, empty, loading); `Sidebar` floating glass panel with sliding pill, collapse circle,
drawer mode; `FilterPanel` (grid-rows animation, `inert`, chevron, count badge, footer) and `FilterChip` (enter / exit /
FLIP); `Popover`, `Drawer`, `Modal` on the §12.4 family; `Card`, `KpiHero` / `KpiTile`; `Button`, `Input`, `Select`,
`DatePicker`, `SegmentedControl` details; `DataTable` row hover and sticky blur; chart tokens (2 px gaps, gridlines, hover
dim); contrast unit test on composited surfaces; stories per state, both themes, 1x screenshots.
**shell stream (shell, login, import)**: mount `Canvas` once in the root layout; fixed sidebar with `margin-inline-start`
272 / 100; sticky glass top bar at 360; document scroll only; `data-perf` frame-time guard and drift controller (pause
hidden / overlay / reduced motion); route entrance wrapper; page header; user menu with chevron; login on the glass card;
Import: status chips, Manual upload `Disclosure`, rings empty state.
**dashboard stream (dashboard, progress, lessons)**: flat `KpiHero` (<= 148 px), toolbar + `FilterPanel` with applied chips,
cards paired 6 + 6 / 8 + 4 with stretched heights, category cap + Show all, chart restyle (§11.10 + gaps, gridlines), sparse
and empty states with rings (Progress, Lessons), stagger order, sticky toolbar.
**register stream (register, subcontractors, issues, users, shared/filters)**: shared toolbar and `FilterPanel` on every list
page (same component, same animation), applied chips, Register table per §11.7 and §12.5 (row hover indicator, chevron,
28 px chips), Issues / Users forms on the new inputs, pagination hidden for one page, empty states.

Acceptance (1x, light and dark, then 360): the page behind the cards is visibly tinted and glossy in both themes; the side
panel does not move on scroll; Filters opens and closes smoothly with no layout jump or stray focus stop; no translucent
chip anywhere; every text pair AA as composited; 55 fps on the dashboard; no horizontal scroll at 360.

## 13. Final look: Option A "Deep ocean glass" (18 Nov 2026, product owner, D27)
Source of truth: `packages/ui/src/glass.css` and `canvas.css`. They hold the exact light and dark values for: page base + mesh
(4 radial brand glows + base gradient), side panel glass, nav + aqua active pill, KPI band glass, card glass (fill, edge,
inset highlight, layered shadow, hover shadow), row hover, primary button (dark: aqua gloss; light: ocean-blue gloss), and
the hover sheen. Frosted glass (backdrop blur 22px, saturate 160%) IS used on the side panel, KPI band and cards in this
look — keep text crisp: no transform at rest on text layers, chips stay solid, blur is on the surface, not on text.
Everything else from §9–§12 that doesn't conflict stays (status palette, type scale, solid chips, filters animation,
fixed side panel, AA contrast, reduced motion/transparency fallbacks, perf guard).

## 14. v4 craft (20 Nov)

Status: **direction for the v4 build** (design, 20 Nov 2026), from D38: "the animations have to be better and
advanced; some pages look generic; it has to look more creative; keep the colours as they are". **The Option A
colour tokens of §13 are frozen**: §14 changes layout, type details, motion and UX only, and adds no colour, no
gradient and no new surface material. Where §14 differs from §6, §9.7, §10.1, §12.4 or §12.5, §14 wins. Judged on
the Option A screenshots at 1440 px and the walkthrough screenshots (Rows to review and Project settings from the
source, no screenshots yet). The principles (product register, motion craft, redesign audit, taste) are applied directly
and the decisions are written out in full.

### 14.1 What reads as templated (app-wide tells)
1. **One surface for everything.** Every block is the same radius-20 glass card, same 24 padding, same shadow, same
   header (title, one-line subtitle, two icon buttons top-end). Import hub, File detail and Progress are stacks of
   identical cards; nothing is primary.
2. **Filler subtitles that restate the title**: "The last five files.", "Every project, its current files and who can
   see it.", "Share of each discipline by review status." (four times on one dashboard), "Accounts are created here by
   an administrator. Passwords are never stored in readable form."
3. **Symmetric tile rows**: the same six equal KPI tiles on Dashboard, Project dashboard, Progress and Subcontractors,
   including tiles that say "–" and "0 of 0" (no information, full weight).
4. **The same legend row** of coloured circles (A-B C-D UR NS E-TR) above every chart, five times per page.
5. **Centred empty state** (rings icon, bold line, grey sentence) inside a table whose header and disabled bulk
   buttons are still shown (File detail, "Nothing to review").
6. **Label / value dumps**: three equal columns of 12 px label over 14 px value (File detail "What this file did",
   Register drawer with 24 fields); "0" has the same weight as "440"; dashes fill whole rows.
7. **Numbers set like text.** The bundled Poppins (`@fontsource/poppins` 5.3.0, latin subset) has **proportional
   digits** (advance "1" = 362, "4" = 661 units) and an **empty GSUB table**, so every `tabular-nums` in the code does
   nothing: count-ups wobble, columns do not align on the decimal. Formats differ per place: "56.3%" (hero),
   "53.5 %" (tables), "0.0%" and "0 %" (axes), "19 Oct 2026, 09:00 UTC" repeated on every row.
8. **Uniform motion**: every block rises 12 px on the same stagger, then nothing connects; a row opens a drawer that
   arrives from nowhere; a file row reloads a page.
9. **Toolbar drift**: Key and Filters sit on their own row under the filters (Dashboard), Search on a second row
   (Register); 70 px of void between hero and toolbar.
10. **Short pages end in 500 px of canvas** with a floating "Demo mode" line (Users, Projects, Lessons, Progress).
11. **Dialogs as prose**: the import summary is five sentences of skipped rows; "Legacy file: Legacy log: …" repeats.
12. **Bugs seen while auditing** (fix in the same round): Register at 1440 cuts the Title column; Files at 1440 with
    the rail collapsed cuts Status; the drop-zone dialog lets page text show through its panel while it fades in
    (`2-drop-zone.png`); "Revise and r…" truncates in the hero.

### 14.2 Shared craft rules (all pages)
**Digits.** (a) Animated and hero numbers render through `Figure` (§14.4.4): each digit in a fixed slot `0.62em` wide,
centred, so nothing shifts. (b) The designer checks the full Poppins OTF in the brand pack for `tnum`; if present, self-host
a subset that keeps it (`pyftsubset … --layout-features+=tnum,lnum`) and `tabular-nums` starts to work; if absent, tables
right-align numeric columns and pad decimals to the same count (they already do). (c) Glyphs **not** in the subset
(fall back to Calibri, visibly different): U+2009 thin space, U+202F, U+2007, U+2192 arrow. Use U+00A0 or a `.unit` span
with `margin-inline-start: 0.1em`; arrows are icons. U+2212 minus and U+00B7 middle dot are in the font: use them.
**Formats (one helper, `packages/ui/src/lib/format.ts`; rates still come from `packages/domain`).** Percent `56.3%`
(no space, UK style), axis ticks integers `25%`; counts `1,240`; "71 of 126" with the numbers at 500 and "of" at 400 muted;
negative `−3`; dates `19 Oct 2026`, with time `19 Oct 2026 · 09:00`; lists show relative time ("31 d ago") with the absolute
time in a tooltip; the time zone appears once per page (page caption), never per row; zero counts in tables render in
`fg-muted`, not slate, so the eye lands on the non-zero cells.
**Label / value hierarchy.** Values lead: value 14 / 500 slate, label 12 / 400 muted *after or above* with 2 px gap;
headline values (counts on a summary) 28 / 600. A block of fields is grouped under an 11 / 600 caps overline with a
hairline, never more than 3 groups visible without scrolling. Empty values collapse into one closing line
("Not filled: Transmittal to subcon, Sent to subcon") instead of a row of dashes each.
**Subtitles.** A page subtitle says what is *specific* now ("Palm Court · 24 latest submittals · Excel saved
19 Oct 09:00") or is removed. Card subtitles are removed where the title is self-explaining; a chart keeps one only
when it states the base ("Latest revisions, excludes S and X").
**Surfaces, not cards.** Use a card only for a thing you could pick up (a chart, a table, a file). Sections of one
object (a file, a project, a submittal) are **one surface with hairline-divided sections**, not cards inside cards.
Two radii per page at most: 20 for surfaces, 999 for chips and pills (controls 14 stay).
**Page foot.** The page ends where the content ends: the "Demo mode" line moves into the side panel foot (11 px,
under the user block); no page has a min-height filler.
**Legends.** One status legend per page: the **Key** pill in the toolbar. Charts drop their chip row; segment letters
plus the tooltip carry the meaning, and the Chart | Table toggle remains the accessible equivalent. A chart that shows
grouped buckets (A-B, C-D, E-TR) prints the bucket names once, 12 / 500 muted, in the card header end next to the
toggle (one line).

### 14.3 Page by page
Format: **Tells** (what reads as generated) · **Fix** (layout, type) · **Signature** (one interaction that belongs to
submittals). Grid: 12 columns, gap 20, content max 1440; "n" = column span.

#### Dashboard (portfolio)
- **Tells:** six equal hero tiles each with a meter; orphan "Excel saved" caption; toolbar on two rows; Projects table
  and donut fine, but "Shop drawings and material" is two bars in a 350 px card; three stacked-bar charts of identical
  form in a row; four legend rows; filler subtitles.
- **Fix:** Hero becomes a **ledger, asymmetric**: leading column (4) = Approved, value 64 / 600 with the `%` at 0.45em
  muted, "71 of 126 · SD 62 · MS 64" beneath, and a 12-month cumulative-approval sparkline (1.5 px aqua line, last
  point dotted, no axes) along its foot; then four equal columns (2 each) for Under review, Revise / rejected, Overdue,
  Late vs plan, separated by `#FFFFFF14` hairlines, value 40 / 600. Total is not a tile: it is the "of 126" base and the
  page subtitle. Overdue's secondary line reads "12 of 17 · Excel 19 Oct 09:00" (the business rule: saved time next to
  overdue). Labels never truncate: "Revise / rejected" on one line at 13. Toolbar one row 16 px under the hero. Rows:
  **R1** Projects (8) | Status split (4) with "By log" (the two SD / MS bars) as a hairline-divided foot of the same
  surface; **R2** Rejection vs target (4) | Status by group (8); **R3** By discipline (6) | By category (6, capped at the
  discipline row count, then Show all); **R4** Monthly progress (12).
- **Removed (22 Dec 2026): the status lens below was never mounted on a page and its code was deleted** (provider,
  `useStatusLens`, the 24 % dimming in the charts). A chart still dims its own other marks to 40 % on hover. The text
  is kept as the record of the direction.
- **Signature: status lens.** Hover or focus a status letter anywhere (hero chip, Key, a segment, a donut slice) and
  every chart on the page dims all other statuses to 24 % opacity in 160 ms while the hero column of that family lifts
  its value to full white and the others drop to 72 %; release restores. Click (or Enter) **pins** the lens: a filter
  chip "Status: C · D" flies from the clicked mark into the toolbar (FLIP, 320 ms `--ease-move`), the filter applies, the
  hero digits roll (§14.4.4) and the bars morph (§14.4.5). Esc or the chip's × unpins. One `useStatusLens()` context;
  charts read it, nothing recomputes data.

#### Project dashboard
- **Tells:** the same page as the portfolio with a 4 + 4 + 4 row where Rejection's title wraps to two lines and SD / MS
  is half empty; the project name is a 14 px caption; review days and target (the numbers the page is judged by) are
  nowhere.
- **Fix:** header is a **title block** (`TitleBlock`, like the title block on a drawing): a ruled strip of cells
  `Project i128 Tower Residences` (code 13 / 600 tabular in a 4 px-radius tag, name 28 / 600) · `Review days Rev 0 14 ·
  Resub 7` · `Rejection target 10%` · `Excel saved SD 19 Oct 09:00 · MS 19 Oct 09:00`; cells divided by 1 px hairlines,
  labels 11 caps muted above values 14 / 500; wraps to two rows below 1100, stacks at 360. Same hero ledger and grid as
  the portfolio; R2 Rejection vs target (6, by discipline) | Status by group (6); By building / block joins R3 with By
  discipline (6 + 6); By category R4 (12, cap 8).
- **Signature: the target cut.** Rejection bars draw from the baseline; at the moment a bar crosses the target line the
  part beyond the target is drawn in C red and the part inside stays neutral (two layers, the outer clipped at the target
  x), and the value label at the bar end counts up with it. The target line carries its own label "10% target" at its
  top, not in a legend. On filter change bars morph and the red portion grows or shrinks at the line.

#### Register + drawer
- **Tells:** a two-row filter form; equal-width columns with "0" alone in a wide Rev column; the Title cut at 1440;
  status as a bare letter; the drawer is a 24-field two-column dump with dashes; "Revision 0" as a subtitle.
- **Fix (table):** columns `Ref` (14 / 600, Rev as an attached tag "R0" 11 / 600 in a 4 px tag; log as "MS" / "SD" tag
  before the ref only when Log = Both) · `Status` (28 px chip + time in state "12 d", muted; days from `packages/domain`) · `Title` (flex, clamp 2 lines,
  row 56) · `Category` (muted, one line, tooltip) · `Disc.` (48 px) · `Subcontractor` · `Submitted → Returned` ("25 May ·
  15 Jun", one cell) · `Overdue` (right, number in C red only when > 0) · chevron. No horizontal scroll at 1440 with the
  panel expanded; below 1280 Category and Subcontractor move into the row's second line. Toolbar: Project, Log, Date
  submitted, **Search inline** (flex 1, `/` hint shown as a `kbd` at its end), Filters, Export.
- **Fix (drawer, 560 px):** header = Ref 20 / 600, status chip with its long name, "Rev 1 · Latest" tag, prev / next
  arrows (`[` `]`), close. Then a **review track**: Planned → Submitted → Due → Returned as four nodes on one line with
  dates under them; the Submitted → Returned span is drawn as a bar sized to the days taken (from `packages/domain`), with the allowed review
  days (I4 / I5 from the project) as a tick; days over the tick are C red. Then grouped fields: **Item** (Category,
  Material item, Description, Manufacturer), **Parties** (Discipline, Subcontractor, Subcon transmittal, Consultant
  response), **References** (Folder link with copy button, Aconex, Sample), closing "Not filled: …" line. Tabs stay
  (Details, Revisions, Corrections, Comments, Attachments) as the pill segment.
- **Signature: revision ribbon + continuity.** Rows whose Ref has more than one revision show a 2-layer "stack" tag
  ("R1 · 2"). Clicking the tag (or `→` on the focused row) expands the row inline (grid-rows 0fr → 1fr, 320 ms) into a
  one-line ribbon: `R0 ● C 21 d ── R1 ● B 9 d`, chips joined by a 1 px line that draws left to right (stroke 240 ms), the
  latest chip ringed. Clicking a row opens the drawer with **shared elements**: the Ref text and status chip of the row
  morph into the drawer header (§14.4.3) while the drawer slides; closing sends them back to the row. The Revisions tab
  uses the same ribbon, vertical, with dates and response refs per node.

#### Progress
- **Tells:** info banner, month pill, a sentence, six tiles (two of them "–" and "0 of 0"), a dual chart, a 12-row
  table that repeats the chart, and an orphan "Close a month to compare it with this one." above 600 px of canvas.
- **Fix:** the **month axis is the selector**. One surface: KPI ledger for the selected month on top (light variant of
  the hero ledger: Approved leads at 4 columns, others 2; a KPI without a base renders as a narrow column "–" with
  "No open submittals" instead of "0 of 0"); below it the two aligned panels (Submitted / Approved bars, cumulative line)
  sharing one month axis whose labels are 44 px buttons; the selected month's column gets a full-height 6 % slate band.
  Above each closed month label a small seal glyph; the live month shows "Live" with a static dot. Banner becomes one
  line in the surface header: "12 months ended and not closed · Close months" (secondary pill, admins). The table sits
  behind the Chart | Table toggle. Compare = secondary pill "Compare with…" opening a popover month list.
- **Signature: the month seal.** When an admin closes a month (confirm dialog per ADR-0010), the dialog closes and the
  month's axis label receives the seal: a 3-ring seal glyph (an icon, not a second graphic; 1 px, slate on light / aqua on dark) appears at scale
  1.6 and contracts to a 20 px seal in 360 ms `--ease-out-expo`, one ring ripples outward and fades (600 ms, once),
  "Live" cross-fades to "Closed · v1 · 20 Nov", and the KPI ledger values for that month settle with a 1 px underline
  that draws (they are frozen now). Re-close stacks a second seal 3 px offset ("v2"). Reduced motion: the seal is
  simply there.

#### Subcontractors
- **Tells:** the dashboard's six tiles again; a search box alone in a card row; seven numeric columns spread wide; a
  mini bar only on approval rate.
- **Fix:** summary becomes the light ledger (Approved leads); search moves into the toolbar. The table is a **league
  table**: `Subcontractor` (name 14 / 600, SC code as a tag) · `Total` · a 160 px **distribution bar** (A-B, C-D, UR, NS
  segments, 8 px tall, 2 px gaps, no letters; tooltip with counts) · `Approved` · `Under review` · `Revise / rejected` ·
  `Overdue` · `Approval rate` (right, `Figure`) · chevron. Counts stay (detailed tab rule). Default sort: Revise /
  rejected descending (the question a TM asks here).
- **Signature: re-rank.** Changing the sort moves rows to their new places (FLIP, 360 ms `--ease-move`, stagger 12 ms
  by distance), the sorted column's values briefly carry a 6 % tint that fades over 600 ms, and the rank numbers (a
  20 px muted column at the start) roll to their new values. Row click opens the register filtered to that
  subcontractor with the name morphing into the register's filter chip.

#### Import hub + upload panel
- **Tells:** two equal cards and a full-width card; "Needs your attention" with 200 px of void under one line;
  underlined "All files" and "Review rows"; a SharePoint card holding one sentence; the dashed drop zone with a centred
  arrow icon; the summary as prose; the result dialog with four equal buttons.
- **Fix (hub):** header "Import" with a status line, not a card: "SharePoint off · manual upload only" (admins: a
  secondary "Connection" pill opens the settings drawer). Below, a **drop band** (12 columns, 120 px, content glass,
  rings cropped at its end edge, 32 px "Drop an SD or MS log anywhere on this page", Upload Excel primary): the **whole
  page is the drop target**. Then two columns: **Needs your attention** (5) as a list of actionable rows (count 28 / 600 +
  label + secondary pill "Review rows"), or a single "All clear · last file 19 Oct 09:00" line when empty (no void);
  **Recent files** (7) as a timeline list: file glyph (SD / MS tag), name, project, relative time, status chip, chevron;
  "All files" as a tertiary pill. Demo data moves to the user menu.
- **Fix (summary):** a **manifest**, not prose. Top: the file card (name, size, sheet count). Detected values as three
  editable cells in a title-block strip (Format · Log · Project, each with "Change" as a tertiary pill). Numbers:
  `To add 440` · `To change 0` · `To remove 0` at 28 / 600 (zeros muted); then two disclosure groups "Held for review 3"
  and "Skipped 22 · no Submittal Ref. No." each opening a compact table (Sheet · Row · Ref · Reason, 5 rows + Show all).
  File warnings become a de-duplicated list of short items with an info icon each. Primary "Import 440 submittals";
  Cancel tertiary.
- **Signature: the live scan.** On drop the panel shows the importer's real stages as they happen: the workbook's sheets
  appear as rows (opacity + 4 px rise, 60 ms apart) while a 1 px aqua scan line travels down the list (translateY,
  linear, one pass per sheet); each sheet resolves to "Used · 462 rows" or "Ignored · summary sheet"; then the three
  detected cells **flip in** (old placeholder moves up and out, value comes up from below, 220 ms, 80 ms apart) and the
  manifest numbers roll from 0. Stages come from the importer's progress events; the UI never adds artificial waiting:
  a stage shorter than 120 ms is batched with the next, the whole sequence adds at most 400 ms to a fast parse. On
  Import the same panel morphs into the result (container height via FLIP on a clip layer, content cross-fade 200 ms): a
  check draws (stroke 280 ms), "462 submittals imported into i125 Marina Heights", **Open register** primary, Open
  dashboard secondary, "Upload another file" tertiary; the × closes. On close the file card flies into the top of Recent
  files (shared element), which slides its rows down by FLIP.

#### Files + file detail
- **Tells:** a six-field filter form in its own card; the table overflows; every row repeats "19 Oct 2026, 09:00 UTC /
  Excel saved 19 Oct 2026, 09:00 UTC"; File detail is a nine-cell label / value grid, bullet notes, a Rows to review
  card showing disabled buttons and a table header above an empty state, and a one-row history table.
- **Fix (Files):** toolbar (Project, Log, Status, Filters for Uploaded by and dates). Default view **grouped by project
  and log**: a group header row "i125 Marina Heights · Material" (13 / 600) and its files as a **version stack**, newest
  on top; the In use file at full strength, Replaced / Undone files beneath indented 24 px with a 1 px vertical
  connector, like revisions. Toggle "Grouped | List" (segmented). Columns: `File` (name 14 / 500, format tag "Old format"
  only when old, source glyph SharePoint / upload) · `Status` chip · `Submittals` as deltas `+440 ·0 −0` (+ in approved ink, − in
  rejected ink, zeros muted, `Figure`) · `To review` (badge only when > 0) · `Uploaded` (relative, by whom) · chevron. Excel saved
  lives in the tooltip and the detail.
- **Fix (detail):** `TitleBlock` header (Project · Log · Format · Uploaded by · Uploaded at · Excel saved), file name as
  the H1 at 28 / 600, actions end: Undo import (secondary), More (…) menu holding Use this file again and Delete
  (danger item at the menu's end, separated). One surface with sections: **What this file did** (manifest numbers as in
  the upload summary); **Notes** (short items with icons); **Rows to review**: when 0, the whole section is one line with
  a check "No rows to review · every row was read"; otherwise the triage list (below); **History** as a vertical
  timeline (12 px nodes, 1 px line, "19 Oct 09:00 · Amira Admin uploaded · 440 added").
- **Signature: lifecycle track.** Under the title block a horizontal track of the file's life: `Uploaded → Read →
  In use → Replaced / Undone` with timestamps; the current node is lit (aqua ring, slate fill on light). Undo import, on
  confirm, moves the lit node to "Undone" (the light travels along the line, 420 ms `--ease-move`) and a toast offers
  "Open i125 Material file now in use" (the previous file). Same track, compact (dots only), as the Status cell's
  tooltip in the list.

#### Rows to review (`/import/review`, and the section in File detail)
- **Tells (source):** tabs To review / Accepted / Rejected, a select column, bulk buttons always visible and disabled,
  one row per problem with long sentences.
- **Fix:** a **triage queue grouped by what is missing**: group headers "Missing Date submitted · 18 rows", "Status text
  not recognised ('Apprvd') · 3 rows", each with Accept group / Reject group pills; rows show `MAR!34` (sheet!row as a
  13 / 500 tag), Ref, Rev, the missing field names as muted tags, and Accept / Reject icon pills at the row end.
  Bulk actions appear **only after a selection**, in a floating action bar at the bottom of the surface ("3 selected ·
  Accept · Reject · Clear", slides up 260 ms).
- **Signature: keyboard triage with deferred commit.** `j` / `k` move, `a` accepts, `r` rejects, `x` selects. A
  decided row collapses out of the list (height via grid-rows 220 ms, siblings FLIP up) and the tab counts roll; a toast
  "Accepted MAR!34 · Undo" stays 8 s. The request is sent **when the toast closes** (or immediately on leaving the page),
  so Undo never needs a server reversal.

#### Projects + project settings
- **Tells:** a plain table, each file cell with "In use" under the name, Pending as just another chip; settings as a
  stack of cards with the danger zone as one more card with a red border.
- **Fix (Projects):** pending projects pinned on top in a group "Waiting for approval" with Approve inline (secondary
  pill). Row: `Code` tag + name 14 / 600 · **log pair** glyph: two 20 px file slots "SD" and "MS" (filled slate = file in
  use, dashed outline = no file; tooltip with the file name) · `Submittals` · `To review` badge if > 0 · `Last import`
  relative · `Members` as up to 3 initials circles + "+n" · chevron. Row click → project page with the code and name
  morphing into its title block.
- **Fix (settings):** two columns: a sticky **section index** (3 columns: Details, Review rules, Status, Members, Files,
  Rows to review) with a sliding active pill driven by scroll position; content (9) as one surface with hairline-divided
  sections, no inner cards. Review days are number fields with the unit "days" inside the field end; the target field
  shows the project's current rate beside it ("Now 8.5%", from `packages/domain`). Each section saves inline: the Save
  pill morphs into a check and "Saved" for 1.6 s, no toast.
- **Signature: the danger zone separates.** After the last section, a 48 px gap and a 1 px dashed rule in C red ink with
  an 11 / 600 caps label "Danger zone" sitting on it; below, the zone is a **separate, solid, non-glass** surface (the one
  place without translucency, so it reads as a different material) and is not in the section index. "Delete project"
  opens the existing dialog; there, the Delete button is **armed by typing the code**: each correct character fills the
  button from the start by 1 / n (`scaleX` on a fill layer, 120 ms), a wrong character shakes nothing and simply stops
  the fill; when complete the label changes from "Type i150 to delete" to "Delete i150".

#### Lessons
- **Tells:** three identical cards in a 3-up grid (tag, date, bold title, 3-line excerpt, "by …", arrow corner), then
  void; pagination for three items.
- **Fix:** an **editorial list**, measure 720 px, start-aligned; a facet rail at the end (3 columns: projects with
  counts, disciplines) instead of a filter form. Year group headers (13 / 600 caps muted); each lesson a row: date column
  ("21 Sep", 13 / 500 muted, 64 px), project tag, title 17 / 600, then the **takeaway** line in 15 / 400 prefixed
  "Next time" (11 caps muted), author and date small. No excerpt of the description in the list.
- **Signature: read in place.** Clicking a lesson expands it inline (grid-rows 0fr → 1fr, 360 ms `--ease-move`) to the
  full description and recommendation, the others dim to 72 %; Esc collapses. "New lesson" opens the composer **in the
  list** at the top (the same row shape becoming fields), not a modal. Search highlights matches with a 2 px aqua
  underline mark.

#### Users
- **Tells:** a flat table where every row has the same three icon buttons and the same "Active" chip; a filler
  subtitle; void below.
- **Fix:** **grouped by role**, each group headed by the role and what it can do in one line (D31): "Technical Manager ·
  can correct log data · 1 user". Row: initials circle (slate on light, aqua on dark) · name 14 / 600 with e-mail muted
  beneath · projects as chips (max 3 + "+2") · last sign-in relative · status chip **only when not normal** (Disabled,
  Must change password) · one "…" menu (Edit, Reset password, Disable). Row click opens Edit in the drawer.
- **Signature: one-time password.** After create or reset, the generated password appears in a sealed field: glyphs
  resolve left to right from muted placeholders to the final characters (each 24 ms, total ≤ 400 ms), Copy morphs into
  a check, and a 1 px line under the field reads "Shown once · hidden when you close this". Reduced motion: shown at
  once.

#### Login
- **Tells:** the centred card on a rings background with logo above, generic subtitle and a full-width button: the
  default sign-in page.
- **Fix:** **split composition** at ≥ 1024: start 7 columns = brand field (rings anchored off-canvas at the bottom
  start, 1 px, the page's one graphic; the white or slate logo 120 px; one plain line at 28 / 300 "Submittals for every
  Innovo project, in one register"); end 5 columns = the form on content glass, top at 28 vh, not centred. Labels
  without asterisks (both fields are required; the error says so). Stacked at 360 (logo, form, no line).
- **Signature: the rings open the app.** On submit the Sign in button contracts into a 44 px circle and becomes a
  1.5 px progress arc (the background rings stay the page's one graphic and pulse outward once per second, opacity
  only); on success the circle's position is the origin
  of a View Transition whose new page is revealed by an expanding `clip-path: circle()` (560 ms `--ease-out-expo`), the
  dashboard entrance then runs. On error the circle returns to the button and the message appears in the reserved slot.
  Reduced motion: cross-fade.

### 14.4 Motion system v4
#### 14.4.1 Tokens (add to `tokens-motion.css` / `tokens.ts`; existing names stay as aliases)
| Token | Value | Use |
|---|---|---|
| `--ease-out-quart` | `cubic-bezier(0.25, 1, 0.5, 1)` (= `--ease-out`) | enter, hover, state |
| `--ease-out-expo` | `cubic-bezier(0.16, 1, 0.3, 1)` | numbers, chart draw, seal, reveals |
| `--ease-move` | `cubic-bezier(0.65, 0, 0.35, 1)` | things **already on screen** moving: FLIP, morphs, shared elements |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` (= `--ease-spring`) | drawers, sheets, toasts |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | elements leaving the viewport only |
| `--spring-settle` | `linear(0, 0.054, 0.1752, 0.3201, 0.4636, 0.5923, 0.7005, 0.7872, 0.8541, 0.9039, 0.9397, 0.9647, 0.9814, 0.9921, 0.9985, 1.0021, 1.0038, 1.0043, 1.0042, 1.0037, 1.0031, 1.0024, 1.0019, 1.0014, 1)` at **500 ms** | nav pill, segmented thumb, tab pill, section index pill: a damped spring (k 300, c 30, ζ 0.87, 0.4 % overshoot: settles, never bounces) |
| `--dur-press` / `--dur-release` | 90 / 160 ms | press scale 0.97 |
| `--dur-hover` | 140 ms in, 220 ms out | tints, glare, chevron nudge |
| `--dur-state` | 200 ms | colour, opacity, icon swaps |
| `--dur-move` | 320 ms | FLIP, morphs, shared elements |
| `--dur-enter` | 420 ms | page blocks |
| `--dur-count` | 800 ms | digits |
| `--dur-draw` | 700 ms | first chart view (lines 900) |
| `--dur-route-out` | 120 ms | old page fade |
Rule: exits are 60–75 % of entrances; nothing UI-facing is longer than 900 ms except the one seal ripple (600 ms after
a 360 ms stamp) and the login reveal (560 ms).

#### 14.4.2 Page entrance (D29, ≤ 600 ms, one conductor `PageEntrance` in the shell)
Order and distance decrease with depth: the header settles first and moves least; controls never move.
| t (ms) | Element | Motion |
|---|---|---|
| 0 | page title / title block cells | opacity 0 → 1, translateY 6 → 0, 280 ms quart; cells 30 ms apart |
| 60 | toolbar | opacity only, 200 ms (targets must not move under the pointer) |
| 100 | primary block (hero ledger, drop band, first surface) | opacity, translateY 10 → 0, 420 ms expo; digits start rolling at 160 |
| 160 + 40 × row | secondary surfaces **by grid row**, not per card; the end-side card of a row 30 ms after the start-side one | opacity, translateY 12 → 0, 420 ms expo; max 4 rows, later rows land with the 4th |
| card start + 120 | chart draw-in (§14.4.5) | |
| 100 | table rows 1–8 | opacity only, 16 ms apart; the rest at once |
Fast path: back / forward navigation and any return to a page within 30 s plays a 160 ms opacity fade only. Data
refetch, filter and theme change never replay the entrance. Below-the-fold surfaces keep the §10.1 one-time
`IntersectionObserver` reveal at threshold 0.2.

#### 14.4.3 Continuity (View Transitions)
- **Helper** `useViewTransition()` in `packages/ui`: runs `document.startViewTransition(update)` when the API exists,
  `data-perf != low` and no reduced motion; otherwise calls `update()` directly. Route changes: shell stream wraps client
  navigation (React `<ViewTransition>` if stable in the installed React 19.3, else the helper around `router.push` plus a
  promise that resolves when the new route has committed). The side panel and the canvas get `view-transition-name:
  none`-equivalents (they are outside the transitioning root, `main` is the root named `page`).
- **Route default:** `::view-transition-old(page)` opacity 1 → 0 in 120 ms; `::view-transition-new(page)` has no
  animation (the `PageEntrance` choreography runs instead). Never cross-fade two glass pages (double blur).
- **Shared elements** (name assigned to the source just before, to the target just after, removed at the end; one name
  per element, ≤ 4 per transition): `::view-transition-group(*)` 320 ms `--ease-move`.
  | From | To | Named elements |
  |---|---|---|
  | Register row | drawer header | `ref`, `status` (the drawer surface itself slides, not a VT group) |
  | KPI ledger column | Register page header count + toolbar chip | `kpi-value`, `kpi-chip` |
  | Files row | File detail H1 + lifecycle node | `file-name`, `file-status` |
  | Projects row | project title block | `project-code`, `project-name` |
  | Hub "Rows to review" count | Rows to review header count | `review-count` |
  | Upload panel file card | Recent files first row | `file-card` |
  | Login button | dashboard (clip-path circle reveal) | `page` with a custom `::view-transition-new(page)` |
  Back navigation reverses; if the source row is no longer in the DOM (filtered, paged, scrolled away) no name is set
  and the plain route default runs.
- **Fallback** (no API, low perf, reduced motion): drawer slides; routes run the entrance; shared items do nothing
  special; the selected row keeps the 20 % aqua tint so the user still sees where they came from.
- Text inside VT groups is a raster snapshot while it moves: keep groups small (text, chips), never a blurred surface.

#### 14.4.4 Numbers (`Figure`)
`<Figure value={number} format="percent|count|days|delta" precision={1} animate="roll|tween|none" />`, formatting by
`format.ts`, value always from `packages/domain`.
- **roll** (hero, ledgers, manifest): each digit is a 0–9 strip in a `0.62em` slot with `overflow: clip`, moved by
  `translateY(-n × 1em)`; on change every strip travels to its new digit in 800 ms expo, strips start 30 ms apart from
  the most significant digit; a strip whose digit is unchanged does not move. Digit count grows: the new leading slot
  fades in (160 ms) at its final position. Separators (`.`, `,`, `%`) are static glyphs. First paint rolls from 0;
  later changes roll from the previous value.
- **tween** (table cells, secondary lines, chart labels): rAF tween of the number, 500 ms expo, rounded to the display
  precision on each frame, rendered in the same digit slots so widths never jitter.
- Last frame is exactly the formatted API value (unit test). `aria-live` is off during the animation; the accessible
  name holds the final value from the start. Reduced motion or `data-perf=low`: `none`.

#### 14.4.5 Charts (enter / update / exit)
- **Stacked percent bars** (custom HTML, `percent-bar-row`): each segment is a 100 %-wide element positioned with
  `transform: translateX(start%) scaleX(width)` and `transform-origin: left`; letters live in a separate non-scaled
  layer positioned at segment centres (so they never stretch). Enter: the whole bar scales 0 → 1 from the start in
  700 ms expo, rows 24 ms apart (cap 240), letters fade in at 70 % progress. Update: every segment tweens translate and
  scale together in 360 ms `--ease-move`; letters move with their centre and cross-fade if a segment becomes too narrow.
  Exit: a row leaving collapses (scaleY to 0 + fade 200 ms), rows below FLIP up 320 ms; a new row grows in height via
  grid-rows 260 ms then its bar enters.
- **Donut:** arcs are paths whose start / end angles tween (not dashoffset) in 420 ms `--ease-move` on update; first
  view sweeps from 12 o'clock 800 ms expo; the centre total rolls.
- **Lines** (cumulative approval, sparkline): stroke draws 900 ms `--ease-move`; each marker pops (scale 0.6 → 1 +
  fade, 160 ms) when the line reaches it (delay = x share × 900); on update the path morphs point by point (same point
  count) 360 ms.
- **Recharts bars** (Progress): `animationDuration 700`, `animationEasing ease-out` on first view only; updates via
  the key-stable data path at 360 ms; the selected-month band slides with `--spring-settle`.
- **Hover:** other marks dim to 40 % in 120 ms (status lens uses 24 %); the tooltip follows the pointer with a 60 ms
  lag (lerp 0.25 per frame), flips side at the plot edge.
- While a filter is fetching, the previous render stays at 60 % (§3.5); the morph starts when the data arrives.

#### 14.4.6 Micro-interactions by component class
| Class | Hover | Press | Focus-visible |
|---|---|---|---|
| **Primary CTA** (one per view: Upload Excel, New lesson, New user, Import n, Sign in) | magnetic on fine pointers: button follows the pointer up to 3 px x / 2 px y, label a further 1 px (parallax), 200 ms quart; the sheen of §12.5 enters **from the side the pointer entered** (500 ms, once per hover) | scale 0.97 in 90 ms, release 160 ms; magnet snaps back with `--spring-settle` | ring lands: a `::after` ring from 6 px spread at 0 opacity to 2 px at 1 in 160 ms |
| Secondary / tertiary pills | fill +6 % (140 / 220 ms); trailing chevron or arrow nudges 2 px in its direction | scale 0.97 + fill +10 % | same ring landing |
| Icon buttons | a `::before` circle grows 0.9 → 1 with the tint; icon still | scale 0.94 | ring landing |
| Table rows | tint in 100 ms, **out 220 ms** (no flicker while moving down rows); teal indicator scaleY 0 → 1 from centre 160 ms; chevron nudge 2 px | row tint +4 % | inset ring, no landing |
| Chips (filter) | × circle tint | chip scale 0.96 | ring |
| Nav items, tabs, segmented, section index | label colour 140 ms; the **one** pill element moves with `--spring-settle` 500 ms | — | ring |
| Checkbox | edge darkens | box scale 0.92 | ring; tick draws (stroke 180 ms), indeterminate bar scaleX |
| Cards (clickable) | lift 2 px + shadow-2 cross-fade + arrow nudges (1, −1) px | scale 0.985 | ring around the card |
Touch devices: no magnet, no glare, no lift; press states only.
**Skeletons** match the final layout exactly: hero skeleton = ledger with digit-slot blocks; chart skeleton = real axes
and gridlines with ghost marks at 12 %; table skeleton = real header + 8 rows with cell widths from the column config.
Shown only after 200 ms, then kept at least 300 ms (no flash), shimmer band every 1600 ms; cross-fade to content 200 ms.

#### 14.4.7 Overlays: toasts, dialogs, drawers, popovers
- **Toasts** only for background outcomes and undo (never "Saved" for an inline save, never errors of a form). Enter
  from the bottom end: translateY(100% + 16 px) → 0, 420 ms `--ease-drawer`; **stack** of max 3: older toasts scale
  0.96 and move up 8 px each, expand into a list on hover or focus; timer 6 s (undo toasts 8 s) shown as a 1 px hairline
  shrinking by scaleX, paused on hover, focus and hidden tab; swipe to dismiss on touch (distance > 40 % or velocity
  > 0.11 px/ms); exit translateX(100%) + fade 200 ms `--ease-exit`.
- **Dialogs**: origin-aware: `transform-origin` at the trigger's centre; scale 0.96 → 1 in 240 ms quart, **opacity
  0 → 1 in 120 ms** (faster than the scale, so the panel is opaque before content is readable: fixes the bleed-through
  of `2-drop-zone.png`); scrim 200 ms; exit scale 0.98 + fade 160 ms. Content height changes inside a dialog (summary →
  result) animate a clip layer by FLIP, never `height`.
- **Drawers**: 380 ms `--ease-drawer` in, 240 ms `--ease-exit` out; bottom sheet at < 768 with a drag handle: follows
  the finger 1:1, beyond the top edge with 0.3 resistance, release closes when velocity > 0.4 px/ms or drag > 30 %.
- **Popovers / menus / Key**: scale 0.96 + translateY 4 px from the anchor side, 180 ms in / 120 ms out; a menu's
  highlighted item is one sliding element (translateY 120 ms quart), not per-item backgrounds.

#### 14.4.8 Scroll-linked details
- **Compact header**: a 1 px sentinel after the page header; when it leaves the viewport the sticky toolbar shows a
  compact title (16 / 600, opacity + translateY 4 → 0, 200 ms) at its start and gains its glass shadow. The large title
  is never scaled (crispness rule §12.8). Implement with `IntersectionObserver`; `animation-timeline: view()` is allowed
  only as enhancement.
- **Table header shadow**: the sticky header gets `0 8px 16px -12px` shadow and the hairline at 14 % only once rows
  are under it (sentinel), 160 ms fade.
- **Horizontal overflow**: tables that must scroll sideways (360 px) show 24 px fade masks at the overflowing edges.
- **Section index** (project settings): active section by the topmost section past 30 % of the viewport; pill moves
  with `--spring-settle`.
No parallax, no scroll-jacking, no scroll-triggered replays.

#### 14.4.9 Performance and reduced motion
- Only `transform`, `opacity`, `clip-path` (grid-rows for the expanding rows and Filters panel, `contain: layout paint`).
  Max 2 VT shared groups moving at once plus the page; no blurred surface inside a VT snapshot.
- `data-perf=low` (§12.8 guard): no magnet, no VT shared elements, digits `tween` → `none`, no chart stagger, no scan
  line, toasts without stack scaling.
- **Reduced motion (amends §10.1 and §12.4):** nothing changes position or size. What remains: opacity cross-fades of
  at most 150 ms for appearing overlays, toasts and route changes; colour and tint changes on hover and press; focus
  rings (instant); the status lens dimming (opacity, it carries meaning). Numbers, charts, seals, scans and tracks show
  their final state at once.

### 14.5 UX details
- **Empty states**: never a centred icon inside an empty table. Pattern: start-aligned in the content column, rings
  cropped at the surface's top-end corner (160 px, slate 10 %; aqua 12 % dark; omitted when another rings graphic is on
  screen), a 17 / 600 sentence of what is empty and why, one primary and at most one secondary action:
  | Where | Text | Actions |
  |---|---|---|
  | Register, filters match nothing | "No submittals match these filters" + the active chips | Clear filters · Show all 24 |
  | Register, project has no log | "Palm Court has no Shop Drawings log yet" | Upload Excel (admins) / "An administrator uploads the log" |
  | Rows to review, none | one line with a check (§14.3) | — |
  | Progress, no month closed | "No month closed yet · October is live" | Close September (admins) |
  | Lessons, none | the inline composer is open with "Write the first lesson for Palm Court" | Save |
  | Issues, none | "No open issues on Palm Court" | Add an issue |
  | Files, filter none | "No files match" | Clear filters |
- **Inline validation**: on blur, then on every change once an error showed; messages in the reserved slot (§10.2).
  E-mail field: typing a name auto-suggests the `@innovogroup.com` suffix as ghost text, Tab accepts (domain from
  `ALLOWED_EMAIL_DOMAIN`, via config, not a constant). Reason fields (TM corrections, re-close) show a character count
  from 80 % of the limit. Review days: integers 1–90, invalid entries keep the last valid value and say why.
- **Optimistic with undo instead of confirm** (reversible actions only):
  | Optimistic + undo toast | Keeps a confirm dialog (says exactly what happens) |
  |---|---|
  | Accept / reject review rows (deferred commit, §14.3) · remove filter chip / Clear all (the Clear pill becomes "Undo" for 6 s) · Archive / Activate project · enable user · delete own comment | Undo import · Use this file again · Delete file · Delete project (type to arm) · Close and re-close month · Reset password · Disable user (they are signed out at once; not offered on your own row) · the import itself (the summary is the confirmation) · TM correction (form with reason) |
- **Keyboard** (`useShortcut`, ignored while typing in a field; shown as `kbd` hints in tooltips and in the palette;
  Windows labels show Ctrl): `Ctrl/⌘ K` palette · `/` focus the page search (or open the palette when the page has none)
  · `?` shortcut sheet · `g d` dashboard, `g p` progress, `g r` register, `g s` subcontractors, `g i` issues, `g l`
  lessons, `g u` import, `g f` files, `g o` projects, `g a` users (role-gated) · in tables `j` / `k` move, `Enter` opens,
  `x` selects, `→` expands the revision ribbon · in the drawer `[` / `]` previous / next submittal, `Esc` closes.
- **Command palette** (`Ctrl/⌘ K`): overlay glass, 640 px at 20 vh, 52 px input, 44 px rows, one sliding highlight;
  open scale 0.98 + fade 160 ms. Groups: Jump to (pages), Projects (code + name; Enter → project dashboard; Tab shows
  Register, Progress, Settings), Submittals (a ref fragment like "ARC-0023" matches across the user's projects, row shows
  status chip and project; server search through `shared/api`, debounced 120 ms), Files, Actions (Upload Excel, Close
  month, New lesson, Switch theme). **Domain tokens**: typing a known project code or a status letter turns it into a
  chip in the input ("i128" "C"), so "i128 C facade" means C-coded submittals in i128 matching "facade". Empty input lists
  the last 5 opened items.
- **Contextual help**: every KPI label has a "How is this counted?" info button opening a popover with the rule in
  plain words from docs/05 (e.g. "Approved = A + B, out of all latest revisions including not submitted and E") and a button
  "Open these in the register". One-time hints are inline lines with a × (stored per user in `localStorage`), never coach
  marks: Import "Drop a file anywhere on this page", Register "Press / to search", Files "Grouped by project · switch to
  List".

### 14.6 Build list per owner (P1 must, P2 should)
**designer (packages/ui)**
- P1 Motion tokens of §14.4.1 + `motion.md` update; `format.ts` (§14.2) with tests; `Figure` (roll / tween / none,
  digit slots, exact last frame).
- P1 `useViewTransition` + VT CSS (route default, shared-element group timing, fallback); `PageEntrance` primitives
  (`data-entrance-step`) that shell stream's conductor drives.
- P1 Overlay physics v4: `Toast` (stack, undo action, timer hairline, swipe), `Modal` (origin-aware, fast opacity,
  FLIP clip for content changes, bleed-through fix), `Drawer` (drag sheet), popover / menu sliding highlight.
- P1 Micro-interactions: focus-ring landing (all controls), `Button magnetic` + directional sheen (primary only), row
  hover timings, chevron / arrow nudges, icon button `::before` circle.
- P1 `DataTable` v4: sticky header shadow sentinel, FLIP re-sort, `renderExpansion` inline row, selection action bar,
  group header rows, zeros muted.
- P1 Chart motion v4 (§14.4.5): segment transform layer + letter layer, donut angle tween, line draw with markers,
  target cut in `BarChart`; `useStatusLens` context consumed by every chart; drop per-chart legend rows.
- P1 `TitleBlock`, `RevisionRibbon`, `LifecycleTrack`, `EmptyState` v4, `Skeleton` layouts (ledger, chart, table),
  `KpiLedger` (asymmetric hero + light variant, replaces equal `KpiHero` / `SummaryTiles` rows).
- P1 `CommandPalette` (presentational: input with token chips, groups, sliding highlight, keyboard) + `useShortcut` +
  `Kbd`.
- P2 `SealStamp`, `TypeToArm` button, `SectionIndex` (scrollspy pill), `OneTimeSecret`, scan-list primitive
  (`ScanList`); Poppins `tnum` check and subset (§14.2 b).
**dashboard stream (dashboard, progress, lessons)**
- P1 Dashboard: `KpiLedger` with Approved leading + sparkline, Overdue with saved time; grid R1–R4 (§14.3); By log
  folded into Status split; header legends; status lens wiring (pin → filter chip FLIP); morph on filter.
- P1 Project dashboard: `TitleBlock` (code, name, review days, target, saved times from data); grid; target cut on
  Rejection.
- P1 Progress: month axis as selector with selected band, light ledger with "–" columns, banner as header line,
  table behind the toggle, Compare popover.
- P1 Lessons: editorial list + facet rail + read-in-place expansion.
- P2 Month seal moment; Lessons inline composer and search highlight; "How is this counted?" popovers on ledgers.
**register stream (register, subcontractors, issues, users, shared/filters)**
- P1 Shared toolbar one row (Search inline with `/` hint) on Register, Subcontractors, Issues; Register columns of
  §14.3 with no horizontal scroll at 1440.
- P1 Register drawer v4 (header, review track, grouped fields, "Not filled" line, prev / next) + row → drawer shared
  elements + revision ribbon (inline and in the Revisions tab); table and drawer keyboard keys.
- P1 Subcontractors league table (rank column, distribution bar, default sort, re-rank FLIP, row → register chip morph).
- P1 Users grouped by role with role lines, single row menu, status only when not normal.
- P2 One-time password reveal; optimistic disable / enable user with undo; Issues empty states and table v4; KPI
  column → register count morph (with dashboard stream).
**shell stream (shell, login, import, files, projects)**
- P1 Route transitions (`useViewTransition` around navigation), `PageEntrance` conductor with the back-nav fast path,
  compact sticky header, "Demo mode" line moved to the side panel foot.
- P1 Global shortcuts and the command palette data (pages, projects, files, actions; submittal search via
  `shared/api`), `?` sheet.
- P1 Import hub re-layout (status line, page-wide drop band, attention list, recent files timeline); upload live scan
  from importer stages, manifest summary, result morph.
- P1 Files grouped version stacks + columns + no overflow at 1440; File detail (title block, manifest, lifecycle track,
  zero-review line, history timeline, More menu); Rows to review triage (groups, action bar, keys, deferred commit).
- P1 Projects page (pending group, log-pair glyph, members) and project settings layout (section index, one surface,
  inline save, separated solid danger zone).
- P1 Login split composition.
- P2 Login rings reveal; type-to-arm delete; file card flies into Recent files; one-time hints; e-mail domain ghost
  suffix (with register stream for the Users form).

### 14.7 Acceptance (1x, light and dark, then 360)
No page shows two blocks of the same shape and weight side by side unless they are the same kind of thing; no filler
subtitle; no chart legend row; no "0 of 0" tile; no centred empty state inside a table; every animated number stays
the same width while it changes; every list → detail move keeps its object on screen (shared element or the selected
tint); reduced motion leaves only fades ≤ 150 ms and colour; ≥ 55 fps on the dashboard during entrance, lens and filter
morph; no horizontal scroll at 1440 (panel expanded or collapsed) or at 360; the Option A tokens are byte-identical to
§13.
