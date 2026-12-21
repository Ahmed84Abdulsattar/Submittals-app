# ADR-0011: Transitional importer for the old project log formats
- Status: Accepted (amended 2026-10-20, A1, A2; clarified 2026-10-20, C1; per-drawing parts of A1/C1 superseded by A2;
  amended 2026-11-18, A3: legacy logs of any project, D23; amended 2026-12-16, A4: the switch shows its figures, asks
  first and can be undone)
- Date: 2026-10-20
- Deciders: Product owner, Technical Department (answers to Q5, Q6), architect, data team

## Context
The Technical Department answered: Q5 "if possible for current situation only, system to import the old
format"; Q6 "old revisions to be appear". Until each project switches to the unified templates, its data exists only in the old
logs (i120, i121, i125, i128, i129, i134; findings and mappings in `docs/data/legacy-logs.md`). Those logs differ per project:
header positions, column names, free-text statuses (`AWA`, `Code 1–4`, `W`), discipline codes, no Project Code cell, no
Overdue Days, MEP rows mixed in, and some projects have several files per log type (i125: 3). The unified file must become the
single master as soon as it exists, without silently mixing two sources.

## Options considered
1. **Ask the team to convert old logs by hand.** No code, but the answer was "system to import the old format".
2. **A separate legacy pipeline** with its own parser and tables. Isolated, but duplicates mapping, validation and storage.
3. **Legacy mapping profiles on the ADR-0007 mechanism**, feeding the same pipeline and row table, plus an explicit,
   confirmed switch to the unified file. One pipeline; the legacy part is data that can be deleted later.

## Decision
Option 3.
- **Profiles:** mapping profiles get `kind: unified | legacy` (ADR-0007 C2). A legacy profile belongs to one project + log type +
  source format and defines header row / first data row, header aliases, value maps (status: `AWA`→UR, `Code 1–4`→A/B/C/E,
  `W`→TR; discipline → the 8 unified codes; category via `docs/data/reference/sd-category-mapping.csv`; location lines 1–3) and the
  **MEP exclusion** rule (MEP rows are skipped with reason `MEP_EXCLUDED` and counted in the import report). Legacy profiles are data
  in a separate legacy folder of `packages/importer` (owner: data engineer), so they can be removed together.
- **Manual upload only**, with permission `legacy:import` (granted to the admin role, like `snapshot:close`): the uploader picks
  project, log type and profile (legacy files have no Project Code cell).
  Never from SharePoint, never auto-detected. Several legacy files per project + log type are allowed. An upload either adds a
  file or replaces a named earlier legacy file.
- **Identity:** a legacy row is keyed (project, log type, source file, Submittal Ref. No., Rev.), so legacy files of one project
  never overwrite each other. L/S/X is computed across all active legacy rows of the project + log type. **All revisions are
  imported** (Q6). Review days come from the project settings.
- **Overdue for legacy rows** (no Overdue Days column): computed by `packages/domain` with the project's review days (today −
  Date Submitted − review period, when submitted, not returned and > 0) and flagged `overdueSource = CALCULATED`; unified rows
  keep `EXCEL` (ADR-0007 §4).
- **Switch to unified:** the first unified sync of a project + log type that still has active legacy rows is **held** with the
  sync hold `LEGACY_SWITCH` (ADR-0008 A1/A3), showing how many legacy rows will be retired. When a user with `legacy:switch` (admin role) confirms, the unified rows
  are applied and the legacy rows of that project + log type are **retired**: kept read-only as history, excluded from KPIs and the
  default register, still listed in revision history (source badge "legacy"). From then on the unified file is the master and
  legacy upload for that project + log type is refused. Rejecting the hold leaves the legacy data live.
- **History (Q6, R2):** revision history shows every revision from unified and legacy sources (including S and retired rows);
  KPIs still count latest (`L`) rows only.
- **Snapshots:** no backfill of past months from legacy data. Months closed while a project was on legacy data contain those rows
  as they were then (ADR-0010).
- **Retirement:** when every project syncs unified files for both log types, the legacy profiles, the legacy upload endpoint
  and screen are deleted (a planned clean-up task; retired history rows stay).

## Consequences
+ Projects get dashboards now, from their old logs, without a second pipeline.
+ The switch is explicit and audited; the two sources are never counted together.
− One legacy profile per project format to write and test (data engineer), with a fixture per profile.
− Legacy figures depend on the quality of the old logs (free-text statuses become `UNKNOWN_STATUS` warnings, then UR/NS).
− Calculated legacy overdue can differ from what the old Excel showed (different review-day rules per old project).

## Amendments
**A1 (2026-10-20) — revision group, identity and codes for legacy rows** (data engineer findings, `docs/data/legacy-import-mapping.md`).
[**Revision group and identity superseded by A2** (Q11: count per submittal); the rejection codes still apply.]
- **Revision group.** The old SD logs have one row per **drawing** under a shared transmittal Ref., so comparing Rev. by Ref. alone
  wrongly marks 2–58% of the latest SD rows as `S`. A mapping profile therefore names its `revisionGroup` fields: L/S/X compares
  Rev. within the same group. The default is Submittal Ref. No. (unified profiles and MS, as the template formula). Legacy SD
  profiles use Ref. + Drawing No. `packages/domain` `revisionStateOf` takes the group key as input; it never branches on the profile.
  Consequence: a legacy SD "submittal" in the KPIs is one drawing row. This matches how those logs were counted, not the unified
  meaning, until the project switches.
- **Identity.** A legacy row is keyed (project, log type, source file, Ref., Drawing No., Rev.). As in ADR-0007 §7, Date Submitted
  and row order are added **only to tell apart duplicates** of that key in one file (with `DUPLICATE_REF_REV`). They are not added
  for every row, so a corrected date in the old file does not create a new record and TM corrections (ADR-0012) keep their row.
- **File rejections** for the legacy path: `LEGACY_PROFILE_REQUIRED`, `LEGACY_PROFILE_NOT_RECOGNISED` (the file does not match
  the chosen profile) and `LEGACY_UPLOAD_REFUSED` (the project + log type has already switched to unified).
- Open for the product owner: i121 WP6 landscape rows with disciplines EE / ME (144 rows) are treated as MEP and excluded
  (data engineer default, unconfirmed) [**decided by C1: excluded**].

## Clarifications
**C1 (2026-10-20) — team defaults for the legacy data** (details: `docs/data/legacy-import-mapping.md` §11; the Technical
Department is asked to confirm in Q11–Q14). [**Answered 2026-10-20, see A2:** the per-drawing bullet is superseded; the
other defaults are confirmed.]
- **SD legacy rows are one row per drawing.** Revisions are grouped by Ref. + Drawing No. The `packages/domain` L/S/X rule takes
  a revision-group key: Ref. for unified profiles, Ref. + Drawing No. for SD legacy profiles (A1).
- **Relaxed mandatory set for legacy rows:** Submittal Ref. No. + Date Submitted. A blank Rev. becomes 0 with a row warning; a
  blank Category becomes `?` (with the unknown-category warning).
- **i121 WP6 rows with disciplines EE / ME are excluded as MEP** (`MEP_EXCLUDED`).
- **Extra status aliases** in legacy profiles: `fyi`, `for reference`, `Reference` → E; `Reviewed` → B; `closed` → TR.
- **Review days of legacy projects** are derived from each file (its own overdue rule, e.g. Rev 0 / resubmission days) and can be
  edited by an admin in the project settings; they drive the calculated legacy overdue.

**A2 (2026-10-20) — Technical Department answers Q11–Q14**. Supersedes the per-drawing parts of A1 and C1.
- **Q11 — count per submittal.** A submittal may have many drawings. The drawing rows of a legacy SD log are **combined into one
  submittal record per (project, log type, source file, Ref., Rev.)**, which is also the legacy identity. The revision group is
  **Ref. everywhere** again; the Ref. + Drawing No. group key is dropped from `packages/domain`.
- New pure legacy rule `combineDrawingRows` in `packages/domain`, applied before L/S/X:
  - status = the **worst** drawing status, D > C > UR > B > A; E or TR only when every drawing has it;
  - Date Submitted = the earliest; Date Returned = the latest, only when every drawing is returned (else blank → UR);
  - No. of Sheets = the number of drawings; the drawing rows are kept on the record as `drawings[]` (shown in the detail);
  - row warnings `MIXED_DRAWING_STATUS` (drawings differ in status) and `MIXED_DRAWING_VALUES` (other fields differ; the first
    non-blank value is kept).
  TM corrections (ADR-0012) apply to the combined record.
- **Q12** — MEP stays out of scope; EE / ME rows stay excluded (`MEP_EXCLUDED`). **Q13** and **Q14** — the other C1 defaults
  (relaxed mandatory set, status aliases, review days derived per file and admin-editable) are confirmed.

**A3 (2026-11-18) — legacy logs of any project (product owner D23).** Supersedes "profile chosen by the uploader,
never auto-detected" and `LEGACY_PROFILE_REQUIRED`. Everything else stands: manual upload only (`legacy:import`), never from
SharePoint, transitional, identity and combining rules (A2), calculated overdue, `LEGACY_SWITCH`, retirement.
- **Which mapping is used**, first match wins, for the project + log type the uploader names:
  1. a **built-in profile** of `packages/importer/legacy` (the six profiled projects) whose sheet and required headers match;
  2. a **saved project legacy profile** (see below) whose header fingerprint matches the file;
  3. **generic detection**. When none of them maps every required field, the run waits for a mapping (below).
- **Generic detection** (pure, `packages/importer`; no project knowledge, no branch on a project code): it scans every sheet
  and the first rows of each for the header row; headers are normalised as in ADR-0007 and matched against the **union of
  the header synonyms of all legacy profiles** (plus the unified v1 aliases), field by field. The candidate (sheet + header
  row) that maps the most required fields wins. The **log type** comes from the columns (SD: drawing / category / location
  columns; MS: material columns); a disagreement with the log type the uploader chose is a file warning, not a silent switch.
  Values use the **union of the profiles' value maps** (status aliases incl. C1/A2, discipline normalisation and MEP
  exclusion, `sd-category-mapping.csv` for SD categories); unknown values keep the existing warnings (`UNKNOWN_STATUS`,
  category / discipline `?`). Location columns are read only when their headers are recognised. **Ambiguity is never
  guessed:** two columns matching one required field equally, or two sheets scoring equally, need a mapping.
- **`LEGACY_MAPPING_REQUIRED`**: when a required field (`REQUIRED_LEGACY_FIELDS` of the importer) cannot be mapped, nothing is
  imported and the last good data stays live. The run waits (like a sync hold, ADR-0008 A1) with what was detected: candidate
  sheets and header rows, the file's headers, and the proposed field → column mapping.
- **Mapping once, then automatic:** an admin (`legacy:import`) picks sheet, header row, log type and the column of each
  required (and optional) field in the app; the run then continues. The mapping is saved as the **project's legacy profile**
  for that log type: data, not code (same shape as a built-in legacy profile, validated by a Zod contract), stored by
  `importing`, **versioned and audited** (who, when, previous version; never edited in place). Later uploads of the same
  project + log type whose headers match its fingerprint import automatically; a file of a different format goes through
  detection again. Value maps stay the shared ones (an admin cannot add status aliases here; new aliases are a data change
  in the importer after a Technical Department decision).
- **Project:** the uploader still names the project (legacy files have no Project Code cell). A code that does not exist
  yet creates the project as **pending** (D7), exactly like an unknown unified Project Code. Review days come from the
  project settings (admin-editable, C1/Q14); a new project starts with the default review days of new projects until an
  admin sets them (the overdue of its legacy rows is calculated from them).
- **Owners:** detection, synonym union and mapping validation: data engineer (`packages/importer`, pure); saved profiles,
  the waiting run and the mapping endpoints: `importing` (data engineer); table and migration: database engineer;
  contract (mapping proposal, saved profile, new run state and code): API engineer. Contract and schema need the
  architect's approval (CONTRIBUTING.md §6).

Consequences: any project's old log can be brought in without a code release; the six built-in profiles keep their tested
results (`fixtures/legacy-expected.json` unchanged); a wrong guess cannot slip in silently (ambiguity → mapping). − One
more waiting state and screen (mapping) for admins; generic results depend on how close an unknown file is to the known
variants; saved profiles are deleted with the rest of the legacy importer when it retires.

**A3 review (2026-11-18, architect, against the build of the data engineer).** Where the build differs, this note wins:
- *Accepted as built.*
  - **Saved mapping:** it is used when its header texts still exist in the file; this is the "fingerprint".
  - **Synonyms:** for the five required fields they come from the union of the profiles' `headers`. Optional fields
    (subcontractor, title, ...) use a small table in `packages/importer/legacy/generic/` that is deleted with the legacy
    importer. Unified v1 aliases are not merged (optional). Scoring: complete mapping first, then exact synonym 1.0,
    multi-word containment 0.6.
  - **Log type:** the uploader's choice is used.
  - **SD category map:** only for the built-in projects; other projects get Category `?` with the existing warning.
  - **No waiting run:** the legacy upload is interactive. `MAPPING_REQUIRED` is a 200 answer with the proposal, and
    nothing is imported. The file bytes are kept 24 h so the admin's mapping can finish the same upload.
  - **Storage:** the saved mapping is a `mapping_profiles` row (`legacy-custom-<project>-<log>`, version incremented on
    each save). There is no new table.
- *Required changes.*
  - **Ties:** when two columns score equally for a **required** field, or two sheets score equally, the answer is
    `MAPPING_REQUIRED` (with the proposal) instead of the leftmost column. This is the "no silent guess" rule.
  - **Log type warning:** a file warning when the columns point to the other log type (e.g. drawing columns in an MS
    upload).
  - **Audit:** the `legacy.mapping.saved` audit entry carries the full saved mapping (sheet, header row, log type,
    columns) and its version, so every earlier version can be rebuilt from the audit trail. The row itself may be updated
    in place.
  - **Unknown project code:** handled as stated above (pending project), or refused with a clear error. Never a silent
    import into another project.
- *Follow-up (2026-11-18): done, verified.* Ties on required fields → `MAPPING_REQUIRED`; `LOG_TYPE_MISMATCH` warning; the
  audit entry holds the full mapping + version; every built-in file re-detects without its profile (same header row and
  required columns); importer 174 tests, built-in fixtures unchanged; docs/data/legacy-import-mapping.md §13. Unknown
  project: the legacy route is project-scoped (`/projects/{projectId}/legacy-files`), so an unknown project is 404 and a
  profile of another project is 422 `PROJECT_CODE_MISMATCH`. Nothing lands elsewhere. **Open gap:** a project is created
  only by a unified upload (C4, pending, D7), so a project that has *only* old-format logs cannot be created yet. That
  would block D23 for such projects. Proposed: an admin-only `POST /projects` (code, name) that creates a **pending**
  project through `projects` (same rules as an unknown C4). This needs a team decision, a contract change and the
  use case (be-core).
- *Decision (2026-11-18): admin-created projects.* An admin can create a project with `POST /api/projects`
  (admin only). The project is created **ACTIVE**, because the admin is the approver. The D7 pending state stays for codes
  that appear by themselves in a unified file.
  - **Body:** `code` (required, unique), `name` (required), optional review days Rev 0 / resubmission (the I4 / I5
    meaning) and rejection target. Defaults otherwise: the review days of new projects and a 0.10 rejection target (D3).
  - **Code rules:** the same as cell C4. Trimmed, and unique case-insensitively. The template placeholder (`iXXX`) is
    refused here, because only a file import treats it as a warning. A duplicate code is 409 `CONFLICT`.
  - **Then:** the admin assigns members as today. Old-format logs upload through `/projects/{projectId}/legacy-files`.
  - **Later unified file:** a unified file whose C4 matches the code (case-insensitive, `findProjectByCode`) syncs into
    this project. There is no pending step, and the `LEGACY_SWITCH` hold applies as usual.
  - **Audit:** the creation is audited as `project.created`, with the actor and the full body.
  - **Owners:** the use case and controller belong to `projects` (be-core). The contract and endpoint entry belong to the
    API engineer, with the architect's approval.

**A4 (2026-12-16): the switch shows its figures, asks first, and can be undone.**
One click on Confirm of a held `LEGACY_SWITCH` file put a whole old-format log aside, while its card said "add 0, change 0,
remove 0": the counts were those of the last *applied* run, and a held file has none. "The legacy rows are retired" was also a
one-way step, so a wrong file could not be taken back.
- **Figures.** A waiting file reports what confirming it would do, from its held run: the rows and submittals it brings and, for
  a switch, the rows and submittals of the old-format log that are put aside. Submittals count the latest revisions, as on the
  dashboard. Runs held before this amendment only know their rows; the app then says rows.
- **Question.** Confirm asks first whenever data would leave (the old-format log, or rows of the file in use). It names the
  project, the log and the file, and says what leaves, what comes and how to go back. A file that only adds or changes rows is
  confirmed at once, as before. Deciding still needs `legacy:switch` (and `legacy:import` for an old-format run).
- **Undo.** Undo import of the file that made the switch brings back the rows *that* switch put aside (marked by
  `retired_by_sync_run_id`) and sets their files in use again, in one transaction with taking the new rows out; audited as
  `legacy.restored` beside `import.undone`. Deleting that file does the same. "Use this file again" puts the old-format log aside
  again (`legacy.switched`). While the old-format log is back, old-format uploads are accepted again, and the next
  current-template file is held like the first one. No schema change.
- **What undo does not bring back.** The project's name, client, consultant, review days and lists that the current-template file
  set stay. Overdue days of the old-format rows are therefore calculated with the review days the project has now. The question
  before confirming says that they stay; an administrator can correct them in the project's settings.

## Amendment (2026-12-18): one import route for old-format logs
The product owner removed the older import routes that no screen used. Old-format logs are no longer uploaded through
`POST /projects/{projectId}/legacy-files` or mapped through `POST .../legacy-mapping`; the profile list
`GET /mapping-profiles` is gone too. They are imported on the Import page like every log: `POST /imports/analyse`, then
`POST /imports/{uploadId}/commit` with the log type and Project Code (D30). A layout nobody registered answers
`MAPPING_REQUIRED` at the analysis, and the commit carries the admin's `mapping` (saved as the project's profile, audited as
before). The rules of this ADR are unchanged: `legacy:import` only, refused once the log switched (409
`LEGACY_UPLOAD_REFUSED`), all revisions, MEP excluded, the `LEGACY_SWITCH` hold. Undo and delete are the Files actions (D32).
The 2026-11-18 notes above that name the removed routes describe the state of that date.

## Amendment (2026-12-18, product owner): no pending projects
The "pending (D7)" project of the sections above is gone. An old-format file of a code that does not exist yet creates the
project **ACTIVE** at the commit, which only an admin may do (`legacy:import` is admin only anyway); `POST .../approve` and
the Approve action were removed. A project left pending from before is activated by an admin in its settings.
