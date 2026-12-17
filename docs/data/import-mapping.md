# Import mapping: unified Shop Drawing / Material Submittal / As Built templates (profile v1)

Status: current from 20 Oct 2026. Replaces `import-mapping-i128-sep-log.md` (history only).
Sources: `docs/05-unified-template-brief.md` (rules), ADR-0007 (import contract), ADR-0008 (SharePoint sync),
`docs/data/unified-template-spec.md` (column dictionary and formulas), `docs/data/reference/*.csv` (Lists), `docs/diagrams/12-column-mapping.mmd`.
Open-question defaults are used everywhere below; each one is marked **[Qn]** so it can be changed when the answer arrives.

Module split (ADR-0009): `integrations/sharepoint` only fetches files (SourceFilesPort, Graph and manual-upload adapters, polling) and emits `SourceFileChanged`; the `importing` module owns SOURCE_FILE, SYNC_RUN, ROW_WARNING, the mapping profiles and this pipeline.
The importer is pure TypeScript (browser + Node, SheetJS). It never touches the DB and never writes to the Excel file.
Old project logs are imported by a separate, transitional set of **legacy profiles** (Technical Department answer to **[Q5]**): see `legacy-import-mapping.md`. They are manual-upload only and flagged `legacy`.
The alias lists below apply to the unified layout only (an engineer may have renamed a column); a raw i120/i121/... log is read only through its legacy profile.

## 1. Mapping profiles

| Profile id | Version | Log type | Sheet | Detected by |
|---|---|---|---|---|
| `unified-sd` | `v1` | `SD` (Shop Drawing) | `SD Log` | sheet name + header set (below) |
| `unified-ms` | `v1` | `MS` (Material Submittal) | `MS Log` | sheet name + header set (below) |
| `unified-ab` | `v1` | `AB` (As Built) | `AB Log` (also `As Built Log`, `As-Built Log`, `AsBuilt Log`, `As Built`, `As-Built`) | sheet name + header set (below) |

**As Built (D41, ADR-0015, 20 Nov 2026).** The As Built template is **exactly the Shop Drawing template**: the same 29 columns
(section 4.1), header row 9, data from row 10, project cells C3-C6 / I3-I5, review days I4 / I5, consultant codes, L/S/X,
mandatory fields and Overdue Days read as written. `unified-ab` is `unified-sd` with its own sheet, log type and id (plus a few
As Built aliases for the Submittal Ref. No. header). One AB log per project, synced and uploaded like SD / MS, counted separately.
There is **no legacy As Built profile**: an old-format log is SD or MS only, and the log-type choice for an undecided old log
never offers AB. Fixture: `fixtures/ab-synthetic-plan.md` / `ab-synthetic-expected.json`.

A profile is data (a TypeScript object exported by `packages/importer`), not code paths: header cells, header row, first data row, canonical fields with aliases,
required columns, mandatory-per-row fields, status table, lists blocks. A new template version adds a new profile; old profiles keep working (ADR-0007 #6).

Detection order: (1) pick the log sheet by name (`SD Log`, `MS Log` or `AB Log` and its aliases, case/space-insensitive; if more than one log sheet exists, the file is rejected as ambiguous `SHEET_NOT_FOUND`);
(2) read row 9 and match headers to the profile fields (section 3); (3) **v1 is recognised when at least 80% of the profile's v1 headers are matched AND every required column is present**
(SD and AB: 29 headers, MS: 32). Otherwise `PROFILE_NOT_RECOGNISED` (few matches) or `REQUIRED_COLUMN_MISSING` (matches ok, required missing). If a version cell is added to a later template it takes priority over the header set.
The workbook sheets `Logs Review`, `Category Mapping`, `Guide` are ignored. Only the log sheet and `Lists` are imported. The saved totals of the
`Dashboard` sheet are read only to compare them with the app's figures (ADR-0027); they are never used as figures.

## 2. Positions in the sheet (profile v1)

| Item | Position |
|---|---|
| Group labels | row 8 (ignored) |
| Header row | **row 9** **[Q2]** |
| First data row | **row 10**; read to the end of the sheet's used range (template pre-formats to row 1509). Blank rows are skipped, scanning does NOT stop at the first blank row. |
| Project Name | `C3` (text) |
| **Project Code** | `C4` (required; identifies the project, never the file name) **[Q3]** |
| Client / Consultant | `C5` / `C6` (text, optional) |
| Main Contractor | `I3` (optional) |
| Review days Rev 0 / Resubmission | `I4` / `I5` (integers >= 1, required) |
| Report date | `I6` is `=TODAY()`; **ignored**. The app uses its own current date (injectable in tests). |

Label cells (`A3`..`A6`, `G3`..`G6`) are not read, except as a sanity check: if `G4` does not contain "Rev 0" or `G5` does not contain "Resubmission" the importer adds the file warning `HEADER_CELL_LABEL_MISMATCH`
(a shifted layout is likely). Values that are formula cells are read from their cached value (SheetJS `v`).

A row is a **record candidate** when `Submittal Ref. No.` is non-blank after trim. A cell whose cached value is an empty string (formula returning `""`) is blank.
Excel error values (`#N/A`, `#REF!`, `#DIV/0!`, ...) in an input cell are treated as blank with a `FORMULA_ERROR` row warning; if the error is in a mandatory cell the row is skipped.

## 3. Header detection and normalisation

`normaliseHeader(text)`: Unicode NFKC; replace NBSP, tabs, line breaks by a space; map en/em dash and minus sign (`–`, `—`, `−`) to `-`; lower-case; remove `.`, `:` and `*`;
trim; collapse runs of spaces; collapse spaces around `-` and `/` (`"a - b"` equals `"a-b"`, `"a / b"` equals `"a/b"`). Column letters are never used.

Matching: for each canonical field, the normalised header must equal the normalised **canonical header** or one of its **aliases**. First match left to right wins; a second column matching the same field is
ignored with the file warning `DUPLICATE_HEADER` (it is kept as a custom field named by its header). Using an alias instead of the canonical header gives the info note `HEADER_ALIAS_USED`.
Blank header cells are ignored. A header that matches nothing is a **custom field** (section 6).

## 4. Canonical fields

**Kind**: `Input` = typed by the engineer and imported. `Calc` = Excel formula column; the cell is read but the value is **recomputed** in `packages/domain` and the file's value is discarded,
except `overdueDays` which is **read as-is** (ADR-0007 #4). `Ignored` = not stored. **Req** = column must exist in the header row (else file rejected). Aliases are normalised forms shown in plain text.

### 4.1 Shop Drawing (`SD Log`, 29 columns A-AC)

| Col | Canonical header (row 9) | Field | Kind | Req | Type | Aliases (unified layout only) |
|---|---|---|---|---|---|---|
| A | SN | `sn` | Ignored | - | - | sr no, s/n, sl#, submission no |
| B | Submittal Ref. No. | `submittalRef` | Input | yes | text, trimmed | sd submittal reference no, sd submittal referance no, shop drawing reference, sd ref#, submittal ref no, cover sheet transmittal no |
| C | Rev. | `rev` | Input | yes | int (section 7.4) | rev, revision, revision no, rev no |
| D | Latest / Superseded | `revisionState` | Calc | - | L/S/X recomputed | latest/supersede, latest/superseded, latest |
| E | Link to Folder | `folderLink` | Input | - | text/URL | link, link to folder |
| F | Discipline | `discipline` | Calc | - | derived from category | discipline, discpline |
| G | Category | `category` | Input | yes | text, matched to Lists | package, drawing type, sub package |
| H | Location 1 - Phase / Package / Cluster | `location1` | Input | - | text | location 1, phase/package/cluster |
| I | Location 2 - Building / Block | `location2` | Input | - | text | location 2, building/block, building |
| J | Location 3 - Zone / Part / Level | `location3` | Input | - | text | location 3, zone/part/level |
| K | Submittal Title / Description | `title` | Input | - | text | submittal title/description, description, shop drawing submittal subject, transmittal description |
| L | Drawing No. | `drawingNo` | Input | - | text | drawing number, shop drawing no, drawing ref no |
| M | Drawing Title | `drawingTitle` | Input | - | text | title, shop drawing description |
| N | No. of Sheets | `sheetCount` | Input | - | int >= 0 | no of sheets, number of sheets |
| O | Subcontractor | `subcontractor` | Input | - | text, trimmed (name matching case-insensitive) | sub-contractor, subcon, sub-cont, originator |
| P | Subcon Transmittal No. | `subconTransmittalNo` | Input | - | text | subcontractor transmittal no, subcon transmittal no |
| Q | Workflow Ref. | `workflowRef` | Input | - | text | workflow ref no, aconex ref no, unifier, wf ref no |
| R | Planned Submission Date | `plannedSubmissionDate` | Input | yes | date | planned date, planned submission |
| S | Date Submitted | `dateSubmitted` | Input | yes | date | submitted date |
| T | Submission Delay (days) | `submissionDelayDays` | Calc | - | recomputed | submission delay |
| U | Date Returned | `dateReturned` | Input | yes | date | reply date, received date |
| V | Consultant Code | `consultantCode` | Input | yes | status code (section 7.1) | consultant code, code |
| W | Status | `status` | Calc | - | recomputed | status |
| X | Status Description | `statusDescription` | Calc | - | from Lists by status | status description |
| Y | Days Under Review | `daysUnderReview` | Calc | - | recomputed | days under review, elapsed days |
| Z | Overdue Days | `overdueDays` | **Calc, read as-is** | yes | int | overdue days, over due, no of days over due |
| AA | Clear Copy | `clearCopy` | Input | - | Y / N / N/A | clear copy |
| AB | BBS | `bbs` | Input | - | text | bbs |
| AC | Remarks | `remarks` | Input | - | text | remark, remarks |

Derived (not columns): `discipline` from `category` via Lists (section 8); `group`/`groupCode` from `category`.

### 4.2 Material Submittal (`MS Log`, 32 columns A-AF)

| Col | Canonical header (row 9) | Field | Kind | Req | Type | Aliases |
|---|---|---|---|---|---|---|
| A | SN | `sn` | Ignored | - | - | sr no, sn |
| B | Submittal Ref. No. | `submittalRef` | Input | yes | text | material submittal reference no, material submittal referance no, submittal ref no, ms ref#, material submittal ref no |
| C | Rev. | `rev` | Input | yes | int | rev, revision, revision no, rev no |
| D | Latest / Superseded | `revisionState` | Calc | - | recomputed | latest/supersede, latest/superseded |
| E | Link to Folder | `folderLink` | Input | - | text/URL | link, link to folder |
| F | Discipline | `discipline` | Calc | - | derived | discipline, discpline |
| G | Group | `group` | Calc | - | derived | group, package |
| H | Material Item | `materialItem` | Input | yes | text, matched to Lists | material item |
| I | Material Description | `materialDescription` | Input | - | text | description, subject/description |
| J | Manufacturer | `manufacturer` | Input | - | text | manufacturer, supplier/manufacturer |
| K | Subcontractor | `subcontractor` | Input | - | text | sub-contractor, sub-cont, originator, subcontractor/supplier |
| L | Subcon Transmittal No. | `subconTransmittalNo` | Input | - | text | subcontractor transmittal no, supplier/sub-contractor ref |
| M | Date Received from Subcon | `dateReceivedFromSubcon` | Input | - | date | date received from subcon, received date from sub cont, date recvd subcon |
| N | Aconex / Workflow Ref. | `workflowRef` | Input | - | text | aconex ref no, workflow ref no, unifier no, wf ref no |
| O | Planned Submission Date | `plannedSubmissionDate` | Input | yes | date | planned date |
| P | Date Submitted | `dateSubmitted` | Input | yes | date | submitted date |
| Q | Submission Delay (days) | `submissionDelayDays` | Calc | - | recomputed | submission delay |
| R | Due Date | `dueDate` | Calc | - | recomputed = Date Submitted + review days (Rev 0 -> I4, else I5) | due date |
| S | Date Returned | `dateReturned` | Input | yes | date | reply date, received date |
| T | Consultant Response Ref. | `consultantResponseRef` | Input | - | text | consultant aconex #, aconex ref for status |
| U | Consultant Code | `consultantCode` | Input | yes | status code | consultant code, code |
| V | Status | `status` | Calc | - | recomputed | status |
| W | Status Description | `statusDescription` | Calc | - | from Lists | status description |
| X | Days Under Review | `daysUnderReview` | Calc | - | recomputed | days under review, elapsed days |
| Y | Overdue Days | `overdueDays` | **Calc, read as-is** | yes | int | overdue days, over due |
| Z | Next Action | `nextAction` | Calc | - | from Lists by status | next action |
| AA | Sample Required | `sampleRequired` | Input | - | Y / N / N/A | sample required, sample |
| AB | Sample Ref. / Location | `sampleRef` | Input | - | text | sample ref/location, sample reference |
| AC | Sustainability Review | `sustainabilityReview` | Input | - | text, list value | sustainability review, breeam/alpin review status, leed consultant response |
| AD | Transmittal to Subcon | `transmittalToSubcon` | Input | - | text | aconex ref forwarded to subcon, ref no to subcon |
| AE | Date Sent to Subcon | `dateSentToSubcon` | Input | - | date | date sent to subcon |
| AF | Remarks | `remarks` | Input | - | text | remark, remarks |

Derived (not columns): `category`, `groupCode`, `group`, `discipline` from `materialItem` via Lists (section 8).

### 4.3 Recalculated vs read (summary)

| Field | Treatment |
|---|---|
| `revisionState` (L/S/X), `status`, `statusDescription`, `nextAction`, `dueDate`, `daysUnderReview`, `submissionDelayDays`, `discipline`, `group` | recomputed from inputs + Lists + review days; the file's value is ignored, never compared |
| `overdueDays` | **read from the file as-is** (cached value). Empty -> 0. Not recalculated. File "last saved" time is stored with the import and shown beside Overdue figures. |
| `sn` | ignored (the app numbers rows itself) |

Rules for the recomputed fields are in `docs/05-unified-template-brief.md` section 4 (implemented once in `packages/domain`).
If the SD template's formulas are missing (rows 10-77 of the template copy), the importer is unaffected except that `overdueDays` is empty -> see `OVERDUE_MISSING`.

## 5. Required columns and mandatory-per-row fields

- **Required columns** (must exist as headers, else the whole file is rejected, last good data stays live): `submittalRef`, `rev`, `consultantCode`, `dateSubmitted`, `dateReturned`, `plannedSubmissionDate`, `overdueDays`, and `category` (SD) / `materialItem` (MS).
  A missing optional column gives the file warning `OPTIONAL_COLUMN_MISSING` (field empty).
- **Mandatory per row** **[Q4]**: `submittalRef`, `rev`, `category` (SD) / `materialItem` (MS), and (`plannedSubmissionDate` OR `dateSubmitted`). "Filled" means non-blank after trim in the **raw cell**
  (before date/number validation; `0` counts as filled). A row with a Ref but a missing mandatory value is **held for review** (D33, 19 Nov 2026; this replaces the earlier "skipped" rule): it is returned in `review[]` with reason `MISSING_MANDATORY` and the field names, is not counted anywhere until an admin accepts it, and is then imported as written (missing values empty, flagged `accepted_with_missing_data`; a missing Rev is stored as Rev 0). A decision is kept for a later file while Ref + Rev + the row's values are unchanged (`payloadHashOf`). Only a row **without** a Submittal Ref. No. is skipped.
  Rows without a Ref are not records and are not reported. The mandatory set is profile data, so the answer to Q4 changes one list.

## 6. Custom fields

Any header in row 9 that matches no canonical field or alias (typically to the right of Remarks, **[Q1]**) becomes a project custom field: key = the header text trimmed (original case),
value = cell text/number (dates as ISO `yyyy-mm-dd`), blank = absent. Rules: max 30 custom columns per file (extra ignored with `TOO_MANY_CUSTOM_COLUMNS`), key max 80 chars, value max 500 chars (truncated with warning).
The set of custom keys is stored per project and shown in the register. Custom columns never affect KPIs. A custom column that disappears from a later file is simply empty on re-import.

## 7. Value normalisation

All text: Unicode NFKC, trim, collapse internal whitespace runs (not for `remarks`/`title`, which only get trimmed); empty string = null.

### 7.1 Consultant code and status

Input to `consultantCode`: trim, collapse spaces, upper-case, then look up:

| Raw (after upper-case) | Code |
|---|---|
| `A`, `B`, `C`, `D`, `E`, `TR` | same |
| `UR`, `NS` (typed by hand) | same (accepted; status is then UR/NS) |
| `1` / `CODE 1` / `CODE1` / `CODE-1` / `CODE: 1` | `A` |
| `2` / `CODE 2` (also `Code 2`, `CODE 2`) | `B` |
| `3` / `CODE 3` | `C` (per legacy-logs: C, or D only if the consultant means rejected - never guessed) |
| `4` / `CODE 4` | `E` |
| `W` | `TR` (i134 Withdrawn = TR, **[Q7]** default; profile switch `withdrawnIsTR`) |
| blank | no code |
| anything else (e.g. `Replied by Abdallah`, `NOT IN USE`, `fyi`, `AWA`) | **row warning `UNKNOWN_STATUS`**; the code is dropped (null) |

Status = `consultantCode` if present; else `UR` if `dateSubmitted`; else `NS` if `plannedSubmissionDate`; else blank (the row is then in the Total and in no status, as in the Excel; since 16 Dec 2026).
**Assumption A1:** ADR-0007 #8 says "anything else -> warning, status = blank". The importer implements it as "the *code* is blank", so the status then falls back to UR/NS by dates.
(This keeps the row visible in the right bucket instead of dropping it from the KPIs; one line to change in the profile if a literally blank status is preferred.)
Normalised variants (everything except an exact `A-E/TR/UR/NS` match) are counted in the import report as `normalisedStatuses` (info, not a warning).

### 7.2 Dates

Date cells are accepted as: (a) JS Date from SheetJS (`cellDates: true`), always taken as the **calendar date in UTC parts** (no timezone shift; time-of-day dropped);
(b) a number treated as an Excel serial (1900 date system, honouring the workbook's `date1904` flag) - the "number-as-date" fix: numeric cells in date columns are converted even without a date format;
(c) text in `yyyy-mm-dd`, `dd/mm/yyyy`, `dd-mm-yyyy`, `dd.mm.yyyy`, `d-MMM-yyyy`, `d MMM yyyy` (day first; month names English, 3 letters or full; two-digit years are rejected).
**Validation:** the date must be a real calendar date and `2000-01-01 <= date <= 2100-12-31`; otherwise the cell is blank with row warning `INVALID_DATE` (field named). A serial like `12` (=1900-01-12) is therefore rejected.
Extra checks (warnings only): `dateReturned < dateSubmitted` -> `RETURNED_BEFORE_SUBMITTED`; `dateSubmitted` later than the report date + 1 day -> `FUTURE_DATE`.

### 7.3 Numbers and Y/N

Integers (`sheetCount`, `overdueDays`): number cells or text digits (trim, thousands comma allowed, `12.0` ok); non-integer or non-numeric -> value null (`overdueDays`: 0) with `INVALID_NUMBER`.
`overdueDays` empty -> 0 silently, EXCEPT when the row is UR and the file value is empty/non-numeric although the dates say it is past the review period (`dateSubmitted` + period < report date): then `OVERDUE_MISSING`
(stale file or missing formula). This is a consistency hint only; the 0 is used.
> The brief (section 4 rule 6) says "warning if the row is UR". Excel leaves the cell empty for a UR row that is not yet overdue, so warning on every such row would be noise; the narrower rule above is **Assumption A2**.

`clearCopy`, `sampleRequired`: `Y`/`YES` -> `Y`; `N`/`NO` -> `N`; `N/A`/`NA` -> `N/A`; blank -> null; other text -> kept as text with warning `VALUE_NOT_IN_LIST`. Clear-copy flag rule uses `!= "Y"`.

### 7.4 Rev.

Rev is compared numerically. Parse: number cell with integer value, or text matching `^\s*0*\d+(\.0+)?\s*$` -> that integer (`"0"`, `"00"`, `"1.0"`, `1`). The mandatory check happens first, so a **blank Rev. means the row is skipped** **[Q4]**;
(if Q4 removes Rev. from the mandatory set, blank/`0` -> 0, as the template's formulas treat them). **Assumption A3:** non-numeric text (`A`, `R1`, `Rev 2`) -> `INVALID_REV` row warning and Rev = 0
(row is kept; the warning tells the engineer to fix it. Skipping would silently drop a submittal, interpreting `R1` would be a guess). Negative values -> `INVALID_REV`, Rev = 0.

### 7.5 Reference numbers and keys

`submittalRef`: trim, collapse internal whitespace, keep case for display; comparison key = upper-case. Same Ref in different case or with stray spaces is the same submittal (Excel's COUNTIFS is case-insensitive).

## 8. Lists sheet

`Lists` is read by **block**, because several headers repeat (Category, Description). Each block starts at a header cell in row 1 and runs down until the first blank in its key column:

| Block | Header row 1 (columns in v1) | Feeds |
|---|---|---|
| Categories | `Seq`, `Category`, `Group`, `Group Code`, `Default Discipline` (A-E, 46 rows) | `category` list; `group`, `groupCode`, `discipline` for SD (by Category) and MS (via item's category). Column E (default discipline) is editable per project. |
| Material items (MS file) | `Category`, `Material Item`, `Group Code` (F-H, 191 rows) | `materialItem` -> `category` |
| Status codes | `Code`, `Description`, `Next Action` (J-L, 8 rows: A B C D E TR UR NS) | `statusDescription`, `nextAction` |
| Disciplines | `Discipline`, `Description` (N-O: GEN STR CIV ARC FAC ID VT LAN) | **ignored** (ADR-0017): the canonical set comes from the reference data, see 8.1 |
| Dropdown lists | `Latest / Superseded` (Q), `Y / N` (R), `Sustainability` (S) | value checks (`VALUE_NOT_IN_LIST`) |
| Location lists (SD only) | `Location 1 - ...` (U), `Location 2 - ...` (V), `Location 3 - ...` (W) | project location values for filters; check for `location1..3` |
| Level codes | `Level codes (reference)` (X) | reference only |

Lookups are case-insensitive after trim. Results:
- SD: `category` not in the list -> `discipline = OT` (Others), `group = "?"`, row warning `UNKNOWN_CATEGORY`. The row is still imported and counted.
- MS: `materialItem` not in the list -> `discipline = OT`, `group = "?"` (the template shows "Check item"), warning `UNKNOWN_MATERIAL_ITEM`.
- The category's Default Discipline is resolved through the reference variants (8.1); a value that does not resolve -> `OT` + row warning `UNKNOWN_DISCIPLINE` ("Discipline 'XYZ' is not in the list; counted as Others") on each row of that category, and one file warning `UNKNOWN_DEFAULT_DISCIPLINE` per distinct value (names = the categories).
- Location values outside the project's Location lists (when the list is non-empty) -> **accepted** with `LOCATION_NOT_IN_LIST` (Guide sheet: "Values outside these lists are accepted after a warning"). Same for `sustainabilityReview` -> `VALUE_NOT_IN_LIST`.
- A status code outside the 8 codes never comes from Lists; it is handled by 7.1.
- If `Lists` is missing or a block is unreadable: file warning `LISTS_SHEET_MISSING`, and the importer falls back to the **built-in v1 lists** (generated from `docs/data/reference/`). Categories/groups/items found in the workbook's Lists are upserted into the project's reference data (project-level override of defaults).

### 8.1 Disciplines (D48, ADR-0017)

Every row's discipline is one of the **9 canonical disciplines** of the template's reference set (`docs/data/reference/disciplines.csv`):
GEN · STU (variants STR, ST) · CIVIL (CIV) · ARC (AR) · INT (ID) · VET (VT, VTR) · LAN (LA, LS) · BMU (FAC) · OT Others (fallback).
- The discipline is still **derived** (Category / Material Item -> Lists column E), never read from the Discipline column F, and not from a Ref. No. segment.
- Resolution is the domain's `resolveDiscipline` (trim, case-insensitive, spaces collapsed; canonical code or any variant). Blank -> OT, no discipline warning; unknown -> OT + `UNKNOWN_DISCIPLINE`.
- The variants are **reference data passed into the importer** (`disciplines` option of `importUnified` / `importLegacy` / `importLegacyAuto`, and of `projectSettingsFromImport`); the default is the domain seed `UNIFIED_V1_DISCIPLINES`, which mirrors the CSV. A new variant is a data change, never an importer release.
- The template's own Lists use the old codes (GEN STR CIV ARC FAC ID VT LAN): all of them are variants, so the template imports with no discipline warning.

## 9. Revision state, identification and upsert

- **Identification of revisions:** every row is one revision; the same `submittalRef` on several rows is one submittal with several revisions (no group header rows exist in the unified templates; category/group come from Lists, not from section rows).
- **State** (recomputed, `packages/domain`): `X` if code is TR; else `S` if another imported row with the same Ref (case-insensitive) has a higher Rev; else `L`. A TR row at a higher Rev still makes lower revs `S` (as Excel does). Skipped rows do not take part.
  Duplicate Ref+Rev rows are both `L` (no higher Rev exists) - the report shows `DUPLICATE_REF_REV`.
- **Upsert key** (ADR-0007 #7): `(projectId, logType, upper(submittalRef), rev)`. When a file contains the same Ref+Rev more than once, each occurrence is disambiguated inside the key by `dateSubmitted` (ISO or empty) and then by its
  occurrence number in row order: key = `(project, logType, ref, rev, dateSubmitted, occurrence)`; both rows are kept and each gets `DUPLICATE_REF_REV`. Singletons use the short key so editing a date does not create a new record.
- **Re-import:** records present in the DB for that project + log type but absent from the new file are **soft-removed** (`removedAt`), not deleted; they return if they reappear. Records are idempotent: importing the same file twice changes nothing.
- **Project:** from `C4`. Unknown code -> the project is created with status **pending** (visible to admins only, left out of the portfolio until an admin approves it and assigns users — product owner D7, docs/05 §10.7); `C3/C5/C6/I3/I4/I5` update project attributes.
- **Safety holds** (need explicit confirm, never auto-applied): the new file would soft-remove more than 20% of the project's existing records (`MANY_ROWS_REMOVED`); the file has 0 records while the project has some (`EMPTY_FILE_WOULD_REMOVE_ALL`); more than 25% of the written rows were skipped (`TOO_MANY_SKIPPED`).
  An SD file with 0 rows for a new project (like the empty template) is valid: 0 records, no hold.

## 10. Report: warnings and rejections

Import result: `{ profile, project, records[], skipped[], warnings[], fileWarnings[], rejection?, summary }`. Row warnings have `{ row (Excel row number), code, field?, message }`.

**Row warnings** (row is imported unless stated): `UNKNOWN_STATUS`, `INVALID_REV`, `INVALID_DATE`, `INVALID_NUMBER`, `RETURNED_BEFORE_SUBMITTED`, `FUTURE_DATE`, `DUPLICATE_REF_REV`,
`UNKNOWN_CATEGORY`, `UNKNOWN_MATERIAL_ITEM`, `UNKNOWN_DISCIPLINE` (8.1), `LOCATION_NOT_IN_LIST`, `VALUE_NOT_IN_LIST`, `OVERDUE_MISSING`, `FORMULA_ERROR`, `VALUE_TRUNCATED`, `CORRECTION_CONFLICT` (sync only).
**Row skips** (not imported; listed in `skipped[]`): a row without a readable Submittal Ref. No. (`FORMULA_ERROR_IN_MANDATORY` on the Ref cell). **Rows held for review** (`review[]`, D33): `MISSING_MANDATORY` and `FORMULA_ERROR_IN_MANDATORY` on any other mandatory field. Legacy files keep the old skip rule.
**File warnings** (file imported): `HEADER_ALIAS_USED` (info), `DUPLICATE_HEADER`, `OPTIONAL_COLUMN_MISSING`, `CUSTOM_COLUMN_FOUND` (info, with names), `TOO_MANY_CUSTOM_COLUMNS`, `LISTS_SHEET_MISSING`,
`HEADER_CELL_LABEL_MISMATCH`, `PROJECT_CODE_PLACEHOLDER` (C4 looks like `iXXX`; the template's own sample uses it, so it is a warning only, never a rejection; ADR-0007 C1), `PROFILE_PARTIAL_MATCH` (80-95% of headers matched), `UNKNOWN_DEFAULT_DISCIPLINE` (a Lists Default Discipline that no canonical discipline or variant matches; counted as OT, 8.1).
**File rejections** (nothing is imported; last good data stays live; message is human-readable):

| Code | When |
|---|---|
| `FILE_UNREADABLE` | not an .xlsx, corrupt, password-protected, or over the size limit (50 MB) |
| `SHEET_NOT_FOUND` | no `SD Log` / `MS Log` / `AB Log` sheet, or more than one present |
| `HEADER_ROW_EMPTY` | row 9 has no text cells |
| `PROFILE_NOT_RECOGNISED` | fewer than 80% of the v1 headers matched |
| `REQUIRED_COLUMN_MISSING` | one or more required columns absent (names listed) |
| `PROJECT_CODE_MISSING` | `C4` blank **[Q3]** |
| `PROJECT_CODE_MISMATCH` | the upload/sync target expects another project code than `C4` |
| `REVIEW_DAYS_INVALID` | `I4` or `I5` blank, non-integer or < 1 |

**Holds** (need confirm): `MANY_ROWS_REMOVED`, `EMPTY_FILE_WOULD_REMOVE_ALL`, `TOO_MANY_SKIPPED`, `LEGACY_SWITCH { legacyRowsToRetire }` (the project's first unified file arrives while active legacy rows exist for that project + log type; after an admin confirms, the legacy rows are retired: kept as history, excluded from KPIs; see `legacy-import-mapping.md` section 1).

**Legacy upload (transitional, `kind: legacy` profiles, admin picks the profile; see `legacy-import-mapping.md`):** extra rejections `LEGACY_PROFILE_REQUIRED`, `LEGACY_PROFILE_NOT_RECOGNISED`, `LEGACY_UPLOAD_REFUSED`; skip reason `MEP_EXCLUDED`; row warnings `UNKNOWN_DISCIPLINE`, `MIXED_DRAWING_STATUS`, `MIXED_DRAWING_VALUES` (SD drawing rows combined per Ref + Rev; the record carries `drawings[]`); file warnings `LEGACY_FILE`, `CATEGORY_NOT_TRACKED`, `HELPER_COLUMNS_IGNORED`. Record fields: `source` (`UNIFIED`|`LEGACY`), `sourceFileId`, `retiredAt`, `overdueSource` (`EXCEL`|`CALCULATED`), `drawings[]` (legacy SD only).

**Correction conflict (row warning `CORRECTION_CONFLICT`, with a `details` object):** raised by the `importing` pipeline when applying a sync and a field has a TM-only correction override (Q9) whose Excel value changed in the new file. `details = { field, excelOld, excelNew, correctionValue }`. The override stays in force until a TM user resolves it (keep the correction, or accept the Excel value). Unchanged Excel values never raise it.

## 11. Data profile of the real inputs (unified templates, 20 Oct 2026)

Profiled with a read-only script on the two files in `source-data/unified/` (never committed).

| | Shop Drawing template | Material template |
|---|---|---|
| Sheets | Dashboard, SD Log, Lists, Logs Review, Category Mapping, Guide | Dashboard, MS Log, Lists, Logs Review, Guide |
| Header row / first data row | 9 / 10 (pre-formatted to 1509) | 9 / 10 (pre-formatted to 1509) |
| Data rows | **0** (formulas only from row 78: copy mistake, no workaround) | **51** (rows 10-60, sample data) |
| Project code (C4) | `iXXX` placeholder | `iXXX` placeholder |
| Review days I4 / I5 | 14 / 14 | 14 / 14 |

Material sample (51 rows, report date 2026-10-19): Rev 0 = 40, Rev 1 = 8, Rev 2 = 3 (stored as numbers). States L 40 / S 11 / X 0.
Status over all rows: B 22, C 9, UR 7, NS 6, A 3, E 3, D 1. **Latest rows only:** A 3, B 22, C 3, E 3, UR 3, NS 6 (total 40).
Latest by discipline (canonical codes, ADR-0017): STU 9, BMU 9, LAN 6, ARC 5, GEN 4, INT 4, VET 2, CIVIL 1. By group: Structure 9, Facade 9, Fit-out 9, Landscape 7, General 4, Specialist 2.
35 distinct material items, 15 subcontractors, 9 manufacturers; Date Submitted from 2025-10-15 to 2026-10-10; Sample Required Y 40 / N 11; Sustainability Compliant 25 / N/A 15 / Pending 11.
Cached Overdue Days exist on rows 46, 48, 49, 51, 52, 53 (24, 32, 12, 30, 17, 16); only rows 46 and 52 are `L` (the others are superseded `S` rows with a stale UR status), so the dashboard counts overdue = 2 (`ms-sample-expected.json`). Superseded rows must never count.

Acceptance values: `docs/data/fixtures/ms-sample-expected.json` (total 40, approved 25, under review 3, revise/rejected 3, overdue 2, late vs plan 2, approval rate 62.5%, plus monthly progress) and
`docs/data/fixtures/sd-synthetic-expected.json` (planned in `sd-synthetic-plan.md`; the workbook is generated by the importer build step).
