# ADR-0026: Navigation grouped by task, and the project in view kept between pages

Date: 2026-12-15 · Status: accepted

## Context
The side panel had grown to 15 entries in four groups named after the system (Overview, Logs, Data, Admin). The product owner
reported that navigation "does not feel comfortable". A review with fresh pictures of all 16 pages found:

- Entries that belong together were apart (Look-ahead and Updates under Overview, away from the Register they filter), and
  two entries overlapped (Import and Files: Files is the long list behind the Import hub's "Recent files").
- The panel has no scrollbar (D56). On a laptop window of 900 px and less the last entries (Projects, sometimes Users) were
  below the fold with nothing to say so.
- A project's dashboard (`/projects/<code>`) highlighted the admin entry Projects, and nothing for everyone else.
- Every panel link was a plain link: the project and log chosen on one page were lost on the next (Dashboard on i128,
  Materials → Register opened on All projects, Shop Drawings).
- On a phone the Log switch sat behind "Filters", so the Register, Subcontractors, Look-ahead and the dashboards did not
  say which log their figures were of.

## Decision
1. **Four groups by what people do** (`apps/web/src/shared/layout/nav-items.ts`):
   - **Overview**: Dashboard, Progress, Month-end (admins).
   - **Submittals**: Register, Look-ahead, Updates, Packages, Subcontractors.
   - **Team**: Issues, Lessons learned. (Ideas was removed on 16 Dec 2026, ADR-0021.)
   - **Manage**: Import, Users (admins), Projects (admins).
2. **Files is reached from Import**, not from the panel: the hub's "All files" opens it, the Files page has a link back to
   Import, and Import stays highlighted on `/import/files…`. The URL, the command palette entry and `g f` are unchanged.
   A `NavItem` with a `parent` is such a page. Admins have 14 panel entries, everyone else 11; no URL changed.
3. **One entry is always highlighted.** The Dashboard entry is active on `/` and on a project's dashboard; Projects is
   active on the project list and on a project's settings.
4. [**Superseded by the amendment of 21 Dec 2026: one `project` parameter, the scope bar.**]
   **The panel's links keep the project and the log in view** (`nav-scope.ts`). The scope is read from the URL of the page
   in view (`project`, `projectIds` or the dashboard's code; `logType`), remembered for the browser tab (`innovo.scope` in
   session storage, cleared on sign-out) so it survives pages without a scope (Issues, Import), and written into the link
   of every page that shows one project and one log, with the parameter that page already reads. "All projects" on a page
   that offers it is a choice too: it clears the project. Pages, contracts and the API are untouched; a link opened in a
   new tab or shared carries the scope in its URL as before.
5. **Nothing hides below the fold unnoticed** (`packages/ui` Sidebar): while entries are below the visible part of the
   list, the list fades out at its lower edge and a small "More pages below" button scrolls on. Still no scrollbar (D56).
6. [**Superseded by the amendment of 21 Dec 2026: the Log switch is in the scope bar.**]
   **The Log switch stays in the filter row on phones** (`ReportFilterBar`), full width with compact labels; only the two
   date inputs move behind "Filters".

## Options considered
- A top bar with drop-down menus: fewer visible entries, but two clicks for every page and a second pattern on phones.
- Merging Updates into the Register and Month-end into Progress as tabs: fewer entries, but both pages are long already and
  Month-end is admin-only work; not before the 28 Dec deadline.
- Remembering the scope inside every page (each page defaults to the last project): the URL would no longer say what the
  page shows, and Shop Drawings, the default log, is left out of URLs by design (D40), so "none chosen" and "Shop Drawings
  chosen" could not be told apart. Carrying it in the links keeps the URL the only source of truth of a page.

## Consequences
- The walkthrough and the e2e helper open Files through Import. Tests that named the old groups use the new ones.
- A new page that shows one project and one log is added to `SCOPED_PAGES` in `nav-scope.ts` with its parameter name.
## Amendment (16 Dec 2026): second round
- **The theme switch is in the user menu** (foot of the panel, with Change password and Sign out), not a row of its own,
  and the gap between groups is 4 px on windows up to 860 px high: an administrator sees all 14 entries at 1366 x 768.
  The e2e helper `switchTheme` and the walkthrough open the account menu first.
- **The panel's links do not prefetch by themselves** (`panel-link.tsx`). Because of decision 4 every scoped link gets a
  new address on a project switch, and the router's link asked the server for each one (7 to 12 requests per switch;
  D55 and `e2e/project-switch.spec.ts` expect none). A panel link prefetches its address when the pointer comes over
  it, on keyboard focus and on touch start, once per address.
- **One control row on every page** (`shared/filters`): `ControlRow` (Progress, Packages, Updates) and
  `ReportFilterBar` (the filtered reports) are the same row: Project, Log (`LogSwitch`, sized to its labels) [**since
  21 Dec 2026 in the scope bar, not in the row**], date or period, search, "Filters", then the page's actions. Files and Issues use the same row geometry and order
  (`FilterBar` with `actions`, `FilterRow`). Below 1536 px a row that holds the search keeps its dates behind "Filters".
- **Tables on phones**: `DataTable stacked` (Register, Look-ahead, Packages, Issues, Progress) shows each row as a block,
  the title column first and the other columns as "label, value" lines; sorting is one line above the rows (a "Sort by"
  select and a direction button) in place of the header row.
- **Phone menu**: no empty head under the drawer title, 40 px rows and 8 px between groups.
- **Figures fit a 1366 px laptop**: `DataTable density="compact"` (10 px between columns) on the Register and Packages;
  on the portfolio the Projects card takes the whole width and Consultant review time half of it.

## Amendment (16 Dec 2026): links to a project
- **A link names its project by id or by project code** (`?project=i128`, `?projectIds=i128`); a code is replaced by the id
  in the address. The pages and their parameters are listed once, in `shared/filters/project-link.ts`.
- **A project the user cannot see is said so.** The shell (`shared/layout/project-link-notice.tsx`) shows "This link is for
  a project you do not have access to, or that no longer exists. Showing <project> instead." and corrects the address.
  Pages that can show every project show all of them; Month-end shows the months waiting. The notice does not tell the two
  cases apart and does not name the project. It is decided from the project list that is already loaded, so a choice
  made in the app costs no request (D55).
- The tab remembers the project of a link only once it is known to be one the user can see.

## Amendment (21 Dec 2026): the scope bar chooses the project and the log
Supersedes decisions 4 and 6; the rest stands.
- **One scope bar** (`shared/layout/scope-bar.tsx`) at the top of the content column of the dashboards and the report
  pages is the one place the project and the log are chosen: a project select (with "All projects") and the Log switch.
  Pages no longer render their own Project or Log control, except the subcontractor profile (`/subcontractors/<key>`),
  which is not a scoped page and keeps its own Project and Log controls. It is sticky from 1024 px; on phones it is the row under the
  top bar and scrolls away with the page. The command palette's search button sits at its end.
- **One URL parameter for the project: `project`** (`PROJECT_PARAM`, an id; a project code is replaced by the id, as in
  the amendment "links to a project"). The old `projectIds` is still **read** (its first value, so old links and
  bookmarks open) but never written: a choice in the scope bar removes it. A project dashboard names its project by its
  path `/projects/<code>`; `/` is All projects. The log stays `logType`, left out for Shop Drawings (D40).
- **Which pages have a scope, and what a choice drops** (`SCOPED_PAGES` in `shared/layout/nav-scope.ts`): `/`, the
  project dashboards, `/submittals`, `/look-ahead`, `/packages`, `/subcontractors`, `/progress`, `/updates`. Each lists the
  parameters that belong to the project and log in view and go when the person changes either: the Register's `page`
  and `open` (the drawer's row), Progress's `month`, `compare` and `version`, Log changes' `kind`, `q` and `page`.
  Switching to the Material log also drops the location filters (the MS template has none). The page's other filters
  stay. On a dashboard a project choice opens that project's dashboard (or `/` for All projects). A new scoped page is
  added to `SCOPED_PAGES` with the parameters it drops; every other page shows no scope bar and keeps the remembered
  scope (`innovo.scope` in session storage, as before) for the panel's links.
- **`keepPageState` is for the app's own correction only.** When the project in view has no log of the type in view, the
  app moves to one of the project's own logs (D45, `useProjectLogTypes`); that change is the app's, not the person's, so
  `scopeChangeHref(..., { keepPageState: true })` keeps the open row, the page number and the month a link asked for,
  and replaces the address in place. A choice by the person never passes it.
- **One link builder** (`shared/navigation/routes.ts`): every internal link with parameters (register, files, corrections,
  log changes, progress, month-end, subcontractors, a project's dashboard and settings) is written there, so a renamed
  parameter or route changes in one file. `nav-scope.ts` builds the panel's scoped links and the scope bar's changes on
  top of it.
- Why: until now the project and the log were chosen in each page's filter row while the panel carried a scope of its
  own, written into each link with the parameter that page happened to read. One control, one parameter and one link
  builder make the URL the single source of truth of what a page shows, which decision 4 already wanted.

