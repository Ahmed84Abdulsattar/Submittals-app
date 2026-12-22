# Screen wireframes (described) and component mapping

Common frame (updated 21 Dec 2026): slate side panel with the white logo (apps/web `AppShell`; a drawer on phones under a slate top bar), the scope bar at the top of the content column on the pages that show one project or all of them (Dashboard, Register, Look-ahead, Packages, Subcontractors, Progress, Log changes; `SCOPED_PAGES` in `shared/layout/nav-scope.ts`), the near-white `#F4F6F6` page with one faint aqua light ("quiet gloss", `docs/branding/brand-notes.md`), content up to 1440 px, `ToastProvider` at the root. At 360px everything stacks to one column, tables scroll sideways, drawers go full width. One concentric-circle graphic at most per page.

**Navigation (ADR-0026, updated 21 Dec 2026).** Side panel sections (`apps/web/src/shared/layout/nav-items.ts`): Dashboard
on its own at the top (no label) · **Submittals** (Register, Look-ahead, Packages, Subcontractors) · **Reports** (Progress,
Month-end for administrators, Log changes) · **Team** (Issues, Lessons learned) · **Admin** (Import and sync for whoever may
upload or manage files; Project settings and Users for administrators). Each page's h1 is its panel label. Files
(`/import/files`) has no panel entry: it opens from Import and sync, which stays highlighted, and is in the command palette.
Exactly one entry is highlighted; a project's dashboard highlights Dashboard, a project's settings Project settings. The
active entry is a light row with a 3 px aqua bar. On a short window the list scrolls with a thin native scrollbar (no
"More pages below" button). The **scope bar** (project with "All projects", and the Log switch) is the only place the
project and the log are chosen, on every page that has a scope (ADR-0026 amendment of 21 Dec 2026); the panel's
links carry that scope. A table that is cut off sideways fades at the cut edge. In Log changes a status change is shown
with the Register's status chips. A Register row without a title leads with its category and subcontractor.

**Second round (ADR-0026 amendment, 16 Dec 2026).** These notes replace the older wireframes below where they differ.
- *Control row*: every page has one row in one order: date or period · search · Filters · actions (Project and Log
  moved to the scope bar on 21 Dec 2026). Labels
  on a 20 px line, controls 44 px. One line from 1280 px on the dashboards; on the Register (which holds the search)
  the dates sit behind "Filters" below 1536 px.
- *Dashboard* (updated 22 Dec 2026): the **photo hero** opens the page, above the compact title block (product owner,
  22 Dec 2026; this reverses "no banner and no carousel" of 21 Dec). It is about 200 to 240 px high on phones and
  clamp(340px, 40vh, 480px) from 640 px. All projects: `ProjectCarousel`, one project at a time (photo cropped at its
  focal point, or the brand slate with rings; code and name; the slide opens the project), moving on by itself about
  every 8 s with a pause button, arrows, dots and touch swipe; still with reduced motion. One project: `ProjectHero`,
  its one photo, no swapping. The hero holds no heading: the **compact title block** under it keeps the page's h1.
  All projects: "All projects" as the h1 with the active
  projects, the latest submittals of the log in view and the report month. One project: its code, its name as the h1, the
  and the facts the page is judged by (its photo is the hero above, so the title block shows no thumbnail). Then the page's filter row with the status Key, the KPI strip, then three named groups of cards: **Status**
  (All projects: Projects on the whole width, then Status split | Status by group, then Rejection vs target; one project:
  Status split | Status by group) · **By discipline and category** · **Trend** (Monthly progress | Consultant review time, in
  halves). The cards of a row end together; a group with nothing to show is left out. Status split lists all eight codes
  (A B C D E TR UR NS), a code with nothing in it muted. Consultant review time shows its two "By revision" rows; "Show by
  discipline (n)" opens the rest. A click on a figure or a bar opens its rows in the Register. Nothing moves when the page
  opens except the charts' draw-in (brand notes, 21 Dec 2026).
- *Register*: the Rev tag sits on the line of the reference and a row is one line where its texts allow (title on one
  line from 1280 px); at least 8 rows show at 1366 x 768.
- *Phones (below 640 px)*: Register, Look-ahead, Packages, Issues and Progress show stacked rows, not a table that
  scrolls sideways. Sorting there is one line: a "Sort by" select and a direction button. The Register and Packages
  tables are compact (10 px between columns), so every column fits at 1366 px.
- *Side panel*: the theme switch is in the user menu; links prefetch on pointer, focus or touch only.

**Log changes and Month-end (product owner, 17 Dec 2026; Log changes updated 21 Dec 2026).**
- *Log changes* `/updates` (the panel entry and h1 are "Log changes"): what the Excel files changed in one log, over the
  latest file, 7 or 30 days. On **All projects** it is every project in numbers, the busiest first (20 rows, then "Show
  all"; a search from more than 10 projects). For **one project** there are two tabs, **What changed** and **To fix in the
  Excel**, with one layout: a master / detail page as on Month-end. On the inline start a vertical list of every kind of
  change (or of mistake), each with its count; one is chosen, the first to begin with. Beside it (above it below 1024 px)
  that one list: its name, what to do about it, and one table of 25 rows a page from the server. The tab, kind, search
  and page are in the URL (`tab`, `kind`, `q`, `page`), so Back from a row returns to the same place. The number on a tab
  is the sum of its kinds' counts, and each of those is what can be paged to; nothing is cut off. A list longer than a
  page has a search over reference, title and subcontractor ("3 of 240 match"); it never changes the counts. Names that
  may be the same are the last kind of "To fix in the Excel". The reference column breaks inside the code
  (`SubmittalRef`, shared/project), with Rev on a line of its own. Below 640 px the rows are stacked.
- *Month-end* `/month-end`: the open months are one list beside the report, as tall as the window with its own scroll, so
  the report starts near the top. Order, said above the list: earliest closing day first (past ones lead), then the newest
  month, then the project code. From eight months on there is a search by project code or name; with more than one month
  waiting, a button per month (the three newest, the rest behind "n more"). "12 of 100" says what is left. An open month the
  search hides stays named under "Open now", and "Next" after closing goes through what the search left first. Rows have
  the hover fill, side bar and chevron of the tables; the chosen one a solid bar and outline. Below 1024 px the list is one
  button with the open month; it opens the list and closes after a choice.

## Dashboard `/` and `/projects/<code>`
See *Dashboard* in the second-round notes above (title block, filter row with the Key, KPI strip, three named groups of
cards). States: a skeleton while loading, an error with Retry per report, an empty state (with the circle graphic) when
nothing is imported, or a "change the filters" state when a filter leaves nothing; figures dim to 60 % while new ones
load after a filter change.

## Progress `/progress` and Pipeline `/pipeline`
Progress: Tabs (Monthly trend, Approval rate), ProgressChart with `target` on the rejection series. Pipeline: funnel steps Total, Submitted, Under review, Approved / Revise and resubmit as a horizontal BarChart plus tiles with the counts.

## Register `/submittals`
```
[ Card toolbar: Input(search) Select(type) Select(discipline) Select(building) Select(status) DatePicker(from/to)  Button(Export) ]
[ DataTable: Reference | Title | Type | Discipline | Building | Rev | Status (Badge) | Submitted | Days ]
[ Pagination ]                                                   [ Drawer (inline end) when a row is opened ]
```
Components: DataTable (sort, filter slot, pagination, sticky header, row click and keyboard), Badge (status descriptor from project codes), Drawer with Tabs (Details, Revisions), Input / Select / DatePicker for edit fields, Button (Save primary, Cancel secondary, Add revision), Modal for "Add revision" confirm, Toast on save, Skeleton rows while loading, EmptyState for no match, ErrorState with retry.

## Submittal detail (Drawer content)
Header: reference as title, Badge status as description area. Body: read-only facts then edit form (Input, Select, DatePicker) in a single column; revision history as a small DataTable or list with Badge per revision. Footer: Cancel (secondary), Save (primary, loading state).

## Import wizard `/import`
Three steps shown as Tabs-like progress text (Upload, Review, Confirm):
1. Upload: file drop area (Card + Button "Choose .xlsx"), Spinner while parsing.
2. Review: a row of figures (New, Changed, Unchanged, Errors) and a Tabs set (Errors, New, Changed) each a DataTable with row, column, reason; ErrorState if the file cannot be read.
3. Confirm: Modal summarising counts, Button "Import" (loading), Toast on success, link to the dashboard.

## Issues `/issues` and Subcontractors `/subcontractors`
Issues: Tabs (Area of concern, Impact log), each a DataTable with edit in a Drawer, Button "Add issue". Subcontractors: one DataTable from the Detailed Summary with sortable numeric columns (align end) and the totals above.
