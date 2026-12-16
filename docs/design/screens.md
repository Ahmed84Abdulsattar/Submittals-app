# Screen wireframes (described) and component mapping

Common frame: slate app bar with white logo and tab nav (apps/web `AppShell`), light `#F4F6F6` page, `max-w-7xl` content, `ToastProvider` at the root. At 360px everything stacks to one column, tables scroll sideways, drawers go full width. One concentric-circle graphic at most per page.

**Navigation (ADR-0026, 15 Dec 2026).** Side panel groups: Overview (Dashboard, Progress, Month-end) · Submittals (Register, Look-ahead, Updates, Packages, Subcontractors) · Team (Issues, Lessons learned, Ideas) · Manage (Import, Users, Projects). Files (`/import/files`) has no panel entry: it opens from Import's "All files" and links back to Import. The panel's links keep the project and log in view; a project's dashboard highlights Dashboard. On a short window the list fades at its lower edge with a "More pages below" button. On phones the Log switch stays in the filter row (only the dates go behind "Filters"), and a table that is cut off sideways fades at the cut edge. In Updates a status change is shown with the Register's status chips. On both dashboards the filter row (project, log, dates) sits between the banner and the KPI tiles, above the figures it changes. A Register row without a title leads with its category and subcontractor.

**Second round (ADR-0026 amendment, 16 Dec 2026).** These notes replace the older wireframes below where they differ.
- *Control row*: every page has one row in one order: Project · Log · date or period · search · Filters · actions. Labels
  on a 20 px line, controls 44 px. One line from 1280 px on the dashboards; on the Register (which holds the search)
  the dates sit behind "Filters" below 1536 px.
- *Dashboard*: the banner is 260 px with a photo and as low as its text without any; then the control row, the five
  tiles (all visible at 1366 x 768), then three named groups of cards: **Where we stand** (Projects on the whole width,
  then Status split | Status by group, then Rejection vs target) · **By discipline and category** · **Over time** (Monthly progress | Consultant
  review time, in halves). The cards of a row end together. Status split lists all eight codes (A B C D E TR UR NS), a code with
  nothing in it muted. Consultant review time shows its two "By revision" rows; "Show by discipline (n)" opens the rest.
- *Register*: the Rev tag sits on the line of the reference and a row is one line where its texts allow (title on one
  line from 1280 px); at least 8 rows show at 1366 x 768.
- *Phones (below 640 px)*: Register, Look-ahead, Packages, Issues and Progress show stacked rows, not a table that
  scrolls sideways. Sorting there is one line: a "Sort by" select and a direction button. The Register and Packages
  tables are compact (10 px between columns), so every column fits at 1366 px.
- *Side panel*: the theme switch is in the user menu; links prefetch on pointer, focus or touch only.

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
