# ADR-0023: Packages (Location 1) and issues per impact category
- Status: Accepted
- Date: 2026-12-15
- Deciders: product owner; architect

## Context
The Technical Department compared the app with its Power BI report and asked for a view by package and for a chart of
what the issues of the impact log are about. Neither "package" nor "impact category" is a fixed list in the app.

## Decision
1. **A package is the value of Location 1** ("Phase / Package / Cluster") in the project's log: data from the Excel, never
   a hard-coded list. Values are compared trimmed and case-insensitively, as the filters do (`locationKey`).
2. **`GET /projects/{id}/packages?logType=`** (`kpis:read`) answers one project and one log (D40). `computePackageKpis` in
   `packages/domain` uses the evaluation and the tally of the dashboards; there is no second KPI calculation.
3. **Rows without a Location 1 are a group of their own**, `(not set)`, always last and never dropped. The packages add up
   to `totals`, which equal the project KPIs of the log (tested in the domain, the use case and the contract suite).
4. **The Material template has no location columns.** The answer says so (`hasPackages: false`, no packages) and the page
   states it with a link to the register, instead of an empty table.
5. **Detailed tab rule:** counts as in Excel; the approval rate is the only percentage. The page states when the Excel was
   last saved, because Overdue is read from it.
6. **`GET /issues/by-category?type=`** (`issues:read`) counts a whole sheet, the Impact Log by default: open (Open and
   Reopened) and closed. The database counts each category text and status; `groupIssuesByCategory` joins spellings that
   differ in capitals or spaces and keeps the issues without a category as the last group (`category: null`). The search,
   the filters and the page of the list never change the chart.

## Options considered
- **Packages as one more breakdown of the KPI summary**: bars carry no late vs plan, and every dashboard would pay for it.
  Rejected.
- **A managed list of packages or categories**: needs upkeep and would disagree with the Excel. Rejected.
- **Counting the issues in the browser**: the list is paged, so the chart would show one page. Rejected.

## Consequences
- No database change. A package renamed in the Excel is a new package after the next sync.
- List filters travel comma separated (docs/api/conventions.md), so the register cannot filter on a value that contains a
  comma. The page gives such a package no link. The same limit affects every list filter, such as Category.
- The chart uses the colours of the issue status tags. The gold is below 3:1 on white, so the legend and the table view
  carry the same information.
