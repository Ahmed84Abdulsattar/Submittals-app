> **Superseded by import-mapping.md (unified templates v1). History only — describes the old i128 September log that packages/importer currently reads.**

# Import mapping: September workbook to platform records

Source: `source-data/i128 - Engineering Log - Sep.xlsx` (never committed). Implementation: `packages/importer`
(pure TypeScript + SheetJS, runs in the browser and in Node). Domain types: `packages/domain`.
Items marked **[CONFIRM]** need an answer from the technical department.

Reproduce the profile: `node packages/importer/scripts/profile.mjs "source-data/i128 - Engineering Log - Sep.xlsx"`.
The commit-safe test fixture is made by `node packages/importer/scripts/make-fixture.mjs` (section 9).

## 1. Sheets

The file has 13 sheets (the brief says 15; only these are present).

| Sheet (exact name) | Used | Becomes |
|---|---|---|
| `Shop Drawing log` (A1:APY1403) | yes | Submittal, type SHOP_DRAWING; Package |
| `Material log` (A1:ADV633) | yes | Submittal, type MATERIAL; Package |
| `Detailed Summary` (A1:AE72) | yes | Subcontractor (24 lines); report date |
| `Area of Concern ` (trailing space, A1:Y14) | yes | Issue, type CONCERN |
| `Impact Log` (A1:K174) | yes | Issue, type IMPACT |
| `Progress Comparison` (A1:T65) | yes, section 1 only | ProgressPoint (workbook-summary trend, 5 months) |
| `Dashboard`, `Overall Enginnering Summary` (sic), `Audit Report Charts`, `New Form Audit Report Charts ` | no | Computed by the app (KPIs). `Overall Enginnering Summary` holds 6 `#DIV/0!` cells; never read |
| `Index`, `Sheet1` | no | Navigation / scratch. `Sheet1` holds 58 `#NAME?` and 1 `#REF!`; never read |
| `Organization Chart` | no | Users and roles are created in the app (identity), not imported |

Sheet names are matched ignoring case and repeated or trailing spaces. A missing log sheet is an error; a missing
other sheet is a warning.

## 2. Reading the file

- Dates are read as Excel serial numbers (SheetJS `cellDates` off) and converted by the importer: serial 46295 = 2026-09-30.
  A text date `dd.mm.yyyy` or `yyyy-mm-dd` is also accepted. Serials outside 20,000 to 80,000 are not dates.
- The logs are 800-1,100 columns wide but only A to P hold data (15 columns have values). Reading is capped at 64 columns.
- Formula error cells (`#DIV/0!`, `#NAME?`, `#REF!`) are read as an error value, never as text or a number; in a cell the
  importer needs they produce a `FORMULA_ERROR`.
- Empty strings and whitespace-only cells are empty.

## 3. Header row detection

The heading row is found by content, not position: the first of the first 25 rows that contains every required heading
(compared lower-case with punctuation and repeated spaces removed). Shop Drawing log: row 6. Material log: row 5.
Columns are then located by heading, so inserted or moved columns are tolerated.

Both logs share one layout. Required headings are marked.

| Excel column | Heading | Field | Rule |
|---|---|---|---|
| A | `INNOVO Reference` | `reference` | required, text, trimmed |
| B | `Rev` | `revisionNo` | required, integer >= 0 |
| C | `discipline` / `Discipline` | `disciplineCode` | required, resolved against the project discipline list (aliases: AR -> ARC) |
| D | `Building` | `buildingCodes[]` | optional; see section 5 |
| E | `Description` | `title` | required |
| F | `Status` | `statusCode` | required, only B / C / UR (project status codes) |
| G | `Plan submission date` | `plannedSubmissionDate` | optional date; empty on every row of Sep |
| H | `Submitted On` | `submittedAt` | date; empty gives a warning |
| I | `Responded  On` | `respondedAt` | optional date |
| J | `Days Elapse` | not stored | computed (respondedAt or today minus submittedAt) |
| K | `Total no of submittals` | not stored | used only to recognise a Grand Total line |
| L..P | Planned / Submitted / Approved / Revised and Resubmit / Pending with Engineer | not stored | 0/1 flags derived from the status |

Rows 1 to 5 above the headings (project, client, consultant, "Printed on") are not imported; project parties are
project data. The printed dates disagree (Shop Drawing log "Printed on" 2026-07-29 in H3, date 2026-09-30 in P5/G5): not used.
The report date comes from `Detailed Summary` (first date in the top rows: 2026-09-30).

## 4. Row classification (after the heading row)

| Class | Test | Result |
|---|---|---|
| blank | all cells empty | ignored (counted) |
| **data** | reference **and** status present | one submittal (or errors) |
| summary | reference present, no status, `Total no of submittals` is a number | "... Grand Total" line: ignored, closes the current package |
| group heading | reference text present, no status, no total number | starts a package (below) |
| orphan | no reference, but a status or a description | **error** (never dropped silently) |
| stray | anything else with a value (Material row 483 holds only `J = 0`) | ignored with a warning |

Every data row counts as one submittal; section headings and totals are not submittals.

### Group headings to packages

- Package name = the heading text; id = `sd-<slug>` or `mat-<slug>` (e.g. `sd-block-work`, `mat-fit-out-package`), stable across re-imports.
- A heading directly followed by another heading ("Domestic Packages" then "Miscellanies Mobilization Layouts & Site layout")
  is a parent label: only headings that have at least one submittal become packages (Sep: 35 packages).
- A Grand Total line closes the package; rows after it (until the next heading) have `packageId = null`.
- Package scope is **data** (`ImportOptions.directPackages` per log; i-128 in `src/i128.ts`): the listed packages are DIRECT,
  everything else is DOMESTIC_SUBCON. DIRECT for Shop Drawing: Miscellanies Mobilization Layouts & Site layout, Concrete Dimension
  Drawings, Reinforcement Drawings, BLOCK WORK, Screed, FINISHING SCHEDULE Drawings, Tile layout Drawings; Material: Domestic Material.
  **[CONFIRM]** The log calls its first group "Domestic Packages" although `Detailed Summary` lists those under INNOVO's own scope, so
  the label cannot be used. PROVISIONAL_SUM does not occur in the workbook.
- `Package.subcontractorId`: the logs do not name the subcontractor. A DOMESTIC_SUBCON package is linked to the domestic subcontractor whose
  `Detailed Summary` activity matches the package name (words like Package/Drawings/Work ignored, e.g. "Post Tension Drawings" to "Post Tension"),
  only when exactly one matches. Sep: 24 of 27 domestic packages link. **[CONFIRM]** the real assignment.

## 5. Normalisation rules

| Input | Rule | Examples in Sep |
|---|---|---|
| any code | trim, upper-case | `"AA "` -> AA, `"pw"` -> PW |
| discipline | alias from the project list | `AR` -> ARC (2 Material rows) |
| Rev | number, or text of an integer, or a number with .0 -> int; blank is an error (never defaulted to 0) | 17 Shop Drawing rows hold text `"1"`, `"2"`, `"3"` |
| Building | split on `&`, `,`, `/`, `+`, `and`; every part resolved against the project building list | `"B2 & B3"` -> [B2, B3] (2 rows) |
| Building `All` | expands to every building of the project (26 in i-128) | 47 Material rows |
| Building empty | `[]` (valid: 467 Material rows) | |
| Status | trim, upper-case, must be in the project status list | B / C / UR only |
| Dates | Excel serial or text date -> ISO `YYYY-MM-DD` | |
| Title | trimmed, inner line breaks kept | |

Building and discipline lists come from `ProjectSettings` (data). The 26 building codes found in the log equal the seed list;
the brief's "31 codes" is not borne out by the log rows.

Impact Log buildings are free text (`"AC - AB - B2 - B3 - DT"`, `"B1 CH - B2 CH - B3 CH & MK"`, `"Landscape"`): only tokens that are
building codes are kept; other words are not buildings.

Numbers shown as dates (`1900-01-21` = 21) occur in `Detailed Summary` (planned start / completion columns `J`, `T`).
Those columns have no domain field and are not read. In the column that is read (actual awarding date) such a value gives
warning `DATE_AS_NUMBER` and is not used.

## 6. Revisions and idempotency

- A revision is its own row: same `reference`, higher `Rev`, new `Submitted On`. Rows are linked by `reference`; every row counts as a submittal.
- Identity of a row across imports = `reference | revisionNo | submittedAt` (`submittalMatchKey` in `@innovo/domain`).
- The same reference and Rev **can occur twice** with different dates: 5 pairs in the Shop Drawing log
  (`...STR-DWG-082` rev 1 rows 114/125, `...ARC-DWG-233` rev 1 rows 633/653, `...ARC-DWG-108` rev 1 rows 1002/1061,
  `...INT-DWG-046` rev 2 rows 1189/1241, `...INT-DWG-048` rev 1 rows 1211/1323). All 5 are kept (dates differ).
- Two rows with the same key inside one file: the second is rejected (`DUPLICATE_KEY`). None in Sep.

## 7. Error and warning catalogue

Every finding has `sheet`, `row` (Excel, 1-based), `column` (letter), `field` (heading), `code`, `reason`. One entry per bad cell; a row with
several bad cells has several entries and is counted once as rejected. Rejected rows never stop the import.

| Code | Kind | When |
|---|---|---|
| `MISSING_REFERENCE` / `MISSING_REVISION` / `INVALID_REVISION` | error | blank reference or Rev; Rev not an integer |
| `MISSING_DISCIPLINE` / `UNKNOWN_DISCIPLINE` | error | blank, or not in the project list (after aliases) |
| `UNKNOWN_BUILDING` | error | a building part not in the project list |
| `MISSING_STATUS` / `UNKNOWN_STATUS` | error | blank, or other than B / C / UR (e.g. `NS`) |
| `MISSING_TITLE` | error | blank description |
| `INVALID_DATE` / `FORMULA_ERROR` | error | not a date; the cell holds `#DIV/0!` etc. |
| `DUPLICATE_KEY` | error | same reference + Rev + Submitted On twice in the file |
| `TOO_MANY_ROWS` | error | sheet longer than 50,000 rows (see Upload limits) |
| `MISSING_TABLE` | error / warning | heading row not found; sheet missing (error for the two logs, warning for the others) |
| `RESPONDED_BEFORE_SUBMITTED` | warning | row imported as is |
| `MISSING_SUBMITTED_DATE` | warning | row imported with `submittedAt = null` |
| `UNRECOGNISED_ROW` | warning | row with values but nothing the importer can use |
| `DATE_AS_NUMBER` | warning | number displayed as a date |

## 8. Profile of the real file (counted from log rows)

| | Shop Drawing log | Material log | Total |
|---|---|---|---|
| Rows below the heading | 1,397 | 628 | |
| data rows (reference + status) | 1,192 | 514 | 1,706 |
| blank rows | 158 | 79 | |
| group headings | 23 | 17 | |
| Grand Total lines | 22 | 17 | |
| orphan (status/description, no reference) / stray | 2 / 0 | 0 / 1 | |
| **imported submittals** | **1,192** | **503** | **1,695** |
| rejected rows (2 orphans; 11 data rows without Rev and Discipline) | 2 | 11 | 13 |

| Status of imported rows | Shop Drawing | Material | Total |
|---|---|---|---|
| B Approved | 1,128 | 486 | 1,614 |
| C Revise & resubmit | 20 | 11 | 31 |
| UR Under review | 44 | 6 | 50 |

This matches docs/01-domain-brief.md section 5 exactly.

Shop Drawing, by discipline: ARC 501 / STR 435 / INT 217 / LS 33 / OT 6.
Material, by discipline: ARC 222 (+2 written `AR`) / INT 117 / LS 53 / STR 108 / OT 1.
Shop Drawing, by building (data rows, as written): AC 170, B2 146, B3 145, AB 120, BB 77, AA 62 (+1 `"AA "`), PW 59 (+1 `"pw"`), GS 51, CL 50,
AT 44, B1 43, GY 41, DT 30, MK 27, MG 23, EG 22, FT 21, IP 19, ETS 17, PR 5, GE 4, PS 4, VA 3, SA 3, `B2 & B3` 2, GF 1, IN 1.
Material, by building: empty 467, `All` 47.
Rev stored as number 1,175 / text 17 (Shop Drawing); number 503 / empty 11 (Material).

Other sheets: 5 concerns (2 Closed, 3 Open); Impact Log 59 issues (Title present; 106 placeholder lines hold only a pre-numbered `Sr`);
24 subcontractor lines (7 INNOVO scope Shop Drawing activities, 1 INNOVO domestic material line, 16 domestic subcontractors);
5 progress months (April, May, June, July, September; August is missing in the source).

### The 13 rejected rows (30 error entries) and 4 warnings

| Sheet | Rows | Entries | Cause |
|---|---|---|---|
| Shop Drawing log | 819, 820 | 4 each | no reference, Rev or discipline; status `NS` (not submitted): "Wall Mounted Handrails", "Fence Access Door to Pump Room" |
| Material log | 204, 205, 210 to 216, 441, 449 | 2 each (`MISSING_REVISION`, `MISSING_DISCIPLINE`) | complete rows (reference, description, status B, both dates) with **no Rev and no Discipline** |

**[CONFIRM] The 11 Material rows.** They carry a status B and both dates, so the workbook's own summary counts them
(Detailed Summary Material approved 497 = 486 + 11; Material total 513 is close to 503 + 11). The brief's accepted app total of 503
excludes them, and the importer excludes them because Rev and Discipline are mandatory: it does not invent Rev 0 or read the
discipline out of the reference. If the technical department wants them counted, fill Rev and Discipline in the log (the file
reports each row), or decide on a default. This is very probably most of the "extra ~25 items" in docs/01 section 5.
The Shop Drawing summary differs too (1,207 total / 1,140 approved vs 1,192 / 1,128 from the rows) and no rows explain it.
= 13 left) is not explained by the rows.

Warnings (4 in total, the same on the real file and on the anonymised fixture; the app preview shows all 4):
- Shop Drawing row 73 (`Responded On` 2025-11-15 before `Submitted On` 2025-12-04, imported as is);
- Material row 483 (only `J = 0`, ignored);
- Impact Log rows 33 and 50 (`Issue Date` holds the text "Not required", `INVALID_DATE` as a warning: the issue is imported with no issue date).
Earlier versions of this section listed only the two log warnings because they counted the log sheets alone; the two Impact Log
text dates were always there.

### Upload limits (security review S-M1)

The workbook is untrusted input. `packages/importer/src/limits.ts` exports the limits and typed codes; the file picker pre-checks `MAX_IMPORT_BYTES`.

| Code | Where | When |
|---|---|---|
| `FILE_TOO_LARGE` | thrown as `ImportLimitError` | file larger than `MAX_IMPORT_BYTES` (15 MB; the real file is about 1 MB) |
| `NOT_XLSX` | thrown as `ImportLimitError` | no zip signature (`PK 03 04`), or the archive cannot be parsed |
| `TOO_MANY_ROWS` | error entry in `errors` | a sheet has more than `MAX_ROWS_PER_SHEET` (50,000) rows; the rest is not read |

Only the six known sheets are parsed, with `sheetRows` capped (so a crafted `A1:XFD1048576` dimension costs nothing),
and with formulas, HTML, styles, VBA and rendered text switched off. Columns stay capped at 64.
The export (`writeSubmittalsWorkbook`) prefixes text cells that start with `=`, `+`, `-`, `@`, tab or CR with an apostrophe (`safeText`).

## 9. Anonymised test fixture

`packages/importer/test/fixtures/i128-sep-anon.xlsx` (about 330 KB) is **built, not copied**: `scripts/make-fixture.mjs` writes a new
workbook with only the six sheets above and only the columns the importer reads, at the same row numbers.

Kept exactly: statuses, revisions (including text revs), discipline and building codes (including `"AA "`, `"pw"`, `B2 & B3`, `All`, `AR`),
all dates, all numbers and the row structure (group headings, Grand Totals, blank rows, the 2 `NS` rows, the 11 rev-less rows).
Group headings and totals are kept: they are generic trade names ("BLOCK WORK", "Landscape - Package").
Replaced: descriptions (`SD item N` / `MAT item N`), the project number in references (`23772210` -> `99999999`), project, client and
consultant text (`Test project`), subcontractor names (`Subcontractor N`); activities (generic trade names such as `Post Tension`) are kept so packages still link to subcontractors, concerns, parties and suggestions,
Impact Log titles, letter references, EI numbers, comments, activities and originators (`Impact item N`, `Letter ref N`, ...).
Progress Comparison keeps section 1 (generic metric names and the summary numbers) and drops the trade breakdown.

How it is checked: (1) the script collects every replaced original free-text string (3,506) and fails with exit code 1 if any
still occurs in the output, as a whole cell or, for strings of 12+ characters, inside a cell (cells copied verbatim as generic labels
are excluded); (2) the distinct strings of the output were listed and reviewed by hand: only headings, trade/package names,
codes and the placeholders above remain; (3) the acceptance test runs on the fixture and must give 1,192 / 503 / 1,695.
The raw workbook is never copied anywhere except being read from `source-data/`.

## 10. Decisions to confirm

1. The 11 rev-less Material rows (section 8): count them (give them Rev and Discipline) or keep them out.
2. Package scope per group and the package to subcontractor link (section 4).
3. `NS` rows (not yet submitted, no reference): they are errors now. Alternative: import them as planned rows (`statusCode = null`) once they have a reference.
4. Impact Log `Status` and `Risk` keep the workbook wording; 20 of 59 impacts have no status and read `Not specified`.
5. Progress Comparison gives only Total and Approved per month; no rejected / under review figures exist for April to July.
