# Components guide (for screen builders)

Import everything from `@innovo/ui`. Storybook shows each one live: `pnpm storybook` then open http://localhost:6006 (use the Theme toolbar for dark).
Static build: `pnpm --filter @innovo/ui build-storybook` writes `packages/ui/storybook-static`.
Rules that apply everywhere: components are controlled by props, take project data (status descriptors, columns) instead of hard-coded codes, never recompute KPIs, and use logical CSS only. Wrap the app once in `<ToastProvider>`.
UX v2 ("Lightbox", `docs/design/v2-direction.md`): letters only in legends, chips and tiles; one status palette (`tokens.md`); hero glass only on the dashboard hero; side navigation instead of the top tab bar.

## Forms
- `Button` props: `variant` primary | secondary | ghost | danger, `size` sm | md, `icon`, `loading`, `fullWidth`. Always `type="button"` unless you pass `type="submit"`.
- `Input`, `Select`, `DatePicker`: all need `label` (use `hideLabel` for table filters), optional `hint`, `error`, `required`, `wrapperClassName`. `Input` adds `icon`. `Select` takes `options: {value,label,disabled?}[]` and `placeholder` (adds an empty option). `DatePicker` value is an ISO `yyyy-mm-dd` string and `onChange(value: string)`.
- `Textarea`: same field props as `Input` plus native textarea props. `value: string` is required and `onChange` is the native change event. With `maxLength` a `n / max` counter shows.
- `CheckboxGroup legend options value onChange hint error required disabled columns(1-4, default 3)`: native fieldset of checkboxes. Collapses to 1 column at 360px.
- `MultiPick label options(value,label,hint?,chip?) value onChange placeholder noneText hint error disabled`: pick several from a long list (projects, people). A Combobox to add (the list stays open), the chosen ones below as chips with a remove button. Use it instead of `CheckboxGroup` when the list can grow past about 10.
- `Field` is the wrapper for building another control (render prop gives id and aria props).

## Filters (v2)
- `FilterBar primary panel count chips onRemoveChip onClearAll open onOpenChange label sticky`: one row above the content it scopes. `primary` = the always-visible controls (Project select, Log segmented control, Date range). `panel` = everything else; it opens inline under the bar from the "Filters (n)" button (`aria-expanded`, `aria-controls`, no modal). `count` is the number of active filters behind the disclosure. `chips` (`{id,label,value}[]`) render as removable chips with "Clear all". `sticky` (default) sticks under the page header with `bg-page/90` and a 12 px backdrop blur, the one place blur is allowed. At 360 px the primary controls wrap to full-width rows.
- Lower level, also exported: `FilterChips chips onRemove onClearAll clearAllLabel`, `FilterToggle count open onToggle panelId label`.
- The bar holds no filter logic: the app owns the values and builds `chips` and `count`.

## Status and tiles
- `StatusChip code description size tooltip`: round letter chip (11 px, 600). Shows the **letter only** (`A`, `B`, `C`, `D`, `E`, `UR`, `NS`, `TR`, or a bucket `A·B` `C·D` `E·TR`); `description` (project data from the API) is the `title`, the accessible name (`"B, Approved as noted"`) and, with `tooltip`, a hover and keyboard-focus tooltip (Esc closes). Fill, ink and edge ring come from the status map; `TR` is an outline chip; a code outside the palette renders a grey `?` chip, warns once in the console and never gets a fallback colour. Use `tooltip` in legends and tiles, leave it off in dense table cells.
- `statusColor[code]` (`{mark, ink, edge, tint}` CSS variables), `statusKeyOf(code)`, `statusColorOf(code)`, `bucketCodes`, `bucketStatus`, `statusPalette` (hex per theme), `statusCodes`: the ONE status to colour map. Never pick a status colour by hand.
- `Badge status={{ code, label, tone }}`: a known letter takes tint and edge from the status map; other codes fall back to the tone (`approved | rejected | underReview | notSubmitted | information | terminated | neutral`). `display` full | label | code. Icon + text always, so colour is never the only signal. Build the descriptor from the project's code list; example values are only in `src/stories/fixtures.ts`.
- `Card title description actions headingLevel flush lift`: 16 px radius, hairline, ambient shadow, no sheen. `lift` (default off) is for clickable cards.
- `Tabs items=[{id,label,count?,disabled?,panel}] label value defaultValue onValueChange`.
- `Tooltip content placement("top"|"end") delay disabled className`: hover and focus tooltip rendered in a portal (never clipped), Esc closes. The wrapper is `inline-flex` unless you pass `className`.

### KpiTile
Two variants, two shapes:
```tsx
<PageHero title="Dashboard" subtitle="...">           // the slate tray, one sweep per session
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
    <Reveal className="h-full" index={0} step={40}>   // hero tiles land with a 40 ms stagger
      <KpiTile variant="hero" label="Total" value="1,695" split={[{label:'SD',value:1200},{label:'MS',value:495}]} />
    </Reveal>
    <Reveal className="h-full" index={1} step={40}>
      <KpiTile variant="hero" label="Approved" codes={[{code:'A',description:'Approved'},{code:'B',description:'Approved as noted'}]}
               rate={0.712} count={1207} base={1695} meter="A" onClick={goToRegister} />
    </Reveal>
    <Reveal className="h-full" index={4} step={40}>
      <KpiTile variant="hero" label="Overdue" rate={0.043} count={12} base={280} meter="aqua"
               caption="Excel saved 19 Oct 2026, 09:00" captionIcon="clock" />
    </Reveal>
  </div>
</PageHero>
```
- `variant="hero"`: glass plate for the dark panel (top highlight, static sheen, pointer-following aqua glare, 2 px lift when clickable). `variant="default"` (default): plain card tile for summary strips on light pages (Subcontractors, month detail). The v1 coloured side stripe is gone.
- Count tile: `value="1,695"` (Total stays a number), optional `countUp={{ to, format }}`, optional `split` (two-part bar: counts from the API, proportions are geometry).
- Summary tile: `rate={0.625} count={25} base={40}` shows `62.5 %` large (the `%` small and quiet) and `25 of 40` below; `rate={null}` shows `–` and no meter. The figure counts up from its previous value to the API value (700 ms; from 0 on first paint); the last frame is exactly `formatRate(rate)`.
- `codes` = the letters the tile counts, shown as chips next to the label (Approved: A B; Revise / rejected: C D; Under review: UR). Without `codes`, `tone` adds a small icon.
- `meter` (summary tile only): `'A' | 'B' | 'C' | 'D' | 'E' | 'UR' | 'NS' | 'TR' | 'aqua'` draws the rate as a 4 px bar on the bottom edge; aqua for the non-status rates (Overdue, Late vs plan).
- `caption` + `captionIcon` give the context line ("Target 10 %", "Excel saved ..." with a clock). The label is one line and truncates; the full text is its `title`. Figures are 40 px, 28 px under 400 px.
- `onClick` makes the whole tile a button (`data-interactive`). `valueTestId` marks the figure for e2e (its text content is e.g. `62.5 %`).
- Tiles are `h-full`: put them in a grid whose cell wrappers are also `h-full` (see `Reveal className="h-full"`).
- `PageHero title subtitle actions sweep`: slate panel (`rounded-2xl`, 8 px tray around the tiles), aqua glow behind the page's one graphic, one light sweep per session. Slate in both themes. Do not also place an EmptyState graphic on the same page.

## DataTable
```tsx
<DataTable
  caption="Submittal register"            // required accessible name
  columns={[{ id: 'reference', header: 'Reference', sortable: true, cell: (r) => r.reference }]}
  rows={page.items}  getRowId={(r) => r.id}
  sort={sort} onSortChange={setSort}      // SortState | null; cycle asc, desc, none; you map columnId to the API sort field
  pagination={{ page, pageSize, total, onPageChange, onPageSizeChange }}   // 1-based, server total
  onRowClick={openDrawer} selectedRowId={openId}   // rows get tabIndex 0, Enter / Space activate
  toolbar={<>filters</>}  loading={isPending}  empty={<EmptyState .../>}
  fillViewport                            // main list of a page: scroll area ends inside the window
  maxHeightClass="max-h-80"               // alternative for secondary tables: fixed cap
/>
```
Sorting and paging are controlled (the mock API and backend do them). Set `className` widths on columns (`min-w-48`) to control them.

Scrolling rules:
- The table scrolls inside itself, both ways, with a sticky header. `fillViewport` caps the scroll area at window height minus its top, page padding/footer and the pagination bar (never below 320px), re-measured on resize, so the horizontal scrollbar is on screen without scrolling the page. Use it for the main list of a page, once per page. Do not combine it with `maxHeightClass`.
- Cells and headers are single-line by default (compact rows). Give long text columns `wrap: true` and a max width in `className` (`max-w-80`); keep references, dates, status and numbers unwrapped.
- Rows keep the same look everywhere (Register, Issues, Subcontractors): toolbar with search and filters, sortable headers, pagination, `fillViewport`.

## Navigation (v2)
```tsx
<Sidebar collapsed={collapsed} onCollapsedChange={persist}           // the app persists it (cookie innovo.nav)
         logo={<WhiteLogo />} footer={<><SidebarButton icon="theme" label="Dark theme" onClick={toggleTheme} /><UserMenu /></>}>
  <SidebarSection label="Overview">
    <SidebarItem href="/dashboard" icon="dashboard" label="Dashboard" current={path === '/dashboard'} linkComponent={NextLink} />
  </SidebarSection>
</Sidebar>
```
- Rail: 248 px expanded / 72 px collapsed (`--nav-w-*`), slate in both themes, `h-full` (give it a full-height parent, e.g. `sticky top-0 h-dvh`). The logo shows only when expanded (its 80 px minimum does not fit the rail). The width is set by the component; the background opens with clip-path, labels fade and slide.
- `SidebarItem href icon label current linkComponent`: 44 px target, 20 px icon (1.5 px stroke), active = aqua pill with white semibold label and `aria-current="page"` (no side stripe). Collapsed: label stays in the accessible name, tooltip opens at the inline end on hover and focus.
- `SidebarSection label`: a labelled group; becomes a thin divider in the rail. `SidebarButton icon label onClick pressed` is an item-styled button for the footer. `useSidebar()` returns `{ collapsed, setCollapsed, navId, onNavigate }` so the footer can hide a name when collapsed.
- Built-in collapse toggle (`SidebarToggle`, `aria-expanded`, `aria-controls`, named "Collapse navigation" / "Expand navigation"; `toggleLabels` overrides the text) and the `[` shortcut (ignored while typing in a field).
- `variant="drawer" open onClose` (phones): the same content in a 300 px (max 85 vw) dark `Drawer side="start"`; focus trap, Esc, scrim click, scroll lock, focus returns to the menu button; closes on link click. `overlay` (tablets): the expanded rail floats over the content with a shadow and collapses on Esc and on navigation.
- Icons for navigation (`IconName`): `dashboard progress register import issues subcontractors users user theme menu chevrons-left chevrons-right filter table chart`.

## Overlays and feedback
- `Modal open onClose title description footer size` and `Drawer` (same props). `Drawer side="end"` (default) docks to the inline end for record details; `side="start"` is the navigation drawer (use `surface="dark"`). Focus trap, Esc, scrim click, scroll lock, focus returns to the trigger. Render them always and drive `open`.
  - `closeOnScrim` (default `true`) and `closeOnEsc` (default `true`) can be turned off (Modal and Drawer). The X button always closes.
- `useToast().show({ tone: 'success' | 'error' | 'info', title, description?, duration? })`; errors use `role="alert"`.
- `EmptyState title description action graphic` (circle graphic shows once per page; a second one drops it), `ErrorState message details onRetry`, `Skeleton`, `Spinner`.

## Charts (v2)
All take `title` and `description` (read by screen readers). Each has a header toolbar with an icon switch "Show as table" / "Show as chart" (`aria-pressed`) that swaps the graphic for the same numbers, plus loading, empty and `refetching` states (previous render stays at 60 % opacity). The table twin lists **code and description**. Do not import recharts in screens; `ChartContainer` is the frame for custom charts.

Colour keys (`ChartColorKey`): the status letters `A B C D E UR NS TR` (one colour each, from the status map), the old tone names `approved rejected underReview notSubmitted information terminated` (now aliases of A, C, UR, NS, E, TR), and non-status keys `shopDrawings material steel ocean teal periwinkle sand sky cream`. Helpers: `chartColor`, `chartInk`, `chartEdge`, `chartKeyOf(code)` (letters and buckets). There is no fallback colour: use `StatusChip`'s `?` state for unknown codes.

Series and slices carry letters-only metadata: `ChartSeries { key, label, color, code?, description?, countKey? }`, `DonutSlice { label, value, color, code?, description?, share? }`. With `code` the legend and segments show the letter, the description goes to the tooltip, the accessible name and the table. Colour follows the status, so a filter that removes a status never recolours the others.

- `DonutChart data centre shareFormatter valueFormatter hideList`: ring with 2 px gaps, letters outside arcs of 18 degrees or more, hover dims other arcs and shows the slice in the centre, letter list beside the ring (percent first from `share`, count second; below the ring in a narrow card), ring sweeps in on first paint only.
- `PercentBarChart data series categoryKey categoryLabel totalKey totalLabel sort limit unassignedLabel target valueFormatter`: 100 % stacked horizontal bars. Pass **every bucket** as a series so bars total 100 %. Fixed label column (176 / 120 px, label above the bar under 640 px), one line with ellipsis (full text in tooltip and table), count at the bar end, letters inside segments only when at least 28 px wide, hairline gridlines at 0/25/50/75/100 %, 2 px gaps, 4 px ends. `sort`: `'given'` (default, template code order for ordinal categories), `'total'` (largest first), `{ key }` (largest share of a series first); `unassignedLabel` ("Unassigned", `?`) is always last. `limit` (12) rows, then "Show all (n)" expands in place. Hover or focus a bar: tooltip with chip, description, count and percent of the bar; hovering a segment dims the others. `series[].countKey` names the row key holding that segment's count.
- `BarChart data series stacked horizontal target emphasis sort limit endLabels valueFormatter`: grouped or stacked bars. `emphasis={{ above: 'C', below: 'steel' }}` + `target` is the rejection form (bars above the target in C, the rest in steel, one dashed 1.5 px target line labelled at its end). `sort="value"` orders by the first series, descending. `endLabels` prints the value at the bar end. Horizontal charts show 12 rows then "Show all (n)".
- `LineChart data series target yDomain valueFormatter`.
- `ProgressChart data bars line countFormatter rateFormatter`: **two stacked panels on one month axis** (counts on top as grouped bars, cumulative approval % below as one 0 to 100 % line labelled at its last point); replaces the dual-axis chart. Same props as before. `null` is a gap and `–` in the table.
- Rejection vs target: `target={{ value: 10, label: 'Target 10%' }}`; take the number from project settings, not a literal.
- Anatomy rules (all built in): bars 20 px (16 on phones), solid hairline grid only (never dashed), no axis line except the baseline, ticks 12 px muted, target line is the only dashed line, legend is always one row of chips under the title, marks 2 px surface gap.

## Testing in features
`@testing-library/react` works with these components; the ones with portals (Modal, Drawer, Toast, Tooltip) render into `document.body`. Chart segment letters need a measured width, so they are absent in jsdom; assert on the accessible names (`"Architecture: A·B 62.5 %, UR 20.0 %, ..."`) and the table twin instead.

## Unified-template additions
- Status tones: `approved` (A, B), `rejected` (C, D), `underReview` (UR), `notSubmitted` (NS, dashed border, circle icon), `information` (E), `terminated` (TR), `neutral`. Each has its own icon. The code to tone mapping is project data, never in the UI.
- Markers (all icon + text): `RevisionBadge state="L"|"S"|"X"`, `SourceTag` ("Legacy"), `CorrectedBadge fields?`, `MonthStateTag state={{kind:'live'}|{kind:'notClosed'}|{kind:'closed',version}}`, `CalculatedMarker`. `Tag` is the base. Default English words can be overridden with `label`.
- Formatters: `formatRate` ("62.5%" since v4, `null` gives "–"), `formatCountOf` ("25 of 40"), `formatCount`.

## v4 craft (section 14 of `v2-direction.md`; exported from `packages/ui/src/v4.ts`)
| Piece | API | Notes |
|---|---|---|
| Formats | `formatPercent` "56.3%" · `formatAxisPercent` "25%" · `formatCount` "1,240" · `formatDelta` "+440 / −3" · `formatDays` "12 d" · `formatDate` "19 Oct 2026" · `formatShortDate` "25 May" · `formatDateTime` "19 Oct 2026 · 09:00" · `formatRelative` "31 d ago" · `formatTimeZone` | no thin spaces (not in the font subset); U+2212 minus, U+00B7 dot, U+00A0 before units. Values come from `packages/domain` |
| `Figure` | `value format="percent\|count\|days\|delta" precision animate="roll\|tween\|none" unitClassName mutedZero` | fixed 0.62em digit slots; DOM text is always one copy of the final value |
| `CountOf` | `value base` | "71 of 126", numbers 500, "of" muted |
| `PageEntrance` / `entranceStep` | `routeKey mode?` / `entranceStep(step, { index, row, col })` | shell conductor + block markers (motion.md v4) |
| `useViewTransition` / `runViewTransition` | `run(update, { from, to })` | shared names `ref status kpi-value kpi-chip file-name file-status project-code project-name review-count file-card`; `main.ui-vt-page` |
| `StatusLensProvider` / `useStatusLens` / `useLensTrigger` / `inLens` | `pinned? onPinChange?` | every chart dims other statuses to 24 % |
| `useFlip` | `useFlip(ref, { staggerPerPx })` + `data-flip-key` on children | transform-only FLIP, layout offsets |
| `Toast` | `show({ title, action: { label, onClick }, onClose(reason) })` | stack of 3, timer hairline, swipe; undo 8 s |
| `Modal` / `Drawer` | unchanged API | trigger-origin scale, opacity in 120 ms, exit, clip FLIP on height change, bottom sheet + drag under 768 px |
| `Button magnetic` | primary only | pointer follow 3 / 2 px, directional sheen, spring snap-back |
| `DataTable` | `layout="fixed" minTableWidth flip reRank renderExpansion expandedRowIds onExpandedChange groupBy`; Column `width truncate clamp cellTitle hideBelow muteZero` | header shadow once rows are under it; never cuts the last column |
| `ChartContainer` | `legendPlacement="header"` (default) `skeleton` | legend once in the header end; ghost-mark skeleton |
| `TitleBlock` | `overline code title cells actions` | ruled strip; one row from 1100 px |
| `RevisionRibbon` | `revisions label orientation` | `R0 ● C 21 d ── R1 ● B 9 d`, latest ringed |
| `LifecycleTrack` | `nodes current label compact` | lit node, light travels 420 ms |
| `EmptyState` v4 / `EmptyLine` | `title description action secondaryAction children graphic align` | start-aligned, rings cropped top-end |
| Skeletons | `useLoadingGate(loading)`, `LedgerSkeleton`, `ChartSkeleton kind` | after 200 ms, at least 300 ms |

### v4 round 2 (D39)
| Piece | API | Notes |
|---|---|---|
| `CommandPalette` | `open onOpenChange groups items recent? vocabulary? onSelect onSearch? loading? shortcut?` | dialog + combobox + grouped listbox, one sliding highlight; Ctrl/⌘ K built in (`shortcut={false}` to opt out). Items: `id group label detail? keywords? icon? trailing? shortcut? facets? actions? disabled?`. Groups: `id label showWhenEmpty? prefiltered? limit?` (server results: `prefiltered`). `vocabulary` turns complete words into chips (project codes case-insensitive, status letters `caseSensitive`); a chip keeps only items whose `facets[kind]` matches. `onSearch(query, tokens)` is debounced 120 ms. Keys: arrows move, Enter opens, Tab lists `actions`, Backspace on empty removes a chip / leaves the actions, Esc closes |
| `useShortcut` | `useShortcut('g d' \| ['g d', …], handler, { enabled, allowInInputs, scope, description, group })` | one document registry: sequences beat single keys; ignored while typing (mod chords excepted); `scope` = only with focus inside an element; `useShortcutList()` feeds the `?` sheet |
| `Kbd` | `shortcut="mod+k" tone?` | Ctrl on Windows, ⌘ on macOS; arrows as words (no arrow glyph in the font subset); `shortcutText(spec)` for tooltips |
| `useSlidingHighlight` | `useSlidingHighlight(containerRef, activeElementId)` → ref for a `span.ui-slide-hl` | menus and lists: one element slides 120 ms quart instead of per-item backgrounds; container must be `position: relative` |
| `BarChart` target cut | `emphasis={{ above, below, mode? }}` + `target` | default `cut`: each bar splits at the target, only the part beyond it in `above`; target line labelled, no legend row; tooltip and table show the whole value. `mode: 'whole'` = v3 whole-bar colouring |
| `SegmentedControl fit="content"` | `fit="equal" \| "content"` | segments sized to their labels (12 px padding), thumb measured on the selected one |
| `useUndoableAction` | `run({ apply, commit, rollback, title, description?, undoLabel?, duration?, errorTitle?, onCommitted? })` → `{ undo, flush }` | section 14.5 "optimistic with undo instead of confirm", reversible actions only. `apply` at once → success toast with Undo (8 s, timer hairline) → `commit` when the toast closes without Undo (timeout, dismiss, pushed out by a 4th toast, page hidden); Undo → `rollback`, no request. A rejected `commit` rolls back and shows an error toast. Each action settles exactly once. Do not use it for actions the table in 14.5 keeps behind a confirm dialog (undo import, delete, close month, reset password, TM correction) |
| `Menu` | `label items={[{ id, label, icon?, onSelect, tone?: 'danger', disabled?, shortcut? }]} trigger? align?` | menu button (WAI-ARIA): portal + fixed position (flips up when there is no room), scale 0.96 + 4 px from the anchor side 180 / 120 ms, one sliding highlight follows focus and hover; arrows, Home / End, first letter, Esc refocuses the button. Replaces feature-local row menus |
| `DataTable selection` | `selection={{ selectedIds, onChange, rowLabel, actions?, countLabel?, clearLabel?, selectAllLabel? }}` | leading checkbox column + page select-all (indeterminate); the floating `SelectionBar` ("3 selected · actions · Clear") appears only after a selection, sticky at the surface bottom, slides up 260 ms; `x` on a focused row toggles it. `SelectionBar` is exported for non-table lists. Column `headerContent` renders custom header content |
| `TypeToArm` | `code typed onConfirm ready? busy? unarmedLabel?(code) armedLabel?(code)` + `armProgress(typed, code)` | danger button armed by typing the code: fill layer `scaleX` 1 / n per correct character (120 ms), a wrong character stops the fill; "Type i150 to delete" → "Delete i150", enabled only when exact. The confirmation field stays the caller's |
