# ADR-0017: Canonical disciplines with variants, and company-wide issues and lessons
- Status: Accepted
- Date: 2026-11-23
- Deciders: product owner (D46, D48, 23 Nov 2026), architect; database, api, backend and importer engineers informed

## Context
**D48.** A submittal's discipline is one of **9 canonical disciplines**: GEN General / Project-wide, STU Structural, CIVIL
Civil & Infrastructure, ARC Architectural, INT Interior Design, VET Vertical Transportation, LAN Landscape, BMU Façade,
OT Others. Files use other codes for the same discipline (STR, ST, AR, ID, VT, VTR, LA, LS, FAC). An unknown code counts as
Others with a row warning, so it can be fixed in Excel. It must be reference data, not code constants (CONTRIBUTING.md §4.7), and
existing rows are re-mapped.

Where a discipline comes from today (verified in code):
- **Unified SD / AB / MS**: never read from the row. The Discipline column (F) is a calculated VLOOKUP; the importer ignores
  it and the domain derives it from Category (SD / AB) or Material Item → Category (MS) through the Lists' **Default
  Discipline** column E (`classificationOf`, docs/05 §4 rule 8). The template's own Lists use the old 8 codes (GEN STR CIV ARC
  FAC ID VT LAN). The Submittal Ref. No. is **not** parsed for a discipline segment, and this ADR does not add that.
- **Legacy**: the source Discipline column, first normalised by the legacy profile (`normaliseDiscipline`), used when the
  category gives none (ADR-0011).
- Stored: `disciplines` per reference set (template default or project Lists), `categories.default_discipline_id`, and the
  computed read-model column `submittal_rows.discipline` (rebuilt each sync / correction, ADR-0009). Frozen month-end
  snapshots hold their own copy (ADR-0010).

**D46.** Issues (Area of Concern, Impact Log) are **company-wide**: no project field, no project filter, no project name on
those pages. Existing issues keep their stored project, hidden and nullable. Supersedes the project link of Q10 (docs/05 §11.3).
The owner extended D46 the same day to **Lessons learned**: company-wide too.

## Options considered
Discipline variants:
1. **Constant map in code** (like the legacy normaliser). Con: violates §4.7, a new variant needs a release. Rejected.
2. **`variants text[]` column on `disciplines`.** Pro: one table. Con: the database cannot keep a variant unique across a set.
3. **`discipline_variants` table** per reference set, unique on the normalised code. Pro: the DB enforces "one variant →
   one discipline", the admin can edit variants without touching codes. Chosen.

Existing rows:
1. **Re-derive on read** (map stored codes in every query). Con: a second mapping path in SQL / every reader, KPI `GROUP BY`
   would need merging afterwards, the old codes stay in the table forever. Rejected.
2. **SQL `UPDATE ... CASE` in a migration.** Con: a business rule in SQL (§4.5), a second copy of the mapping. Rejected.
3. **Migration for reference data only + re-evaluate the computed read model through the domain.** Inputs (category,
   material item, source discipline) are never touched, so Excel stays the master (Q9); only the computed `discipline` and
   `warnings` columns change, exactly as a sync would change them. Chosen.

Issues: (1) keep the project route and add a portfolio route — con: two ways in, project field still needed; (2) **one
company-wide route, project column kept nullable and hidden** — chosen.

## Decision
### A. Disciplines (D48)
1. **Reference data.** The canonical list lives in the template version's reference set (scope `TEMPLATE`), seeded from
   `docs/data/reference/disciplines.csv` (code, name, variants, fallback). Each discipline has 0..n **variants**
   (`discipline_variants`: reference set, discipline, `code` stored trimmed + upper-case, unique per reference set on
   `code`; a trigger refuses a variant equal to a discipline code of the same set). Exactly one discipline per set is the **fallback** (`disciplines.is_fallback`, OT). The canonical code itself
   always matches; it need not be repeated as a variant.
2. **Seed for unified-v1** (variants include the template's own old Lists codes, so no file becomes unknown):
   GEN — · STU STR, ST · CIVIL CIV · ARC AR · INT ID · VET VT, VTR · LAN LA, LS · BMU FAC · OT (fallback) —.
   `CIV` is an architect addition to D48: the unified template's Lists use it for every civil category.
3. **The canonical set is not taken from a project file.** A project's Lists may still set each category's Default Discipline
   (column E, any variant); the file's own Discipline / Description table is ignored. Project settings
   `disciplines` = the template set with variants (`ProjectSettings.disciplines`, `DisciplineDefinition.variants` /
   `fallback`).
4. **Resolution** is one domain function, `resolveDiscipline(value, disciplines)` in `packages/domain`: trim, case-insensitive,
   spaces collapsed (the same `listKey` as all Lists lookups), match the canonical code or any variant. `classificationOf`
   resolves the category's default discipline, else the legacy source discipline:
   - resolves → canonical code;
   - a value that does not resolve → fallback (OT) + `UNKNOWN_DISCIPLINE` row warning (now raised for unified rows too),
     field `discipline`, text "Discipline 'XYZ' is not in the list; counted as Others" (`ClassificationResult.unresolvedDiscipline`
     carries XYZ as written);
   - no value at all (blank or unknown category / item) → fallback (OT), no discipline warning (the category / item warning
     already flags the row). Category and group still show `?` (docs/05 §4 rule 8 unchanged for them).
   So every row's discipline is one of the 9; `?` no longer appears as a discipline. Without a fallback in the set (should
   not happen once seeded) the result is `?`, as before.
5. **Legacy.** The legacy profile's synonyms (`structural`, `se`, `arch`, ...) stay legacy-profile data (ADR-0011); its
   output is then resolved by the same `resolveDiscipline`, so old or new codes both work. `ot` now means **OT**, no longer GEN.
6. **Storing Lists.** When a project's Lists are stored, `categories.default_discipline_id` points to the canonical
   discipline of the template set, resolved with `resolveDiscipline` (unknown → fallback, with a sync-run warning).
7. **Existing data (backward compatible, Excel stays master).**
   - Migration (database engineer): create `discipline_variants`, add `disciplines.is_fallback` (default false); in every
     reference set rename the codes **in place** (STR→STU, CIV→CIVIL, ID→INT, VT→VET, FAC→BMU; ids and
     `categories.default_discipline_id` preserved), set the D48 names, add OT (fallback) and the variants.
   - Backfill (backend engineer), **not in SQL**: the read-model refresher re-runs `classificationOf` over the stored inputs
     of every project + log type once after the migration (idempotent, safe to re-run) and rewrites only
     `submittal_rows.discipline` and the discipline / category warnings, then refreshes the KPI views. The next sync would
     produce the same result.
   - **Frozen snapshots are not rewritten** (ADR-0010). Their stored codes are shown through `resolveDiscipline` for the label
     only; a re-close by an admin produces the canonical codes.
8. Filters and breakdowns use canonical codes only (`byDiscipline` lists the 9 in settings order, OT included).

### B. Company-wide issues and lessons (D46)
1. **Schema** (expand only): `issues.project_id` and `lessons.project_id` are nullable; both FKs are `ON DELETE SET NULL`
   (issues was `Restrict`). Existing values are kept, hidden. New issues and lessons are stored with `NULL`. New list
   indexes: issues `(type, status)`, `(target_date)`; lessons `(date DESC, id)`. The project-prefixed indexes are dropped in a
   later contract step.
2. **Contracts / endpoints**: `GET|POST /api/issues`, `PATCH /api/issues/{issueId}`; `GET|POST /api/lessons`,
   `GET|PATCH|DELETE /api/lessons/{lessonId}`. The `/api/projects/{projectId}/issues|lessons` routes are removed (no external
   client yet). `Issue*` schemas stay without a project field; `Lesson` loses `projectId`, `LessonListQuery` loses
   `projectIds`. `ProjectDeletePreview` drops the issues and lessons counts.
3. **Access**: permissions unchanged — issues `issues:read` / `issues:write`, lessons `projects:read` / `lessons:write` (no
   new `lessons:read`). There is no project scope or membership check any more: every user with the read permission sees
   every issue / lesson.
4. **Project delete**: issues and lessons are never deleted with a project. Their purge parts only clear the hidden link
   (`project_id = NULL`) inside the purge transaction; the `SET NULL` FK is the backstop. Neither module imports `projects`.

## Consequences
- docs/05 gains an amendment (§13); docs/02's dependency table loses `issues → projects` and `lessons → projects`.
- Contracts: `ReferenceLists.disciplines[]` gains `variants: string[]` and `fallback: boolean` (API engineer), served from the
  template set (never the file's own discipline table). Discipline
  filter / breakdown values are canonical codes. Mock API and web use the domain seed, so they follow automatically.
- Fixture expectations with old codes or `?` as a discipline (`docs/data/fixtures/*-expected.json`) change to canonical codes.
- New variants or a renamed code are a data change (admin / seed), never a release.

## Amendment A1 (2026-12-15, product owner decision of 14 Dec 2026): an issue may name its projects
- Issues stay **company-wide**: everyone with `issues:read` sees every issue. An issue may name **one or more projects**
  (`issues.project_ids`, `projectIds` in the contract); none is fine. The hidden `issues.project_id` column is not used for this.
  A writer may only add projects they can open (`ISSUE_PROJECTS_UNKNOWN`, 400); projects already named stay.
- The link is used for the project's month-end report (ADR-0010 A4), which lists the issues raised or closed in the month.
- Issues also record the category of impact, how they were solved, the actions taken and when they were closed.
- `reporting` may import `issues` (`index.ts`: `ProjectIssues.namingProject`). Lessons learned keep having no project link.

## Amendment A2 (2026-12-15): an issue may name the submittals it affects
- At most 20 submittals per issue, as **project + log type + Submittal Ref. No.** (table `issue_submittals`), never a row or
  a revision: rows come and go with the Excel files, the link stays. The answer carries the title and the latest revision to
  open; a Ref. no longer in its log stays listed as such until someone takes it away.
- Issues stay company-wide, but a reader sees only the linked submittals of projects they can open (row-level security). A
  writer may add only submittals they can open (`ISSUE_SUBMITTALS_UNKNOWN`, 400); links they cannot see are left as they are.
- `GET /issues?submittalId=` answers the issues of a submittal from any of its revisions: the "Issues" tab of the register's
  side panel. Adding a submittal in the form also ticks its project (A1); the writer may untick it.
- Deleting a project deletes its links (FK cascade); the issue stays. `issues` may import `submittals` (`SubmittalLookup`).

## Amendment A3 (2026-12-17): the Issues page can be narrowed to one project
- Since A1 an issue names its projects, so the page shows their codes under the title and has a **project picker** (every
  issue without one). Issues stay company-wide; an issue without a project is found under "All projects" only.
