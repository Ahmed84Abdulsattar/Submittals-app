# Legacy import mapping (transitional): old project logs to unified records

Status: draft for review, 20 Oct 2026. Decision: Technical Department answer to Q5/Q6: "if possible, for the current situation only, the system imports the old format; old revisions to appear".
Companions: `import-mapping.md` (unified v1, ADR-0007), `legacy-logs.md` (findings, status and location tables), `reference/sd-category-mapping.csv`, `fixtures/legacy-expected.json` (expected results of this mapping).
Source files: `source-data/legacy/` (gitignored, read-only profiling on 20 Oct 2026). Never commit them; tests use anonymised extracts.

> **Changed 18 Nov 2026 (product owner D23, ADR-0011 A3): legacy logs of any project.** The profiles below stay the
> built-in profiles of the six known projects, and their expected results are unchanged. "The admin picks the profile; never
> auto-detected" and `LEGACY_PROFILE_REQUIRED` (sections 1-2) are superseded. Mapping order: the project's built-in profile,
> then the project's saved legacy profile (header fingerprint), then **generic detection**. Generic detection finds sheet,
> header row, log type and columns from the union of the header synonyms of all profiles and uses the shared value maps of
> sections 4-7. An unmapped required field, or a tie, gives `LEGACY_MAPPING_REQUIRED`: an admin maps the columns once in the
> app, and the mapping is saved (versioned, audited) as the project's legacy profile. The data team documents the synonym
> union and the detection scoring in a new section of this file.

## 1. Scope and lifecycle

| Rule | Value |
|---|---|
| Purpose | Bring the history of the existing project logs into the platform until each project switches to the unified templates. Transitional: removable without touching the unified path. |
| Mechanism | **Legacy mapping profiles** using the ADR-0007 mechanism with `kind: "legacy"`, one or more per project + log type + source format. Ids: `legacy-<project>-<sd|ms>[-<variant>]-v1`. Profiles are data in `packages/importer` under a separate `legacy/` folder so they can be deleted together when the legacy importer retires (ADR-0011). |
| Input | **Manual upload only** (never SharePoint sync). Several files per project and log type are allowed (i121 MS: 2 sheets; i125: P08&P09, P13, Watermaster). |
| Project | The legacy files have no Project Code cell. An admin picks **project + log type + profile** at upload; the profile is **never auto-detected** (no profile chosen -> `LEGACY_PROFILE_REQUIRED`). A workbook with several log sheets is imported one profile at a time. |
| Revisions | **All revisions** are imported (Q6). L / S / X is recomputed by `packages/domain` (not copied from the file's own L/S column), with revision group = Ref (same as unified). |
| MEP | Rows of MEP disciplines or categories are **excluded** (not imported, counted in the report as `mepExcluded`). |
| Records | `source = LEGACY` (unified rows: `UNIFIED`). **One record per submittal** (Q11): SD drawing rows are combined per Ref + Rev (section 3.6). Identity `(project, logType, sourceFileId, ref, drawingNo, rev)` (ADR-0011 A1; for combined SD records `drawingNo` is the first drawing's, and (ref, rev) is unique in the file). Uploading with "replace file X" replaces that file's rows. L / S / X is computed across **all** legacy rows of the project + log type. |
| Overdue | Legacy logs have no usable Overdue Days column: **calculated** by `packages/domain` with the **project settings'** review days and the report date, only for rows whose effective status is UR; flagged `overdueSource = CALCULATED` (unified rows: `EXCEL`; the UI shows a "calculated" marker). The overdue-like columns of i121 and i129 are ignored. |
| Switch | The first unified sync of a project + log type that still has active legacy rows is held with `LEGACY_SWITCH { legacyRowsToRetire }`. After an admin confirms, the legacy rows of that project + log type are **retired** (`retiredAt`): read-only history, excluded from KPIs and the default register, still shown in revision history with a "legacy" badge. Until then legacy rows count in the KPIs. After the switch a legacy upload for that project + log type is refused (`LEGACY_UPLOAD_REFUSED`). No snapshot backfill of past months from legacy data. |
| Review days | Come from the **project settings**, not from the profile. Values to enter for the legacy projects (Rev 0 / resubmission): i120 7 / 7 · i121 14 / 7 · i125 14 / 7 · i128 14 / 7 · i129 14 / 14 · i134 14 / 7. Sources: the "Overdue more than..." labels of each file; i121 confirmed from its Due Date column. The expected results assume these values. |
| Not imported | Method statements (i129 sheet `MS`, 22 rows), As-Built log (i120 `ASB Master Log`), `MEP Fabrication Drawings`, all Summary/KPI/Report sheets, the `Material Submittal (MAR)` copy inside the i125 SD workbook (252 rows, a different cut of the MS log; the materials workbooks are the source). |

## 2. Profile catalogue

Header rows hold the log's own header; everything above (summary blocks, legends, report date) is ignored. Data starts the row after. The admin chooses the profile; the importer then checks that the profile's sheet exists and its required headers are all present (normalised as in import-mapping.md section 3), else `LEGACY_PROFILE_NOT_RECOGNISED`. The UI may pre-select a profile from the file name or sheet name as a suggestion only.

| Profile id | Project | Log | File (source-data/legacy/...) | Sheet | Header row | Data from | Suggested review days |
|---|---|---|---|---|---|---|---|
| `legacy-i120-sd-v1` | i120 | SD | shop-drawings/P-i120 CIVIL TRANSMITTAL LOG - LATEST  - SD.xlsx | SDS | 15 | 16 | 7 / 7 |
| `legacy-i121-sd-v1` | i121 | SD | shop-drawings/121-Log - Shop Drawings - Architectural (1).xlsx | SD-AR-ID | 13 | 14 | 14 / 7 |
| `legacy-i125-sd-p08p09-v1` | i125 | SD | shop-drawings/i125 - SD Logs-Structural-P08&P09 (Civil).xlsx | Shop Drawing (SD) | 13 | 14 | 14 / 7 |
| `legacy-i125-sd-watermaster-v1` | i125 | SD | shop-drawings/i125 - Technical Submittal Logs (Watermaster)  (Civil).xlsx | Shop Drawing (SD) | 13 | 14 | 14 / 7 |
| `legacy-i128-sd-v1` | i128 | SD | shop-drawings/i128 - Civil Master Log - (Shop Drawings).xlsx | Shop Drawing (SD) | 13 | 14 | 14 / 7 |
| `legacy-i129-sd-v1` | i129 | SD | shop-drawings/P-i129 Technical Submittal Logs-Civil-Architecture- - SD.xlsx | SDS | 16 | 17 | 14 / 14 |
| `legacy-i134-sd-v1` | i134 | SD | shop-drawings/i134 - Technical Log.xlsx | SDS | 18 | 19 | 14 / 7 |
| `legacy-i120-ms-v1` | i120 | MS | materials/P-i120 CIVIL TRANSMITTAL LOG - LATEST .xlsx | MS | 16 | 17 | 7 / 7 |
| `legacy-i121-ms-wp5-v1` | i121 | MS | materials/i121-Log - Material Submittal Log.xlsx | MAT-WP5-SE-AR-ID-VH | 10 | 11 | 14 / 7 |
| `legacy-i121-ms-wp6-v1` | i121 | MS | materials/i121-Log - Material Submittal Log.xlsx | MAT-WP6-LA | 10 | 11 | 14 / 7 |
| `legacy-i125-ms-p08p09-v1` | i125 | MS | materials/i125 - Material Submittal Logs-P08&P09 (Civil).xlsx | Material Submittal (MAR) | 13 | 14 | 14 / 7 |
| `legacy-i125-ms-p13-v1` | i125 | MS | materials/i125 - Material Submittal Logs-P13 (Civil).xlsx | Material Submittal (MAR) | 13 | 14 | 14 / 7 |
| `legacy-i125-ms-watermaster-v1` | i125 | MS | materials/i125 - Technical Submittal Logs (Watermaster)  (Civil).xlsx | Material Submittal (MAR) | 13 | 14 | 14 / 7 |
| `legacy-i128-ms-v1` | i128 | MS | materials/i128 - Civil Master Log - (Material Submittal, Sample).xlsx | Material Submittals Log | 13 | 14 | 14 / 7 |
| `legacy-i129-ms-v1` | i129 | MS | materials/P-i129 Technical Submittal Logs-Civil-Architecture-.xlsx | MT | 16 | 17 | 14 / 14 |
| `legacy-i134-ms-v1` | i134 | MS | materials/i134 - Technical Log - MT.xlsx | MS | 17 | 18 | 14 / 7 |

Not supplied: an i125 P13 shop-drawing log (only P08&P09 and Watermaster exist). The Watermaster SD log has headers only (0 records); its profile exists so the upload is accepted and reports 0 records.

## 3. Rules common to all legacy profiles (differences from the unified profile)

1. **Mandatory per row (legacy):** `submittalRef` and `dateSubmitted` (legacy logs have no planned date, so status NS never occurs). **D33 (Nov 2026):** only a row **without a Ref** is skipped and listed (`MISSING_MANDATORY`, `ref` null); a row with a Ref but no Date Submitted is **held for review** (`review[]`, same shape as unified: row, ref, rev, `missing: ["Date Submitted"]`, the row as read, value hash), not counted until an admin accepts it (then imported as written, Date Submitted empty). SD: the drawing rows are combined per Ref + Rev **first** (section 6), then the submittal is classified: it is held for review only when **none** of its drawings has a Date Submitted (one review row per submittal; `row` = its first drawing row). An undated drawing of a submittal that has a dated drawing is part of that record (date = earliest of the dated drawings; the drawing stays in the per-drawing list and in the worst-of status), so no review row ever duplicates an imported submittal. A row with no Ref but with a date or description is listed, a row with nothing but a serial number is ignored silently. MEP rows stay excluded and are never reviewable.
   Category and Rev. are **not** mandatory here: blank category -> `?` + `UNKNOWN_CATEGORY` (SD) ; blank Rev. -> 0 + `INVALID_REV`.
2. **No custom fields.** Helper/summary columns right of the data (i129 columns W-AQ, i125 helper columns) are ignored, never imported as custom fields.
3. **Dates:** as import-mapping.md 7.2, plus the text format `dd-MMM-yy` (two-digit year -> 20yy) which appears in 18 i125 rows (`31-Jul-25`). Date < 2000-01-01 is invalid (the i121 Due Date `1900-01-14` is never read).
4. **Rev:** numbers and digit strings as unified; text like `A`, `B`, `S`, `xxxxxxx` -> `INVALID_REV` and Rev = 0.
5. **Status** (`consultantCode`): section 4. `Latest` column values `W`, `T`, `Withdrawn`, `Terminated`, `Cancelled`, `Not required`, `Not in use` force TR (X) regardless of the Status column. Every other value of the Latest column is ignored (the importer recomputes L/S/X).
6. **SD aggregation (Q11: count per submittal, "a submittal may have many drawings").** The SD logs have one row per drawing under a shared transmittal Ref. After the row checks (MEP excluded, mandatory fields, parsing), the drawing rows of one file are **combined into one submittal record per (Ref, Rev)**; revision group = Ref, exactly as unified. MS rows are not combined.
   The Rev used is the **submittal** revision column of each log: i120 REVISION, i121 Rev, i125 REVISION, i128 REV, i129 Rev., i134 **REV. NO.** (not REV. NO.2, which is the drawing revision). The Ref is the submittal key: i120 SD SUBMITTAL REFERANCE NO., i121 Cover Sheet Transmital No., i125 SUBMITTAL REF NO., i128 SHOP DRAWING REFERENCE, i129 SD SUBMITTAL REFERANCE NO., i134 SD REF#.
   Combined fields:
   - Status: worst drawing status, precedence D > C > UR (a drawing with no code counts as UR) > B > A; E only if all drawings are E, TR only if all are TR; E / TR mixed with other statuses are ignored for the precedence (if only E and TR remain: E). Consultant code = the combined status (none when it is UR).
   - Date Submitted = earliest; Date Returned = latest, only when every drawing has one (otherwise empty).
   - No. of Sheets = number of drawing rows; Drawing No. / Drawing Title = first drawing; all drawings are kept in a `drawings[]` list on the record (`{ drawingNo, title, status }` per drawing row, status = that drawing's own status).
   - Category, each location line, Subcontractor, Title = the **first non-blank value** among the drawing rows (the discipline follows the row that supplied the category); row warning `MIXED_DRAWING_VALUES` when the non-blank values of any of these differ across the drawings.
   - Row warning `MIXED_DRAWING_STATUS` when the drawings' statuses differ.
   - Overdue is calculated on the combined record (UR only).
7. **Upsert key:** `(projectId, logType, sourceFileId, upper(Ref), Rev)` for SD (one combined record per Ref + Rev; the drawing numbers live in `drawings[]`) and for MS. `dateSubmitted` + occurrence (row order) are added **only** to tell apart MS rows that share that key inside one file; those rows get `DUPLICATE_REF_REV` (ADR-0007 section 7, ADR-0011 A1). A corrected date does not create a new record or orphan a correction. Expected `DUPLICATE_REF_REV`: 35 rows (all MS).
8. **Classification:** SD section 5; MS section 6.
9. **Lists-based warnings are off:** `LOCATION_NOT_IN_LIST` and `VALUE_NOT_IN_LIST` are not raised (legacy projects have no project Lists).
10. **Row warnings added:** `UNKNOWN_DISCIPLINE`, `MIXED_DRAWING_STATUS`, `MIXED_DRAWING_VALUES`.
**File warnings added:** `LEGACY_FILE` (info, always), `CATEGORY_NOT_TRACKED` (MS profiles and i134 SD: no category/material-item column), `HELPER_COLUMNS_IGNORED` (info).
11. **Rejections:** `FILE_UNREADABLE`, `SHEET_NOT_FOUND`, `LEGACY_PROFILE_REQUIRED`, `LEGACY_PROFILE_NOT_RECOGNISED` (profile sheet or required headers missing: Ref, Rev, Date Submitted, Date Returned, Status columns of the profile), `LEGACY_UPLOAD_REFUSED` (project + log type already switched to unified). No `PROJECT_CODE_*` (the admin picks the project); review days come from project settings.
12. **MEP rows** are reported in `skipped[]` with reason `MEP_EXCLUDED` and counted as `mepExcluded` (they are not warnings). `rowsSkipped` in the expected file counts only the other skip reasons.

## 4. Status map (Status column and Latest column)

Applied to the Status column after trim, collapse spaces, upper-case; first match wins.

| Raw value | Code | Note |
|---|---|---|
| `A`, `B`, `C`, `E`, `UR` | same | |
| `D` | `D` | **except i125 material logs (P08&P09, P13, Watermaster): `D` = Information -> `E`** (legacy-logs.md) |
| `AWA` (i120) | `UR` | "Awaiting from engineers" |
| `1`, `2`, `3`, `4`, `Code 1`..`Code 4` in any case (i134; `Code 2` / `CODE 2`) | `A`, `B`, `C`, `E` | Code 3 -> `C`; only a consultant who really means rejected is `D` and that cannot be detected, so never guessed |
| `W` | `TR` | Q7 |
| `REVISE & RESUBMIT` | `C` | 1 row (i121) |
| `fyi`, `for reference`, `Reference` | `E` | team decision 2026-10-20 (190 rows) |
| `Reviewed` | `B` | team decision 2026-10-20 (30 rows, i121 SD) |
| `closed` | `TR` | team decision 2026-10-20 (2 rows, i128 SD) |
| starts with `Terminated`, `Cancelled`, `Canceled`, `Not in use`, `Withdrawn` (any case, also `Not in use - C`, `terminated as per Mr. Abdallah`, `Cancelled Revised to ARC`) | `TR` -> X | the letter suffix of `Not in use - C` is dropped |
| blank | no code | status = UR (date submitted present) |
| anything else | no code + row warning `UNKNOWN_STATUS` | status falls back to UR from the dates (ADR-0007 C1) |

Still unmapped after these aliases (26 rows with a Date Submitted, MEP excluded): `returned by Mirage in Unifier 17.06.2026` 9, `Replied by abdallah on 19/1/26` and other "Replied by..." , `B+R` 7, `not` 1, `rejected by Mr. Hany` 1, "submitted SHD-INT-..." in i120 -> UR fallback + `UNKNOWN_STATUS`.

## 5. Shop drawings: classification and location

**Category:** the profile names a source column (`category`). Value (trim, case-insensitive) is looked up in `reference/sd-category-mapping.csv` keyed by (project, source column, value) -> unified Category and Group. 278 values are mapped; 3 i120 values are `Omitted (MEP)` (`Decorative Light`, `Public Area - MEP Package`, `Light Fittings` = 35 rows, excluded). Value not in the table, or blank -> Category `?`, warning `UNKNOWN_CATEGORY`.

| Project | Category source column | |
|---|---|---|
| i120 | `Drawing Type` (D) | |
| i121 | `Package` (H) | |
| i125 | `ELEMENT` (P of P08&P09) / `ELEMENTS` (Watermaster) | |
| i128 | `ELEMENTS` (O) | |
| i129 | `Sub Package` (D) | |
| i134 | none (`CATEGORY_NOT_TRACKED`) | |

**Discipline:** from the mapped category's default discipline (Lists column E, `sd-lists.csv`). If the category is `?`/absent, the legacy Discipline column normalised by section 7; still unknown -> `OT` (Others) + `UNKNOWN_DISCIPLINE`; blank -> `OT` (ADR-0017).

**Location** (3 lines; Level merged into line 3 as "Zone / Level"; level text converted to the standard code only when it exactly matches a form in legacy-logs.md LEVEL CODES, otherwise kept as typed):

| Profile | Location 1 (Phase / Package / Cluster) | Location 2 (Building / Block) | Location 3 (Zone / Part / Level) |
|---|---|---|---|
| i120 SD | - | - | `ZONE` (E) [+ " / " + `LEVEL` (F)] |
| i121 SD | prefix of `AREA` (K) before "." (CA, MU, ART, LE, MA) | `Mansion No.` (J) | `Type` (L) [+ " / " + `Level` (M)] |
| i125 SD | `PACKAGE` (M) / `Package` (G, Watermaster) | `AREA` (N): first block when a list is typed ("C001, C002 & C009" -> "C001"); the rest stays in the title | - |
| i128 SD | - | `Building` (N) as typed, e.g. "AC - Academy" | - |
| i129 SD | - | - | `Zone` (F) [+ " / " + `LEVEL` (E)] |
| i134 SD | - | - | - (location only inside the title) |

## 6. Materials: classification

No legacy material log has a Material Item or Category column. Every MS record gets Category `?`, Group `?` and the file warning `CATEGORY_NOT_TRACKED` (not one warning per row). Discipline comes from the legacy Discipline column (section 7).
i129 has `Pacakge` (D) and `Sub Package` (E) columns (ARC/STR/Gen/ID...). They are read into the record but not used for Group in v1 (too coarse); they are candidates for a Group pre-fill.

## 7. Discipline normalisation and MEP exclusion

Value (trim, lower-case, drop a trailing ".", for `XX-...` forms the full value first, then the part before the first "-") -> one of the 9 canonical codes (D48, ADR-0017).
Each candidate is looked up first in the **legacy synonyms** below (legacy-profile data, values that are not variants), then in the **reference disciplines and their variants** (`docs/data/reference/disciplines.csv`, passed into the importer; the domain's `resolveDiscipline`):

| Code | Reference code + variants (data) | Legacy synonyms (legacy profiles only) |
|---|---|---|
| GEN | GEN | General, PRW, Logistics, Mockup, ALL |
| STU | STU, STR, ST | Structural, SE, WP |
| CIVIL | CIVIL, CIV | CE, CV, WS, SW |
| ARC | ARC, AR | Arch., Architectural, FC |
| INT | INT, ID | FFE, SIG, SWF |
| VET | VET, VT, VTR | VH, Conveying |
| LAN | LAN, LA, LS | IR (also `LA-PUBLIC REALM`, `LA-(In-Plot)`, `IR-...`) |
| BMU | BMU, FAC | Facade / Façade |
| OT | OT (fallback) | - (was GEN before D48) |
| `OT` + `UNKNOWN_DISCIPLINE` "Discipline 'XYZ' is not in the list; counted as Others" | | XAD (451 imported rows in i120, mixed content), `Arch/Structural`, `xxxxxxx` |
| `OT`, no warning | | empty |

**MEP exclusion** (applies to SD and MS; skip reason `MEP_EXCLUDED`, checked before any other row check): discipline in Electrical, ELV, Plumbing, HVAC, Fire Fighting, MEP, Mechanical Services, SAS, ELE, EE, ME; or SD category mapped `Omitted (MEP)`.
Effects: i134 SD 332 rows and MS 153 rows, i120 SD 35 (category rule) and MS 21 (ELE), i129 MS 1, **i121 MS WP6 144 rows (EE-/ME- = landscape electrical and mechanical)**. The WP6 rule is my reading of "no MEP"; it is not stated in legacy-logs.md (see "Decisions needed").

## 8. Column maps (canonical field <- legacy column letter)

Canonical names as in import-mapping.md section 4. Fields not listed are not present. `+` means "first non-empty of".

**Shop drawings**
- `legacy-i120-sd-v1`: submittalRef<-H "SD SUBMITTAL REFERANCE NO."; rev<-K "REVISION"; subcontractor<-B; subconTransmittalNo<-C; category<-D "Drawing Type"; zone<-E; level<-F; workflowRef<-G "UNIFIER"; title<-I; discipline<-J "DISCPLINE"; drawingNo<-M; drawingTitle<-N; dateSubmitted<-O; dateReturned<-P; status<-Q; remarks<-S; (state<-L "LATEST / SUPERSEDE" read for TR only).
- `legacy-i121-sd-v1`: submittalRef<-B "Cover Sheet Transmital  No."; rev<-E; drawingNo<-C "Drawing Number"; title<-D "Description"; drawingTitle<-AB "TITLE"; workflowRef<-G; category<-H "Package"; discipline<-I; mansionNo<-J; area<-K; type<-L; level<-M; subcontractor<-N; dateSubmitted<-O "Submitted Date"; dateReturned<-P "Reply Date"; status<-Q; remarks<-Y; clearCopy<-Z; bbs<-AA; (state<-F). The "Drawing Recived Ref No. from Sub Contar" column (V) is free text ("Email by ...") and is not imported as Subcon Transmittal No. (profile has none).
- `legacy-i125-sd-p08p09-v1`: submittalRef<-G "SUBMITTAL REF NO."; rev<-H; subcontractor<-B; subconTransmittalNo<-C; discipline<-D; workflowRef<-E "ACONEX REF NO."; title<-F "Drawing Description"; drawingNo<-J; drawingTitle<-K; sheetCount<-L; location1<-M; area<-N; folderLink<-O; category<-P "ELEMENT"; dateSubmitted<-Q; dateReturned<-S; status<-U; remarks<-V; (state<-I). Columns R (before/after 3 PM) and T/W/X (days under review) ignored.
- `legacy-i125-sd-watermaster-v1`: as above with the Watermaster layout (submittalRef<-H, rev<-J, state<-K, drawingNo<-L, drawingTitle<-M, sheetCount<-N, category<-P "ELEMENTS", dateSubmitted<-Q, dateReturned<-R, status<-U, remarks<-V, location1<-G, title<-I, discipline<-E, workflowRef<-F). Empty log.
- `legacy-i128-sd-v1`: submittalRef<-G "SHOP DRAWING REFERENCE"; rev<-I "REV"; subcontractor<-B; subconTransmittalNo<-C; discipline<-D; workflowRef<-E; folderLink<-F; title<-H "TRANSMITTAL DESCRIPTION"; drawingNo<-K; drawingTitle<-L; location2<-N "Building"; category<-O "ELEMENTS"; dateSubmitted<-P; dateReturned<-Q; status<-S; remarks<-T; bbs<-W; (state<-J). Columns M "Column1" (building code), U "IFCN" (`#N/A` errors), V ignored.
- `legacy-i129-sd-v1`: submittalRef<-H; rev<-K "Rev."; subcontractor<-B "Originator"; category<-D "Sub Package"; level<-E; zone<-F; workflowRef<-P "WF Ref: No" + G "Aconex Ref#"; title<-J; drawingNo<-M; discipline<-N; drawingTitle<-O; dateSubmitted<-Q; dateReturned<-R; status<-S; remarks<-V; (state<-L). Column C "Package" (Civil/Architectural) ignored.
- `legacy-i134-sd-v1`: submittalRef<-A "SD REF#"; rev<-D "REV. NO." (not K "REV. NO.2", the drawing revision); subconTransmittalNo<-B "SCR Number"; discipline<-F; subcontractor<-H "SUB-CONT"; title<-I; drawingNo<-J "MIDP SHOP DRAWING REFERENCE:"; drawingTitle<-L; dateSubmitted<-M; dateReturned<-N; status<-P; remarks<-R; state<-E "LATEST" (W = withdrawn -> TR). Contract no. (C), date received from subcon (G), DS Ref# (Q) ignored.

**Materials**
- `legacy-i120-ms-v1`: submittalRef<-F; rev<-H; subcontractor<-B; manufacturer<-C; subconTransmittalNo<-D; workflowRef<-E "UNIFIER NO."; discipline<-G; materialDescription<-J; dateSubmitted<-K; dateReturned<-L; status<-M; sampleRequired<-O (`N/A` -> N/A, a number -> Y); dateReceivedFromSubcon<-Q; sampleRef<-R "sample recvd. Date"; remarks<-P; (state<-I).
- `legacy-i121-ms-wp5-v1` and `-wp6-v1` (same columns): submittalRef<-B; rev<-E; materialDescription<-C; discipline<-D; workflowRef<-G; dateSubmitted<-H; dateReturned<-I; status<-J; consultantResponseRef<-L "Aconex Ref. for Status"; manufacturer<-N + O "SUPPLIER"; subcontractor<-P; subconTransmittalNo<-Q; dateReceivedFromSubcon<-R; transmittalToSubcon<-S; remarks<-T; WP5: sustainabilityReview<-U "BREEAM/ALPIN REVIEW STATUS"; WP6: sampleRef<-U. Due Date (K) and Over Due (M) ignored. Both sheets import as one i121 MS log.
- `legacy-i125-ms-p08p09-v1` / `-p13-v1`: submittalRef<-I; rev<-K; subcontractor<-B; subconTransmittalNo<-C; folderLink<-D; discipline<-E; manufacturer<-F; workflowRef<-H; materialDescription<-J; dateSubmitted<-M; dateReturned<-O; status<-Q (**D -> E**); remarks<-R. "PROJECT PHASE" (G) has no unified field and is dropped.
- `legacy-i125-ms-watermaster-v1`: submittalRef<-J "(P08)" + M "(P09)"; rev<-O; subcontractor<-B; subconTransmittalNo<-C; discipline<-H; workflowRef<-I; materialDescription<-N; sampleRequired<-Q; dateSubmitted<-R; dateReturned<-S; consultantResponseRef<-T; status<-V (**D -> E**); remarks<-W; sustainabilityReview<-G "LEED CONSULTANT RESPONSE"; transmittalToSubcon<-X "SIE TRANSMITTAL for P09". Package (K) and Aconex Transmittal (L) ignored.
- `legacy-i128-ms-v1`: submittalRef<-H; rev<-K; subcontractor<-B; manufacturer<-C "SUPPLIER / MANUFACTURER"; subconTransmittalNo<-D; discipline<-E; workflowRef<-F; folderLink<-G; materialDescription<-I; sampleRequired<-J; dateSubmitted<-M; dateReturned<-N; status<-P; remarks<-Q.
- `legacy-i129-ms-v1` (sheet `MT`, not `MS`): submittalRef<-G; rev<-I; subcontractor<-B "Originator"; manufacturer<-C "MANUFACTURER / SUPPLIER"; subconTransmittalNo<-F; discipline<-H; materialDescription<-K; workflowRef<-L "WF Ref: No."; dateSubmitted<-M; dateReturned<-N; status<-O; transmittalToSubcon<-Q; remarks<-S; dateReceivedFromSubcon<-T; sampleRef<-U.
- `legacy-i134-ms-v1`: submittalRef<-A "MS REF#"; rev<-D; discipline<-F; dateReceivedFromSubcon<-G; subcontractor<-H; materialDescription<-I; manufacturer<-J "MANUFACTURER / SUPPLIER"; dateSubmitted<-K; dateReturned<-L; status<-N; remarks<-O; MIDP document no. (B) is appended to Remarks as "MIDP: <value>" when it is not "Not Applicable"; state<-E (W -> TR).

## 9. Rows skipped and ignored

- No group-header or section rows exist in these files (checked: every non-blank row without a Ref had no data). Summary blocks, legends and the report date sit above the header row. Right-side helper columns are ignored.
- Rows with only a serial number or formatting: ignored silently (e.g. Watermaster MS: 386 such rows; i128: ~20).
- Skipped and listed (`MISSING_MANDATORY`): only the 1 row without Ref in i129 SD.
- **Held for review (D33)**, no Date Submitted: 161 review rows from 391 source rows. SD (submittals none of whose drawings is dated): i120 32 (128 drawing rows), i129 34 (168), i125 P08/P09 4 (4), i134 2 (2); MS 1:1: i120 51, i125 25, i129 6, i121 4, i134 3. Exact counts per profile (`review`, `reviewSourceRows`): `fixtures/legacy-expected.json`. Until accepted they are not in the records nor in any KPI.
- 74 undated drawing rows belong to 23 submittals that also have dated drawings (i120 SD 18 submittals / 40 rows, i129 SD 3 / 30, i125 P08/P09 SD 1 / 3, i121 SD 1 / 1): they are part of those records, not review rows. This changed drawingRows, MIXED_DRAWING_* and a few worst-of statuses of i120, i121 and i129 SD (see `adjustments` in the fixture).

## 10. Known problems in the legacy files (what the importer works around)

- **Status as free text** (about 250 rows): section 4; 26 rows remain unmapped.
- **L/S marks in the files are not reliable.** i125 materials mark 109 rows S but only 6 have a higher revision of the same Ref (the others are rejected C items waiting for a resubmission). The importer recomputes, so latest counts differ from the files' own summaries (`fileOwnLatestMarks` in the expected file).
- **One row per drawing.** SD logs repeat the transmittal Ref on every drawing (i120: 15,748 rows, about 1,500 transmittals). The files' own "Total Submittal" figures count rows; the platform counts submittals (Q11), so SD KPIs are far lower than the files' summaries. `drawingRows` in the expected file keeps the row counts.
- **Dates:** 18 i125 rows with text date `31-Jul-25`; 1 i134 SD row with a stray "`"; i121 WP6 has a `1900-01-14` Due Date.
- **Rev:** i121 SD has Rev `A` (5) and `B` (3); i125 SD one `S`; i129 MS one `xxxxxxx`; blank Rev. in i129 SD (46), i125 MS (23), i128 MS (2).
- **Report dates differ:** the files are dated 2026-10-05, -06 and -19. Expected results use one report date, 2026-10-19, for every file.
- **Error values:** i128 SD column U (`IFCN`) contains `#N/A` in every row (ignored); the Summary sheets of i134 and Watermaster contain `#DIV/0!` (ignored).
- **i125 SD workbook** holds a second, shorter copy of the material log (see section 1); the i129 workbooks hold method-statement sheets.

## 11. Decisions (answered by the Technical Department 2026-10-20, Q11-Q14; team defaults applied)

1. **Q11: count per submittal.** SD drawing rows are combined per Ref + Rev (section 3.6); revision group = Ref. `drawings[]` keeps the drawing numbers. No special revision group is needed any more.
2. **Q12: MEP stays out of scope**, including the 144 i121 WP6 rows with disciplines EE / ME.
3. **Q13: status aliases confirmed** (`fyi` / `for reference` / `Reference` -> E, `Reviewed` -> B, `closed` -> TR); other free text -> UR fallback + `UNKNOWN_STATUS`.
4. **Q14: derived review days approved** (project settings defaults, section 1).
5. Team defaults, not asked: legacy rows with blank Rev or Category are imported with a warning; XAD discipline stays unresolved (`?` until D48; now counted as `OT` Others with `UNKNOWN_DISCIPLINE`, ADR-0017); i129 Package / Sub Package not used for Group.

## 12. Expected results

`fixtures/legacy-expected.json` holds, per profile and per project + log type: rows read, rows skipped (by reason), MEP excluded, records imported, L/S/X, latest status counts, calculated KPIs, discipline counts and warning counts, report date 2026-10-19.
Headline: 10,956 records (6,850 SD submittals combined from 47,006 drawing rows, plus 4,106 MS) from 15 non-empty logs, after 686 MEP rows, 1 skipped row and 391 source rows held for review (161 review rows); 7,046 latest (L) records, 6,192 approved (87.9%), 256 under review, 557 revise/rejected. `MIXED_DRAWING_STATUS` on 880 records, `MIXED_DRAWING_VALUES` on 979. The numbers are produced by a profiling script with the same rules as this document; the importer's tests must reproduce them (small anonymised extracts in CI, the full files locally).

## 13. Generic legacy import for any project (D23, ADR-0011 A3)

Code: `packages/importer/src/legacy/generic/` (pure). A legacy upload of a project is read in this order: (1) a registered profile of that project that reads the file, (2) the project's saved mapping while its header texts still exist in the file, (3) detection.

**Detection.** Every sheet is scanned in its first 40 rows. A row counts as a header row when at least 3 headers are recognised and one is the Submittal Ref. Headers are compared after the ADR-0007 normalisation. A header scores 1.0 on an exact synonym and 0.6 when it contains a multi-word synonym ("SD Submittal Reference No. (P08)"); one-word synonyms match exactly only. The best row of a sheet is the one with the highest score; a bare "Description" is the SD title or the material description, decided by the log type. The log type is the uploader's choice (a form field); columns that point to the other log (drawing, sheet-count, BBS columns in a Material upload, or material columns in a Shop Drawing upload) add the file warning `LOG_TYPE_MISMATCH`.

**Synonyms** (`synonyms.ts`): the union of the `headers` of the six profiles (required fields) plus a hand-written table for the optional fields the profiles carry no header text for (subcontractor, title, drawing columns, material columns, locations...). A new spelling is one more entry.

**Required to import without asking:** Submittal Ref., Rev., status/code and Date Submitted, plus one of Category / Title / Drawing No. (SD) or Material description / Category (MS). Anything missing, two columns that score the same for a required field, or two sheets that fit equally well answers `MAPPING_REQUIRED` (HTTP 200, nothing written; the upload is kept 24 h). A tie on an optional field keeps the leftmost column. A file in which no sheet looks like a log is rejected (`LEGACY_PROFILE_NOT_RECOGNISED`).

**Mapping.** `{ sheet, headerRow, logType, columns: field -> header text }`, saved per project + log type as a `mapping_profiles` row (`legacy-custom-<code>-<log>`, version +1 per save). Every save writes the full mapping and the version to the audit trail (`legacy.mapping.saved`). The values are read with the same rules as the registered profiles (status aliases, MEP exclusion, drawing rows combined per Ref. + Rev., overdue calculated); categories are not mapped for projects without a registered profile.
