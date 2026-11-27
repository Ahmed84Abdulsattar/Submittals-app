# Synthetic Shop Drawing fixture - plan

The Shop Drawing template has no sample rows, so the importer and QA tests use a synthetic log. This file is the row-by-row plan;
the expected results are in `sd-synthetic-expected.json` (same shape as `ms-sample-expected.json`, plus warnings, skipped rows and clear-copy flags).
The `.xlsx` itself is **generated later by the importer build step** (a script in `packages/importer` that reads this plan and writes the workbook
from the SD template structure). It is never hand-edited and contains no real project data.

## Header cells (sheet "SD Log")
| Cell | Value |
|---|---|
| C3 Project Name | Synthetic SD Fixture |
| C4 Project Code | SYN1 |
| C5 Client / C6 Consultant / I3 Main Contractor | Synthetic Client / Synthetic Consultant / Synthetic Contractor |
| I4 Review Days Rev 0 | **14** |
| I5 Review Days Resubmission | **7** (different on purpose: separates the Rev 0 and resubmission rules) |
| I6 | `=TODAY()` in the file; tests inject **report date 2026-10-19** and ignore it |

Rows start at 10. Row 8/9 headers exactly as the template. Lists sheet = the template's Lists (46 categories, codes, disciplines, location lists U-W).
Extra custom column **"Zone Lead"** in AD (right of Remarks), filled on rows 10 and 16 only.

## How the generator writes the cells
- Input columns as in the table (Ref, Rev, Category, Location 1-3, Planned, Submitted, Returned, Consultant Code, Clear Copy, No. of Sheets). Text-typed cells stay text (`'0'`, `15/09/2026`, ` b `, padded refs) on purpose.
- **Overdue Days (Z) is written as a plain value** exactly as in the "Overdue" column below (empty cell = blank). It is read as-is by the importer.
  Values follow the template formula (report date - Date Submitted - review period, only when not returned, only if > 0), except where the case column says the file is stale.
- Other calculated columns (SN, L/S, Discipline, Status, ...) may be written as values or formulas; the importer ignores them and recomputes.
- Rows not listed (blank rows) stay empty. Skipped rows are still written, so the import report lists them.

## Rules exercised
Review period: Rev 0 -> 14 days, resubmission -> 7 days. Overdue counts L rows with Overdue Days > 0. Late vs plan = L rows with status NS and report date > Planned date.
Mandatory per row (default of open question 4): Ref, Rev., Category, and Planned Submission Date or Date Submitted. Report date 2026-10-19.

## Rows
`Overdue` = cached value written in the file. `State` and `Status` are the expected importer results. Dates are ISO unless shown otherwise in backticks.

| Row | Ref (SYN1-SD-...) | Rev | Category | Location 1 · 2 · 3 | Planned | Submitted | Returned | Code | Clear Copy | Overdue | State | Status | Case |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 10 | `STR-0001` | 0 | 1.04 Concrete Works | P01 · Tower A · Zone-01 / B02-GF | 2026-01-05 | 2026-01-08 | 2026-01-20 | `A` |  |  | L | A | rev 0 approved A |
| 11 | `STR-0002` | 0 | 1.05 Reinforcement | P01 · Tower A · Zone-01 / B02-GF | 2026-01-26 | 2026-02-02 | 2026-02-16 | `C` |  |  | S | C | rev 0 C, superseded by rev 1 |
| 12 | `STR-0002` | 1 | 1.05 Reinforcement | P01 · Tower A · Zone-01 / B02-GF |  | 2026-02-25 | 2026-03-04 | `B` |  |  | L | B | rev 1 B, Clear Copy blank -> flag |
| 13 | `STR-0003` | 0 | 1.09 Structural Steel | P01 · Tower B · Core / L11-L20 | 2026-02-23 | 2026-03-02 | 2026-03-16 | `D` |  |  | S | D | rev 0 D (rejected), S |
| 14 | `STR-0003` | 1 | 1.09 Structural Steel | P01 · Tower B · Core / L11-L20 |  | 2026-03-30 | 2026-04-06 | `C` |  |  | S | C | rev 1 C, S |
| 15 | `STR-0003` | 2 | 1.09 Structural Steel | P01 · Tower B · Core / L11-L20 |  | 2026-04-15 | 2026-04-20 | `B` | Y |  | L | B | rev 2 B, Clear Copy Y -> no flag |
| 16 | `ARC-0004` | 0 | 3.04 Tiling | P02 · Tower A · Typical / L04-L20 | 2026-04-27 | 2026-05-04 | 2026-05-18 | `B` | N |  | L | B | B, Clear Copy N -> flag |
| 17 | `ARC-0005` | 0 | 3.01 Partitions | P02 · Tower A · Typical / L04-L20 | 2026-05-04 | 2026-05-11 | 2026-05-25 | `Code 2` |  |  | L | B | 'Code 2' -> B (normalised); Clear Copy blank -> flag |
| 18 | `ARC-0006` | 0 | 3.07 Ceilings | P02 · Tower B · Lobby / GF | 2026-05-25 | 2026-06-01 | 2026-06-10 | `e` |  |  | L | E | lower-case 'e' -> E (normalised) |
| 19 | `FAC-0007` | 0 | 2.01 Curtain Wall, Windows & Glazing | P03 – External · Tower C · North Elevation / L01-L20 | 2026-06-08 | 2026-06-15 |  |  |  | 112 | L | UR | UR since June, long overdue; 'Tower C' not in Lists -> location warning |
| 20 | `FAC-0008` | 0 | 2.02 External Cladding | P03 – External · Podium · South Elevation / L01-L20 | 2026-09-14 | 2026-09-20 |  |  |  | 15 | L | UR | UR rev 0, 29 days -> overdue 15 (p0=14) |
| 21 | `FAC-0009` | 0 | 2.02 External Cladding | P03 – External · Podium · South Elevation / L01-L20 | 2026-08-25 | 2026-09-01 | 2026-09-12 | `C` |  |  | S | C | rev 0 C, S |
| 22 | `FAC-0009` | 1 | 2.02 External Cladding | P03 – External · Podium · South Elevation / L01-L20 |  | 2026-10-05 |  |  |  | 7 | L | UR | UR resubmission, 14 days -> overdue 7 (pR=7); would be 0 with p0=14 |
| 23 | `ARC-0010` | 0 | 3.08 Doors & Ironmongery | P02 · Tower B · Typical / L04-L20 | 2026-10-05 | 2026-10-10 |  |  |  |  | L | UR | UR rev 0, 9 days <= 14 -> not overdue |
| 24 | `ARC-0011` | 0 | 3.08 Doors & Ironmongery | P02 · Tower B · Typical / L04-L20 | 2026-09-07 | 2026-09-14 | 2026-09-30 | `C` |  |  | S | C | rev 0 C, S |
| 25 | `ARC-0011` | 1 | 3.08 Doors & Ironmongery | P02 · Tower B · Typical / L04-L20 |  | 2026-10-10 |  |  |  | 2 | L | UR | UR resubmission, 9 days -> overdue 2 (pR=7); 0 under p0 |
| 26 | `ID-0012` | 0 | 3.13 FF&E and Furnishings | P02 · Tower A · Amenity / L03 | 2026-10-05 |  |  |  |  |  | L | NS | NS, planned 14 days ago -> late vs plan |
| 27 | `ID-0013` | 0 | 3.14 Signage & Wayfinding | P02 · Tower A · Lobby / GF | 2026-10-12 |  |  |  |  |  | L | NS | NS, planned 7 days ago -> late vs plan |
| 28 | `ID-0014` | 0 | 3.09 Joinery | P02 · Tower B · Lobby / GF | 2026-11-02 |  |  |  |  |  | L | NS | NS, planned in the future -> not late |
| 29 | `LAN-0015` | 0 | 5.03 Hardscape | P03 – External · External Works · Zone-03 / RF | 2026-10-19 |  |  |  |  |  | L | NS | NS, planned = report date -> delay 0 -> not late (boundary) |
| 30 | `LAN-0016` | 0 | 5.04 Softscape | P03 – External · External Works · Zone-03 / RF | 2026-07-27 | 2026-08-03 | 2026-08-12 | `TR` |  |  | X | TR | TR -> X |
| 31 | `LAN-0017` | 0 | 5.05 Irrigation | P03 – External · External Works · Zone-03 / RF | 2026-06-24 | 2026-07-01 | 2026-07-15 | `A` |  |  | L | A | A |
| 32 | `LAN-0018` | 0 | 5.04 Softscape | P03 – External · External Works · Zone-03 / RF | 2026-02-23 | 2026-03-02 | 2026-03-16 | `C` |  |  | S | C | rev 0 C, S (a higher rev exists even though it is X) |
| 33 | `LAN-0018` | 1 | 5.04 Softscape | P03 – External · External Works · Zone-03 / RF |  | 2026-04-01 |  | `TR` |  | 194 | X | TR | rev 1 TR -> X; this ref has no L row |
| 34 | `CIV-0019` | 0 | 5.01 Infrastructure & Utilities | Project-wide · External Works · General / ALL | 2026-03-30 | 2026-04-06 | 2026-04-20 | `3` |  |  | L | C | '3' -> C (normalised) |
| 35 | `CIV-0020` | 0 | 5.01 Infrastructure & Utilities | Project-wide · External Works · General / ALL | 2026-04-27 | 2026-05-04 | 2026-05-18 | `D` |  |  | L | D | D rejected, L |
| 36 | `CIV-0021` | 0 | 0.02 Coordination & General Drawings | Project-wide · Project-wide · General / ALL | 2026-06-29 | 2026-07-06 | 2026-07-20 | `1` |  |  | L | A | '1' -> A (normalised) |
| 37 | `GEN-0022` | 0 | 0.01 Site Logistics & Temporary Works | Project-wide · Project-wide · General / ALL | 2026-03-09 | 2026-03-16 | 2026-03-30 | `4` |  |  | L | E | '4' -> E (normalised) |
| 38 | `STR-0023` | 0 | 1.02 Piling & Foundations | P01 · Tower A · Zone-01 / B02-GF | 2026-05-18 | 2026-05-25 | 2026-06-08 | `W` |  |  | X | TR | i134 'W' -> TR (Q7 default) -> X |
| 39 | `STR-0024` | 0 | Foundations & Piles | P01 · Tower A · Zone-01 / B02-GF | 2026-08-25 | 2026-09-01 | 2026-09-15 | `B` |  |  | L | B | category not in Lists -> discipline OT (Others, D48) + UNKNOWN_CATEGORY warning; B, Clear Copy blank -> flag |
| 40 | `ARC-0025` | 0 | (blank) | P02 · Tower A · Typical / L04-L20 | 2026-09-01 | 2026-09-08 |  |  |  |  | skipped |  | SKIPPED: Category blank |
| 41 | `ARC-0026` | 0 | 3.03 Internal Plaster & Wall Finishes | P02 · Tower A · Typical / L04-L20 |  |  |  |  |  |  | skipped |  | SKIPPED: neither Planned Submission Date nor Date Submitted |
| 42 | `ARC-0027` |  | 3.03 Internal Plaster & Wall Finishes | P02 · Tower A · Typical / L04-L20 | 2026-08-26 | 2026-09-02 |  |  |  |  | skipped |  | SKIPPED: Rev. blank |
| 43 | `STR-0028` | 0 | 1.04 Concrete Works | P01 · Tower B · Zone-02 / L01-L10 | 2026-07-27 | 2026-08-03 | 2026-08-17 | `C` |  |  | L | C | duplicate Ref+Rev (1 of 2): both kept, both L (same rev) |
| 44 | `STR-0028` | 0 | 1.04 Concrete Works | P01 · Tower B · Zone-02 / L01-L10 |  | 2026-09-01 | 2026-09-14 | `B` | Y |  | L | B | duplicate Ref+Rev (2 of 2) |
| 45 | `ARC-0029` | 0 | 3.03 Internal Plaster & Wall Finishes | P02 · Tower A · Typical / L04-L20 | 2026-09-01 | 2026-09-08 |  | `Replied by Abdallah` |  | 27 | L | UR | unknown code text -> warning; code dropped, status falls back to UR; overdue 27 |
| 46 | `ARC-0030` | `A` | 3.07 Ceilings | P02 · Tower B · Lobby / GF | 2026-09-03 | 2026-09-10 | 2026-09-17 | `B` | Y |  | L | B | Rev 'A' non-numeric -> warning, Rev = 0 |
| 47 | `ARC-0031` | 0 | 3.07 Ceilings | P02 · Tower A · Lobby / GF | 2026-09-24 | 2026-10-01 |  |  |  |  | L | UR | UR 18 days > 14 but Overdue cell empty (stale file) -> read as 0 + OVERDUE_MISSING warning |
| 48 | `ARC-0032` | 0 | 3.03 Internal Plaster & Wall Finishes | P02 · Tower A · Typical / L04-L20 | 2026-09-30 |  | 12 |  |  |  | L | NS | Date Returned = serial 12 (1900-01-12) < 2000 -> ignored + warning; NS late 19 days |
| 49 | ` ARC-0034 ` | `0` | 3.05 stone & solid surface  | P02 · Tower B · Lobby / GF | 2026-08-10 | 2026-08-17 | 2026-08-31 | ` b ` | Y |  | L | B | Ref padded with spaces (trimmed), Rev text '0', category case/space-insensitive, ' b ' -> B, No. of Sheets 'n/a' -> warning |
| 50 | `ARC-0033` | 0 | 3.11 Bathroom Fit-out | P02 · Tower B · Typical / L04-L20 | 2026-09-08 | 15/09/2026 | 2026-09-29 | `A` |  |  | L | A | text dates (dd/mm/yyyy and ISO) parsed; A |
| 51 | `ARC-0035` | 0 | 3.05 Stone & Solid Surface | P02 · Tower B · Lobby / GF | 2026-12-01 |  |  |  |  |  | L | NS | NS future -> not late |
| 52 | `CIV-0036` | 0 | 5.01 Infrastructure & Utilities | Project-wide · External Works · General / ALL | 2026-09-15 | 2026-09-22 | 2026-09-18 | `B` | Y |  | L | B | Date Returned before Date Submitted -> warning; B |

Superseded (S) means a row with the same Ref and a higher Rev exists in the file; skipped rows do not count. Row 49 (ARC-0034) has a padded ref, so the trimmed ref `SYN1-SD-ARC-0034` is what is stored.
Row 33 (TR, no Date Returned) carries a cached Overdue of 194 on purpose: an X row must never count as overdue.

## Expected totals (report date 2026-10-19, rev0 = 14, resubmission = 7)
- Rows written 43; imported 40; **skipped 3** (rows 40, 41, 42: respectively Category / both dates / Rev.).
- Revision states: **L 31, S 6, X 3** (X = rows 30 `TR`, 33 `TR`, 38 `W`; S = rows 11, 13, 14, 21, 24, 32).
- Latest status counts: A 4, B 9, C 2, D 1, E 2, TR 0, UR 7, NS 6.
- **KPIs: total 31, approved 13, under review 7, revise/rejected 3, overdue 5, late vs plan 3, approval rate 13/31 = 0.4194.**
- Overdue rows (L, Overdue > 0): rows 19 (112), 20 (15), 22 (7, resubmission rule), 25 (2, resubmission rule), 45 (27).
- Late vs plan (L, NS, today > planned): rows 26 (14 d), 27 (7 d), 48 (19 d). Not late: row 28 (future), 29 (planned = today), 51 (future).
- Clear copy flags (L, status B, Clear Copy not Y): rows 12, 16, 17, 39 -> 4 flags.
- Warnings: 10 (see JSON `warningsByCode`): DUPLICATE_REF_REV x2, INVALID_DATE, INVALID_NUMBER, INVALID_REV, LOCATION_NOT_IN_LIST, OVERDUE_MISSING, RETURNED_BEFORE_SUBMITTED, UNKNOWN_CATEGORY, UNKNOWN_STATUS.
- Normalised statuses (info only, no warning): 7 (`Code 2`, `e`, `3`, `1`, `4`, `W`, ` b `).
- Monthly progress and cumulative approval rate: in the JSON (counts all revisions, skipped rows excluded).

## Notes for the test author
- Rows 19, 20, 22 and 25 show why Overdue must be read, not recomputed: tests that recompute with 14 days everywhere would miss rows 22 and 25.
- Row 45 (`Replied by Abdallah`) drops the unreadable code and falls back to UR (assumption, see import-mapping.md section 7).
- The two rows 43/44 with ref `STR-0028` rev 0 share the same upsert key; the importer keeps both (disambiguated by Date Submitted, then row order) and both are L (Excel's rule: no higher rev exists).
- Do not use this fixture for the "template dashboard equals app" test: that test uses the Material sample (`ms-sample-expected.json`).
