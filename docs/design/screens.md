# Screen wireframes (described) and component mapping

Common frame: slate app bar with white logo and tab nav (apps/web `AppShell`), light `#F4F6F6` page, `max-w-7xl` content, `ToastProvider` at the root. At 360px everything stacks to one column, tables scroll sideways, drawers go full width. One concentric-circle graphic at most per page.

**Navigation (ADR-0026, 15 Dec 2026).** Side panel groups: Overview (Dashboard, Progress, Month-end) · Submittals (Register, Look-ahead, Updates, Packages, Subcontractors) · Team (Issues, Lessons learned) · Manage (Import, Users, Projects). Files (`/import/files`) has no panel entry: it opens from Import's "All files" and links back to Import. The panel's links keep the project and log in view; a project's dashboard highlights Dashboard. On a short window the list fades at its lower edge with a "More pages below" button. On phones the Log switch stays in the filter row (only the dates go behind "Filters"), and a table that is cut off sideways fades at the cut edge. In Updates a status change is shown with the Register's status chips. On both dashboards the filter row (project, log, dates) sits between the banner and the KPI tiles, above the figures it changes. A Register row without a title leads with its category and subcontractor.

**Second round (ADR-0026 amendment, 16 Dec 2026).** These notes replace the older wireframes below where they differ.
- *Control row*: every page has one row in one order: Project · Log · date or period · search · Filters · actions. Labels
  on a 20 px line, controls 44 px. One line from 1280 px on the dashboards; on the Register (which holds the search)
  the dates sit behind "Filters" below 1536 px.
- *Dashboard*: the banner is the opening of the page, 340 to 480 px with the height of the window (300 on phones), with and
  without a photo (product owner, 16 Dec 2026). The photo is shown whole and in its own colours beside the text (above it on phones),
  never cropped, zoomed or darkened; on All projects it moves on by itself every 6 s, without a play or pause button. Then the control row, the five tiles, then three named groups of cards: **Where we stand** (Projects on the whole width,
  then Status split | Status by group, then Rejection vs target) · **By discipline and category** · **Over time** (Monthly progress | Consultant
  review time, in halves). The cards of a row end together. Status split lists all eight codes (A B C D E TR UR NS), a code with
  nothing in it muted. Consultant review time shows its two "By revision" rows; "Show by discipline (n)" opens the rest.
- *Register*: the Rev tag sits on the line of the reference and a row is one line where its texts allow (title on one
  line from 1280 px); at least 8 rows show at 1366 x 768.
- *Phones (below 640 px)*: Register, Look-ahead, Packages, Issues and Progress show stacked rows, not a table that
  scrolls sideways. Sorting there is one line: a "Sort by" select and a direction button. The Register and Packages
  tables are compact (10 px between columns), so every column fits at 1366 px.
- *Side panel*: the theme switch is in the user menu; links prefetch on pointer, focus or touch only.

**Updates and Month-end (product owner, 17 Dec 2026).**
- *Updates* `/updates`: both tabs have one layout. First every kind of change (or of mistake) with its count, as buttons
  in a grid; one is chosen, the first to begin with. Under them that one list: its name, what to do about it, and one
  table of 25 rows a page from the server (`group`, `q`, `page`). The number on the tab is the sum of the numbers on the
  buttons, and each of those is what can be paged to; nothing is cut off. A list longer than a page has a search over
  reference, title and subcontractor ("3 of 240 match"); it never changes the counts. Names that may be the same are the
  last kind of "To fix in the Excel". The reference column is 16 rem wide and breaks inside the code (`SubmittalRef`,
  shared/project), with Rev on a line of its own. Below 640 px the rows are stacked.
- *Month-end* `/month-end`: the open months are one list beside the report, as tall as the window with its own scroll, so
  the report starts near the top. Order, said above the list: earliest closing day first (past ones lead), then the newest
  month, then the project code. From eight months on there is a search by project code or name; with more than one month
  waiting, a button per month (the three newest, the rest behind "n more"). "12 of 100" says what is left. An open month the
  search hides stays named under "Open now", and "Next" after closing goes through what the search left first. Rows have
  the hover fill, side bar and chevron of the tables; the chosen one a solid bar and outline. Below 1024 px the list is one
  button with the open month; it opens the list and closes after a choice.

## Dashboard `/`
```
[ page title + as-of date                      (Select: project/period) ]
[KpiTile Total][Submitted][Approved][Rejected][% Approved][Under review]   6 across lg, 2 across sm, 1 at 360
[ DonutChart status split  ][ BarChart Shop Dwg vs Material (grouped)   ]
[ BarChart by discipline (horizontal, stacked) ][ BarChart rejection % by discipline + target line 10% ]
```
Components: KpiTile (tone approved / rejected / underReview, loading), Card, DonutChart (centre = total), BarChart, ErrorState per card on failure, EmptyState (with the circle graphic) when no data is imported, with a Button to the import wizard. Tile click may link to the register filtered by that status.

## Progress `/progress` and Pipeline `/pipeline`
Progress: Tabs (Monthly trend, Approval rate), LineChart with `target` on the rejection series. Pipeline: funnel steps Total, Submitted, Under review, Approved / Revise and resubmit as a horizontal BarChart plus KpiTiles with the counts.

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
2. Review: KpiTile row (New, Changed, Unchanged, Errors) and a Tabs set (Errors, New, Changed) each a DataTable with row, column, reason; ErrorState if the file cannot be read.
3. Confirm: Modal summarising counts, Button "Import" (loading), Toast on success, link to the dashboard.

## Issues `/issues` and Subcontractors `/subcontractors`
Issues: Tabs (Area of concern, Impact log), each a DataTable with edit in a Drawer, Button "Add issue". Subcontractors: one DataTable from the Detailed Summary with sortable numeric columns (align end) and KpiTiles above for totals.
