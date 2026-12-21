# 05 — Unified template brief (replaces the i128-only rules)

**Status: source of truth from 20 Oct 2026.**
Source: Technical Department email (17 Oct 2026) + the two templates in `source-data/unified/`.

## 1. What changed
The Technical Department reviewed all project logs (i120, i121, i125, i128, i129, i134, Watermaster) and produced **one unified
structure, one set of codes and one calculation method** for every project, feeding one live dashboard.

| Topic | OLD (i128 log) | NEW (unified template) |
|---|---|---|
| Scope | one project (i-128) | **all projects** in one app; one SD file + one MS file per project |
| What is counted | every row | **latest revision only** (`L`); superseded (`S`) and terminated (`X`) excluded |
| Status codes | B, C, UR | Consultant: **A B C D E TR** · Calculated: **UR NS** · numeric 1→A 2→B 3→C 4→E |
| Approved | B | **A + B** |
| Revise / Rejected | C | **C + D** |
| New KPIs | — | **Overdue** with consultant, **Late vs Plan**, **Approval rate**, monthly progress |
| Review periods | fixed | **per project**: Rev 0 days (I4) and resubmission days (I5) |
| Classification | discipline + building | 8 disciplines, **46 categories** (SD), **191 material items** (MS), 3 location lines |
| September acceptance numbers (1,695…) | used as test | **obsolete** — do not use |

## 2. Two log types
| | Shop Drawing log | Material Submittal log |
|---|---|---|
| Workbook | `Innovo - Unified Shop Drawing Log.xlsx` | `Innovo - Unified Material Submittal Log.xlsx` |
| Data sheet | `SD Log` (29 columns A–AC) | `MS Log` (32 columns A–AF) |
| Classification | Category → Discipline | Material Item → Category → Group + Discipline |
| Extra fields | Location 1–3, Drawing No./Title, No. of Sheets, Clear Copy, BBS | Manufacturer, Date Received from Subcon, Due Date, Consultant Response Ref., Next Action, Sample, Sustainability, Transmittal/Date Sent to Subcon |
Full column list with Input / Calculated and the exact Excel formulas: `docs/data/unified-template-spec.md`.
Lists (categories, material items, codes, disciplines, level codes): `docs/data/reference/*-lists.csv`.

## 3. Layout contract (how the importer finds things)
- Workbook sheets: `Dashboard`, `SD Log` / `MS Log`, `Lists`, `Logs Review`, `Category Mapping` (SD only), `Guide`.
  Only the **log sheet** and **Lists** are imported. `Dashboard` is never imported (the app calculates its own); its saved totals are compared with the app's (§22, ADR-0027).
- Project header: **C3** Project Name · **C4** Project Code (identifies the project — never use the file name) · **C5** Client ·
  **C6** Consultant · **I3** Main Contractor · **I4** Review Days Rev 0 · **I5** Review Days Resubmission · I6 Report Date (ignored; app uses today).
- Row 8 = column groups, **row 9 = headers**, **data from row 10**. A row is a record when **Submittal Ref. No.** (col B) is filled.
- **Find columns by header text, not by letter** (normalise: trim, lower-case, collapse spaces, ignore "–"/"-" differences).
- Unknown extra columns are **kept as project custom fields** (not an error). Missing *required* columns → the sync for that file stops with a clear message.
- Required columns (must exist in the header row): Submittal Ref. No., Rev., Consultant Code, Date Submitted, Date Returned, Planned Submission Date, Overdue Days, and Category (SD) / Material Item (MS).
- Mandatory per row (must be filled, otherwise the row is skipped and listed in the import report) — **confirmed by the Technical Department (Q4)**: Submittal Ref. No., Rev., Category (SD) / Material Item (MS), and Planned Submission Date or Date Submitted.

## 4. Business rules (implement once in `packages/domain`, used by the backend)
Let `today` = report date (the app's current date, injectable for tests); `p0` = review days Rev 0; `pR` = review days resubmission.
1. **Revision state** `L / S / X`: `X` if consultant code = TR; else `S` if another row with the **same Ref. No.** has a **higher Rev.**; else `L`.
   (Legacy Shop Drawing drawing rows are first combined into one record per Ref. No. + Rev. — §11.1, ADR-0011 A2.)
   (Rev compared numerically; "0"/0/blank = 0.)
2. **Status**: consultant code if entered (after normalising: trim, upper-case, `CODE 2`/`Code 2`/`2` → B, 1→A, 3→C, 4→E);
   else `UR` if Date Submitted is filled; else `NS` if Planned Submission Date is filled; else blank (the row is in the Total and in no status, as in the Excel).
   An unrecognised consultant code is dropped with a row warning, so the status falls back to `UR` / `NS` from the dates
   (team decision 20 Oct 2026, docs/data/import-mapping.md).
3. **Review period** for a row = `p0` if Rev = 0/blank, otherwise `pR`.
4. **Due date** = Date Submitted + review period.
5. **Days under review** = (Date Returned or today) − Date Submitted (only when submitted).
6. **Overdue days** = **read from the Excel column "Overdue Days" as-is** (decision 20 Oct 2026: Excel is the main source; if the file is out of date, the app is too). Not recalculated. Empty / non-numeric = 0. A row warning (`OVERDUE_MISSING`) is raised only when the row is UR, the cell is empty/non-numeric and the row is past its review period (Excel leaves the cell empty until a row is overdue, so warning on every UR row would be noise). Show the file's last-saved time next to Overdue figures.
7. **Submission delay** = Date Submitted − Planned (or today − Planned while not submitted and today > Planned).
8. **Discipline / Group** are derived from Category (SD) or Material Item (MS) via `Lists`; unknown value → `?` and a warning.
9. **Clear copy reminder** (SD): latest row with status B and Clear Copy ≠ "Y" → flag.

## 5. KPIs (only rows with state `L`)
| KPI | Rule |
|---|---|
| Total submittals | count of `L` rows with a Ref., a row without code and dates included (it is in no status), as the template counts it |
| Approved | status A + B |
| Under review | status UR |
| Revise / Rejected | status C + D |
| Overdue w/ consultant | Excel "Overdue Days" value > 0 (latest rows only) |
| Late vs plan | status NS and submission delay > 0 (the register filters on it: Show, "Late vs plan only") |
| Approval rate | Approved ÷ Total (all latest rows **including NS**, as the template) — **confirmed (Q8)** |
| Status distribution | A, B, C, D, E, TR, UR, NS: every code of the Lists sheet, so the shares add up to the total (product owner, 15 Dec 2026; the template's own pie leaves D, E and TR out, its table by group has them). TR is always 0, because a terminated row is X, not L |
| Monthly progress (12 months) | per month: submitted count, approved count, cumulative approval % (counts **all revisions**, as the template's Dashboard — the one exception to "L only") |
| Rejection rate vs target | Revise/Rejected ÷ the same denominator as Approval rate (all latest rows, Q8), shown against the project's **rejection target** (setting, default 10%) as a reference line — decision D3, §10 |
| Breakdowns | by discipline, category/group, **subcontractor** (KPIs per subcontractor, D2), **Location 2 – Building / Block** (SD only, D4), status |

In **summaries** (the dashboards) these figures are **shown as percentages first, counts second**; detailed tabs show them as
in Excel (decisions D11, D12) — §10.9.

### Acceptance test (from the template's own sample data)
The Material template contains 51 sample rows. With **report date 2026-10-19** and review days 14/14 the app must give
exactly what the template's Dashboard shows (Overdue comes from the cached "Overdue Days" values in the file) — see `docs/data/fixtures/ms-sample-expected.json`:
**Total 40 · Approved 25 · Under review 3 · Revise/Rejected 3 · Overdue 2 · Late vs plan 2 · Approval rate 62.5%**
(latest statuses: A 3, B 22, C 3, E 3, UR 3, NS 6; revision states: L 40, S 11).
The Shop Drawing template has no sample rows — the data engineer generates a synthetic SD fixture and documents its expected numbers.

### Tables of the template's Dashboard (16 Dec 2026)
"Status by group" and "Status by category" are counted exactly as the template's tables: one line per group / category of the
Lists sheet, empty lines too, with A, B, C, D, E, TR, UR, NS, Total, Overdue and % Approved = (A + B) ÷ Total (blank for an empty
line), and TOTAL at the end. A value that is not in Lists gets a line of its own after them, so the lines always add up to TOTAL
(the template leaves such a row out of its table). On the dashboard they are the "Show as table" view of the two cards.

**Rule (product owner, 15 Dec 2026): every statistic and formula the template has is exactly the template's.** Differences that
stay, each by an earlier decision: the nine discipline names (D48, §13); Overdue Days read as saved, not recalculated (§4 rule 6);
rows held for review are left out until an admin accepts them (D33); a cumulative approval % with nothing submitted yet shows
"–" where the template shows 0% (§10.9).

## 6. Dashboard scope
- **Portfolio view** (all projects) + **project view** + filters: project, log type (SD/MS), discipline, group/category, subcontractor, location (SD only), date range (Date Submitted; NS rows on Planned Submission Date — D5).
- Same KPIs per project and combined. The Lovable prototype is **ideas only, not a reference**.
- Screens decided on 20 Oct 2026 (§10): no Pipeline funnel; a Subcontractors tab with KPIs per subcontractor; Progress built on
  frozen month-end snapshots plus the live current month.

## 7. Data source = SharePoint (see ADR-0008)
Logs live in SharePoint folders (one for Shop Drawings, one for Materials). The app watches the folders, re-imports a file when it
changes, and keeps manual upload as a fallback. During development it connects with the developer's own login; production uses an app registration.

## 8. Legacy logs
The old project logs are in `source-data/legacy/` (findings and column/status mappings: `docs/data/legacy-logs.md`, value mapping:
`docs/data/reference/sd-category-mapping.csv`). **A transitional legacy importer is now in scope** (Q5 answered on 20 Oct 2026: "for the current situation only") — rules in
§11.1, profiles in `docs/data/legacy-import-mapping.md`, decision ADR-0011.

## 9. Unchanged
No MEP (still excluded). Excel file is imported, never written back. Branding and architecture unchanged.

## 10. Product-owner decisions of 20 Oct 2026 (requirements D1–D9)
1. **Pipeline funnel: retired** (no screen, no KPI shape).
2. **Subcontractors tab: kept**, rebuilt from the **Subcontractor** column (both log types; values trimmed, compared
   case-insensitively; blank = "(none)"). Per subcontractor, latest rows only: Total, Approved (A+B), Under review (UR),
   Revise / Rejected (C+D), Overdue (Excel Overdue Days > 0). Same filters as the dashboard.
3. **Rejection target: kept** as a per-project setting `rejectionTarget` (fraction, **default 0.10**). Rejection rate =
   Revise/Rejected ÷ the Approval-rate denominator (all latest rows, Q8); the target is drawn as a reference line, met when
   rate < target. It is a setting in the app, not a cell in the template.
4. **Building bars → bars by "Location 2 – Building / Block"** (SD only; blank = "(not set)"; values outside the project's
   Lists are shown as typed, with the import warning).
5. **Date-range filter:** a row matches when its **Date Submitted** is in the range; rows without Date Submitted (status NS)
   match on **Planned Submission Date**; rows with neither date are excluded while a date range is set. Inclusive bounds.
6. **Sync holds: accepted** (ADR-0008 A1): `MANY_ROWS_REMOVED`, `EMPTY_FILE_WOULD_REMOVE_ALL`, `TOO_MANY_SKIPPED` put the run
   in `NEEDS_CONFIRMATION`; the last good data stays live until a user confirms or rejects it. Thresholds are configuration.
7. **Auto-created projects:** a file with a Project Code the app doesn't know creates the project with status **pending**:
   its data is synced and stored, but the project is **visible to admins only** and is left out of the portfolio KPIs until
   an admin **approves** it and **assigns users**. *(D70, 17 Dec 2026: from SharePoint the project is live at once, without
   approval; an admin only adds its members. A file whose code matches a project replaces that project's data.)*
   *(18 Dec 2026, product owner: the pending-approval step is removed. A new project is **active** at once, from SharePoint
   and from the Import page alike; on the Import page only an admin may import a file of an unknown Project Code (others
   are refused). The project has no members until an admin adds them. A project left pending from before is activated by
   an admin in its settings.)*
8. **Frozen month-end snapshots** (ADR-0010):
   - **Closing is always manual, by an admin** (decision D10, replaces the automatic close and the Technical Manager close
     of D8): the admin closes a finished month when its logs are final, from the latest synced data (the last good data; a
     held run is not included). One action closes the month for one project (both log types) or for all active projects.
     A month can be closed only after it has ended. Pending projects are closed after they are approved (none are created since
     18 Dec 2026; one left pending is closed once an admin activates it).
   - Until a past month is closed it is computed from live data and labelled **"not closed"**; admins see a reminder for
     every ended month that is still open.
   - **Contents**, per project and log type: all KPIs of §5, the breakdowns (discipline, category/group, subcontractor,
     location 2, status), monthly progress, and a **copy of every latest-revision (L) row** as it was at closing time
     (with its Overdue Days as read and the source file's eTag / last-saved time). Date-based values use the **last day of
     the month as the report date**.
   - **Closed months are read-only.** Re-closing a month needs **admin** rights and a **reason**; every previous version is
     kept (audit trail: version, closed at, closed by, close / re-close, reason). The newest version is the one shown.
   - **Progress tab and month-to-month comparisons use closed months**; the current month uses live data and is labelled
     **"live"**, ended months not yet closed are labelled **"not closed"**. The portfolio figure for a closed month = sum of
     the project snapshots of that month (rates recomputed).
   - **Export** a closed month as **Excel and PDF in Innovo branding** (fonts and logos bundled, no CDN — CONTRIBUTING.md §2b).
9. **Percentages in summaries, Excel values in detailed tabs** (decisions D11 + D12–D14). In **summaries** — the portfolio
   and project dashboards and any summary tile strip at the top of another tab — every figure that can be a percentage is
   **shown as a percentage, with the count as secondary text** (e.g. "62.5 %" large, "25 of 40" small). Percentages are computed in `packages/domain` and returned by
   the API as unrounded fractions next to the counts (CONTRIBUTING.md 4.6); the UI only formats them (1 decimal). Bases:

   | Figure | Shown as | Base (denominator) |
   |---|---|---|
   | Total submittals | **count** (it is the base of the others) | — |
   | Approved (A+B) | % | Total latest rows incl. NS (= Approval rate; Q8 confirmed) |
   | Under review (UR) | % | Total latest rows |
   | Revise / Rejected (C+D) | % (= Rejection rate) with the project's target as a reference line | Total latest rows |
   | Overdue w/ consultant | % | **Excel's own population** (D13): latest rows submitted and not returned (Date Submitted filled, no Date Returned) — where the Overdue Days formula applies |
   | Late vs plan | % | latest rows **not submitted** (NS) |
   | Status distribution, status by group | % | Total latest rows (status by group: the group's total) |
   | Breakdowns (discipline, category/group, subcontractor, Location 2) | % approved / under review / revise per bar (100 % stacked), count of the bar as label | the bar's total |
   | Portfolio project rows (dashboard) | same %s as the tiles, per project | that project's total |
   | Monthly progress | **cumulative approval %** as the main line; submitted / approved per month stay **counts** (bars), because a month can approve more than it submits (e.g. Dec 2025 in the MS sample: 3 submitted, 4 approved) | running sums |

   A percentage with a zero base is shown as "–", never 0 % or 100 %. Rounded percentages are not forced to add up to 100 %.

   **Detailed tabs show values as in Excel** (D12): the Register, the Subcontractors table, the Progress table, Sync status,
   Issues and the closed-month detail show counts and raw values, with a percentage only where the Excel template itself
   shows one (approval rate, cumulative approval %). A summary tile strip at the top of such a tab follows the summary rule.
   Exports of closed months: the summary page uses the summary rule, the detail sheets are as in Excel.

## 11. Technical Department answers of 20 Oct 2026 (questions Q1–Q14)
Q1–Q4, Q7 and Q8 confirm the defaults (mandatory fields of §3, W = TR, approval denominator = all latest rows incl. NS).
Q6 asks for the full history. Q5, Q9 and Q10 add the rules below.

### 11.1 Transitional legacy importer (Q5, Q6 — ADR-0011)
- The app imports the **old project log formats** in `source-data/legacy/` "for the current situation only": one legacy
  mapping profile per project file (ADR-0007 profile mechanism, profiles flagged `legacy`; details in
  `docs/data/legacy-import-mapping.md`). **Manual upload only** (no SharePoint); several legacy files per project are allowed
  (e.g. i125: P08 & P09, P13, Watermaster).
- **All revisions** are imported (Q6); revision state L/S/X, status and KPIs follow §4–5. **MEP rows are excluded.**
- Statuses are mapped with the legacy tables of `docs/data/legacy-logs.md` (Code 1–4 → A/B/C/E; W / withdrawn / terminated /
  cancelled / not in use → TR → X; AWA → UR; i125 "D" (information) → E). Free text such as "Replied by …" or "fyi" → row
  warning; the status falls back to UR / NS from the dates.
- Classification: SD via `docs/data/reference/sd-category-mapping.csv`; MS legacy logs have no Material Item → Category /
  Group "?" with a warning, discipline from the legacy Discipline column normalised to the 8 codes. Locations per the legacy
  location table (3 lines).
- **Overdue Days** does not exist in the legacy logs → for legacy rows only it is **calculated** by `packages/domain` with the
  project's review days (Rev 0 / resubmission), and marked "calculated" in the UI.
- **Switch to the unified file:** the first sync of a project's unified file for a log type is **held** (`LEGACY_SWITCH`), showing
  how many legacy rows will be retired. After an admin confirms, the unified file is the master: legacy rows of that project and
  log type are **retired** (kept read-only as history, excluded from KPIs and from the default register view; filter
  "include legacy history"). The legacy importer is removed once every project uses the unified files.
- Closed months are not backfilled for the past; month-end snapshots start when the app goes live.
- **Legacy data rules, confirmed by the Technical Department (Q11–Q14, 20 Oct 2026; ADR-0011 A2)**:
  - **Counted per submittal** (Q11: "a submittal may have many drawings"). The old Shop Drawing logs have one row per
    drawing, so the importer **combines the drawing rows into one submittal record per Ref. No. + Rev.** (per source file);
    revisions are then compared by Ref. No. as in the unified log. Combining rules (team decision): status = the **worst** drawing
    status (D > C > UR / no code > B > A; E or TR only when every drawing has it); Date Submitted = earliest; Date Returned =
    latest, only when every drawing has one; Planned date = earliest; No. of Sheets = number of drawings; the drawings
    (number, title, status) are kept on the record and shown in the detail; other fields take the first non-blank value among the drawings.
    Warnings `MIXED_DRAWING_STATUS` / `MIXED_DRAWING_VALUES` when the drawings disagree.
  - relaxed mandatory set for legacy rows: Ref + Date Submitted; blank Rev → 0 with a warning; blank Category → "?";
  - MEP stays out of scope (Q12): MEP rows, incl. the i121 landscape EE / ME rows, are excluded;
  - extra status aliases confirmed (Q13): `fyi` / `for reference` / `Reference` → E, `Reviewed` → B, `closed` → TR;
  - review days of legacy projects as derived from each file, admin-editable (Q14 approved).
- Volume: the 15 old files give about 51,000 records (≈ 47,000 Shop Drawing, 4,100 Material), 686 MEP rows excluded.
- **Any project (product owner D23, 18 Nov 2026; ADR-0011 A3):** an old-format log of **any** project can be uploaded, not
  only the six profiled ones. The uploader names project and log type; the importer uses the project's built-in profile, else
  the project's saved legacy profile, else **detects** sheet, header row, log type and columns from all known header
  variants (same value maps as above). If a required column can't be recognised (or two candidates tie), nothing is
  imported and the upload waits with `LEGACY_MAPPING_REQUIRED`: an admin matches the columns **once** in the app, the
  mapping is saved (audited, versioned) as that project's legacy profile, and later uploads of the same format import
  automatically. Unknown project codes start as **pending** projects (D7); from SharePoint they are live at once (D70). *(18 Dec 2026: no pending step any more; a new project is active at once, and only an admin may create one from an upload.)* Everything else in this section is unchanged.

### 11.2 Technical Manager corrections (Q9 — ADR-0012)
- **Excel stays the master record.** For unexpected errors, **only the Technical Manager** may correct log data in the app
  (permission `submittal:correct`; not admins, not engineers).
- A correction is a **field-level override** on top of the Excel value: field, new value, **mandatory reason**, who, when,
  old value. The row shows a **"corrected in app"** badge; KPIs, the register and month-end snapshots use the corrected value.
- Correctable: the **Input** columns only (incl. Overdue Days, which is read from the Excel). Not correctable: Submittal Ref.
  No. and Rev. (row identity) and the calculated columns. **No creating rows or revisions** in the app.
- On a later sync: if the Excel now holds the corrected value, the override is **resolved** automatically; if the Excel changed
  that field to another value, the row goes to a **correction conflicts** list where the Technical Manager chooses
  **keep correction** or **accept Excel**. Every step is in the audit trail.
- **Overdue Days exception:** Excel recalculates this value every day, so a change of the Excel Overdue Days never raises a
  conflict. An Overdue Days correction stays in effect until the row gets a Date Returned in the Excel (then it resolves
  automatically) or the Technical Manager withdraws it.
- Team decisions on the open details (ADR-0012): project custom fields are **not** correctable; a correction in conflict
  **stays in effect** until the Technical Manager decides; legacy rows include their source file in their identity.
- `ALLOW_LOG_EDITS` stays as a deployment kill switch, **default now `true`**; with `false`, no new correction is possible
  and existing corrections stay in effect.

### 11.3 Issues (Q10)
Area of Concern and Impact Log are **managed inside the app** (no Excel import). The issues module stays in the plan, scheduled
after the core screens.

### 11.4 Data entry (product owner, 16 Nov 2026 — D16)
All submittal data comes from the SharePoint sync; nothing is entered manually in normal use. Manual upload (unified or legacy
file) and Technical Manager corrections remain available as an emergency fallback; the import screen shows SharePoint sync first
and manual upload in a collapsed "fallback" section. Issues (Area of Concern, Impact Log) are created and edited in the app.

## 12. Amendment of 20 Nov 2026 — As Built, separate logs, subcontractor pages (D40–D42, ADR-0015)
- **Three log types.** Besides SD and MS, each project has an **As Built (AB)** log: its own file, data sheet `AB Log`, built on
  **exactly the Shop Drawing template** (same 29 columns, header cells C3–C6 / I3–I5, Lists, codes, L/S/X, review days I4/I5,
  overdue read as written, clear copy reminder, locations). Every SD rule in §4–§5 applies to AB unchanged; §2's "two log
  types" now reads "three log types (AB = SD template)". Unified files only: no legacy As-Built importer, no `LEGACY_SWITCH`.
- **Never combined (D40).** Shop Drawings, Materials and As Built are always shown separately on every page (register,
  portfolio and project dashboards, progress, subcontractors, exports, month-end reports) with a log switch, default Shop
  Drawings. There is no "Both logs" option and no combined total; §6's portfolio and §10's month-end figures are per log type.
  Month-end snapshots are frozen per project, month **and log type** (already so in ADR-0010), now including AB.
- **Subcontractor identity (D42).** Two names are the same subcontractor when equal after removing case, spaces and
  punctuation (`subcontractorKey`: "Al-Futtaim L.L.C." = "AL FUTTAIM LLC"); this replaces the "trimmed, case-insensitive"
  rule of §10.2 everywhere (Subcontractors tab, breakdown bars, filters). The displayed name is the most frequent spelling.
- **Subcontractor page (D42).** For the selected log type: their records across every project; a per-project list with
  their KPIs; per project their full KPIs and their figures side by side across projects with monthly progress (same
  summary/detail % rules as §10–11). Computed in `packages/domain` (`subcontractorDirectory`, `computeSubcontractorProfile`).

## 13. Amendment of 23 Nov 2026 — canonical disciplines, company-wide issues and lessons (D46, D48, ADR-0017)
- **9 canonical disciplines (D48).** GEN General / Project-wide · STU Structural · CIVIL Civil & Infrastructure · ARC
  Architectural · INT Interior Design · VET Vertical Transportation · LAN Landscape · BMU Façade · OT Others. Files may use
  **variants** (STR, ST → STU; CIV → CIVIL; AR → ARC; ID → INT; VT, VTR → VET; LA, LS → LAN; FAC → BMU), matched
  case-insensitively after trim. Codes, variants and the fallback (OT) are reference data
  (`docs/data/reference/disciplines.csv`), resolved by `resolveDiscipline` in `packages/domain`.
- §4 rule 8 now reads: Discipline is derived from Category (SD / AB) or Material Item (MS) via `Lists` (Default Discipline,
  any variant) and resolved to a canonical code; **no code → OT; a code nothing matches → OT + `UNKNOWN_DISCIPLINE`** so it
  can be fixed in Excel. Category / Group outside the Lists still show `?` with a warning. "8 disciplines" in §1–2 reads "9".
- Stored rows are re-classified from their stored inputs (inputs untouched, Excel stays master); frozen month-end snapshots
  keep their numbers and show stored codes through the same resolution.
- **Issues and lessons are company-wide (D46).** Area of Concern, Impact Log and Lessons learned have no project field,
  filter or heading; existing entries keep their stored project (hidden); deleting a project keeps them. Replaces the
  project link of §11.3.

## 14. Amendment of 15 Dec 2026 — month-end drafts, written report, issues that name projects (ADR-0010 A4, ADR-0017 A1)
- **Month-end.** On the 1st the month that just ended is drafted for every active project. An admin checks the figures, writes
  optional notes (technical issues and how they were solved, actions taken, impact) and confirms with one click for all logs.
  A draft nobody confirms is frozen automatically on the 6th. Replaces "closed manually by an admin only" of §10.8; what a
  closed month contains and the re-close rule (admin, reason, every version kept) do not change.
- **Issues** stay company-wide but may name one or more projects; a project's month-end report lists its issues raised or
  closed in that month. Replaces "no project field" of §13 for issues; lessons keep none.

## 15. Amendment of 15 Dec 2026 — how a subcontractor performs (ADR-0015 A1)
Computed in `packages/domain` (`computeSubcontractorPerformance`), one log at a time, on the filters of the page:
- **Their logs side by side.** The page shows Shop Drawings, Materials and As Built next to each other, each with its own
  figures. No total over the logs exists, in the app or in the API (D40).
- **Approved first time** = submittals whose Rev 0 came back A or B ÷ submittals whose Rev 0 came back A, B, C or D. E (for
  information) is no verdict; an unanswered Rev 0 and a terminated one (TR) are left out.
- **Review rounds** = highest submitted Rev. + 1 of a submittal, averaged over the submittals sent at least once. A planned
  resubmission is not a round yet.
- Both look at the submittals whose **latest** revision is in the selection (the same ones every other figure counts) and then
  at all their revisions, whatever the dates of these. A Rev 0 sent by another subcontractor is not theirs.
- **Rejection against target**: §5's rate against the target of the projects they work on; no verdict when these differ.
- **Place** = by approval rate (§5), highest first, among the subcontractors of the same log and selection with **at least 10
  latest submittals**; equal rates share a place, "(none)" is never ranked. With fewer the page says "Not ranked" and why. The
  number of submittals the place rests on is always shown.
- **Whole log**: the same four figures over every row of the log in the selection, to read theirs against.
- **Names merged by an admin** (ADR-0015 A2) count as one subcontractor in every live figure, filter and export, under the name
  the admin chose. The log keeps its own text, and months closed before the merge keep their figures.

## 16. Amendment of 15 Dec 2026 — look-ahead
Computed in `packages/domain` (`nextStepOf`, `isAhead`), a filter of the register (`lookAhead`), one log at a time:
- **To submit** = status NS with a planned date from today to 14 (or 28) days from today. **Due back** = status UR with a due
  date (date submitted + the project's review days) in the same window. Both look at latest revisions.
- A date that has passed is late, not ahead: those rows are counted by Late vs plan and Overdue and are linked, not listed.
  One exception: a due date that passed after the Excel was saved stays in **Due back**, because Overdue Days is read as it is
  in the file and does not count that row yet. It leaves the list when a newer file says it is overdue.

## 17. Amendment of 15 Dec 2026 — change against the previous month
The month-end report compares each log with **the newest closed month before it** (not always the month right before: a month
that was never closed is skipped). Counts are subtracted; the approval rate changes in percentage points. Both months are read
in their newest version, so re-closing the earlier month changes the comparison, never the frozen figures themselves.
Computed in `packages/domain` (`monthChange`). Also in the month's PDF and, as the sheet "Change", in its Excel export (ADR-0025).

## 18. Amendment of 15 Dec 2026 — what a file changed, and what to fix in it
Computed in `packages/domain` (`updatesSince`, `checkRows`, `lookAlikeSubcontractors`), one log at a time:
- **What changed** compares the values of the Excel files (ADR-0024), not corrections made in the app. "Latest file" is the newest
  file that changed the log; a file read again without a change is not one. Over several files a field counts once, from its
  first to its last value, and not at all when it came back to where it was. A row is listed once, under what says most: the
  consultant's answer, then a submission, then a moved planned date, then anything else. **Became overdue** is added to that:
  latest revisions that are overdue and whose due date passed in the period (Overdue Days stands still between
  two files, so it cannot tell).
- **To fix in the Excel** reads the Excel values too, so a correction in the app does not take a row off the list: the file is
  still wrong. It holds the warnings of the last sync and four checks of its own: a code without a Date Returned or Date
  Submitted (TR needs neither), a Date Returned without a code, and a row without any date. Latest revisions only, except a
  repeated Ref. and Rev. and an unreadable Rev., which decide which revision is the latest.
- **Counts are complete**: the number on a tab is the sum of its lists, and every counted row can be paged to (`pageGroups`). A row
  with two mistakes counts in both lists, and a changed row that also became overdue in both of its lists.
- **Every project** (17 Dec 2026): without a chosen project the page shows one line per active project with the number of rows in
  each list over 7 or 30 days (`countUpdates`, the same numbers as on the project's own page); the home page has one line for
  the log in view. "Latest file" belongs to one project.
- **Names that may be the same**: two subcontractor names one or two letters apart (the numbers in them equal), or equal without
  words like Trading or Contracting. Only a proposal; an admin joins them with the merge of ADR-0015 A2.

## 19. Amendment of 15 Dec 2026 — how long the consultant takes
Computed in `packages/domain` (`computeReviewTimes`), one log at a time, on the filters of the dashboard:
- **Review time** = Date Returned − Date Submitted in calendar days, over every answered revision, not only the latest: each was a
  review. TR was never reviewed. Answered without a usable pair of dates: left out and counted on the card.
- **In time** = answered within the review days of its own project: I4 for Rev 0, I5 for a resubmission. Shown for the first
  submission, the resubmissions and each discipline. Over several projects the allowed days are named only when they agree.
- Live figures only. A closed month keeps the figures it was frozen with, and has none of these.

## 20. Amendment of 16 Dec 2026 — a closed month shows its own last day (product owner)
Computed in `packages/domain` (`rowsAsAt`), for every way a month is closed (confirmed, automatic, re-closed, old months together):
- The figures and the row list of a closed month are those of the **last day of the month**, worked back from the dates in the
  log: what was submitted after that day was not submitted yet, what was answered after it is still Under review.
- A first submission sent later counts as Not submitted when it has a planned date; without one, and for a resubmission, the
  row is left out, and the revision before it is the latest one.
- Rows whose dates do not tell (a code without Date Returned, no dates at all) count as they are today.
- **Overdue** is calculated for that day (as for old-format logs): the Excel only knows the value of the day it was saved.
  On the live dashboards Overdue Days is still read from the Excel as it is.
- **The running month cannot be closed** (product owner, 16 Dec 2026). The Month-end page says from which day it can.

## 21. Amendment of 17 Dec 2026 — late answers and repeated rejections
Computed in `packages/domain` (`OVERDUE_AGES`, `matchesFlags`), from the figures the template already has:
- **How late the consultant is** (Look-ahead): the overdue rows by Overdue Days, 1 to 7, 8 to 14, 15 to 30, 31 or more. The four add up to the
  Overdue tile and each opens its rows in the Register.
- The Register's **Overdue only** counts as the Overdue tile does: a value left on a returned row is not overdue.
- **Rejected twice or more** (Register filter): submittals with code C or D in two or more of their revisions, whatever the latest answer is;
  the Status filter narrows it to what is still rejected.

## 22. Amendment of 17 Dec 2026 — is the Excel current, and does the app agree with it
- **Age of the Excel**: whole days since the file of a log was last saved, beside the saved time on the project banner. Amber after the
  project's own number of days (setting, default 7). Not for old-format logs, whose overdue days are calculated today.
- **Agrees with the Excel Dashboard** (ADR-0027): at import, Total, Approved, Under review, Revise / rejected, Overdue and Approval rate saved
  on the template's Dashboard are compared with the app's figures for the same file before corrections. The banner and the file page say that
  they agree, or name the figures that differ with both values. The app never changes a figure to match. Late vs plan is not compared.
- **Corrections in force**: the Corrections page lists what differs from the Excel on purpose, with sheet and row, as .xlsx too.
