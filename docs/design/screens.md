# Screen wireframes (described) and component mapping

Common frame: slate app bar with white logo and tab nav (apps/web `AppShell`), light `#F4F6F6` page, `max-w-7xl` content, `ToastProvider` at the root. At 360px everything stacks to one column, tables scroll sideways, drawers go full width. One concentric-circle graphic at most per page.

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
