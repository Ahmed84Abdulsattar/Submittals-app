# ADR-0007: Import contract for the unified submittal templates
- Status: Accepted (Q1–Q4 and Q7 confirmed by the Technical Department 2026-10-20; clarified and amended, see "Amendments")
- Date: 2026-10-20
- Deciders: Product owner, architect, data engineer

## Context
All projects will use the unified Shop Drawing and Material logs (template v1, 17.10.2026). Projects may still add columns,
and the template may get a v2 later. Users can type over formula cells by mistake. The logs will be synced from SharePoint,
so a bad file must never silently corrupt the dashboard.

## Decision
1. **Header-based mapping.** Columns are located by normalised header text in row 9, not by letter. A mapping profile per
   template version lists each canonical field with its accepted header names (aliases).
2. **Required vs optional.** Missing required column → the file is rejected with a readable report; the last good data stays live.
   Missing optional column → field empty + warning.
3. **Extra columns are custom fields.** Unknown headers are stored per project as key/value custom fields and shown in the register.
4. **Recalculate, never trust formulas — one exception.** L/S/X, Status, Due date, Days under review, Submission delay, Discipline, Group
   are recomputed in packages/domain. **Exception: Overdue Days is read from the Excel value as-is** (product owner decision,
   20 Oct 2026: the Excel is the main source). The dashboard shows when the file was last saved so users know how current it is. Cached Excel values are only used in a test that compares app vs template dashboards, and (ADR-0027) to report at import whether the app agrees with the file's Dashboard.
5. **Project identity** comes from cell C4 (Project Code); review days from I4/I5. Header cell positions are part of the profile.
6. **Template version.** The profile has a version; v1 is detected by its header set (or a version cell, if added). New versions get a new profile, old ones keep working.
7. **Idempotent upsert** keyed on (project, log type, Submittal Ref. No., Rev.). If the same Ref.+Rev. appears twice in a file, keep both (add Date Submitted / row order to the key) and raise a row warning. Rows that disappear from the file are marked removed (soft), not deleted.
8. **Status normalisation** (A–E, TR, numeric 1–4, "Code n", case/space variants); anything else → row warning, status = blank.

## Consequences
+ Column moves, renames covered by aliases, and project-specific extra columns don't break the sync.
+ Wrong formulas in a project file can't distort KPIs.
− Requires a small mapping-profile admin screen later (to add aliases without code changes).

## Amendments
**C1 (2026-10-20) — clarifications accepted by the team (data assumption A1; docs/05 §4 rules 2 and 6).**
- **§8 Unrecognised consultant code:** the code is dropped with a row warning (`UNKNOWN_STATUS`); the status then falls back to
  `UR` / `NS` from the dates (UR if Date Submitted is filled, else NS if Planned Submission Date is filled), so the row still counts.
- **§5 Placeholder project code:** a Project Code (C4) that is the template placeholder `iXXX` gives a **file warning**
  (`PROJECT_CODE_PLACEHOLDER`), not a rejection, because the template's own acceptance sample carries it. A blank C4 is still
  rejected (`PROJECT_CODE_MISSING`; confirmed, Q3).
- **§4 Overdue Days warning:** the Excel value is still read as-is (empty / non-numeric = 0). A row warning (`OVERDUE_MISSING`)
  is raised only when the row is UR, the cell is empty or non-numeric **and** the row is past its review period (Date Submitted
  + review period < report date). Excel leaves the cell empty until a row is overdue, so warning on every UR row would be noise.

**C2 (2026-10-20) — answers and legacy profiles (ADR-0011).**
- The Technical Department confirmed the defaults: Q1 (template final, extra columns only right of Remarks), Q2 (layout), Q3
  (one SD + one MS file per project, C4 always filled), Q4 (mandatory fields as proposed), Q7 (`W` = TR).
- **Profile kinds:** a mapping profile has `kind: unified | legacy`. Unified profiles are per template version and detected by
  their header set (§6). Legacy profiles are per project + log type + source format. They define their own header row / first data
  row, aliases, value maps (status, discipline, category, location) and the MEP exclusion. They are never auto-detected: an admin
  picks one at upload (legacy files have no C4; review days come from the project). For legacy rows the §7 key adds the source
  file (several legacy files per project). §4 (Overdue read as-is) applies to unified rows only. Legacy overdue is calculated
  (ADR-0011).
- Corrections by the Technical Manager are an override layer on top of the imported values (ADR-0012); the import itself is
  unchanged.
- **2026-11-20, As Built (ADR-0015):** a third unified profile `unified-v1-ab` = the SD profile with data sheet `AB Log`;
  the log type is detected from the data sheet name (`SD Log` / `MS Log` / `AB Log`). Same header cells, columns and rules as SD.
