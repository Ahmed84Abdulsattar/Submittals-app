# API conventions

Applies to the NestJS API. Shapes live in `packages/contracts`; this page is the
human-readable rulebook. A change to a contract needs the architect's approval; a breaking change needs a new version or an ADR.

## 1. Base URL, versioning
- Base path `/api`. Every project-owned resource sits under `/api/projects/{projectId}/...` so a user can only ever reach data
  of a project they are scoped to (enforced centrally in the backend).
- No version segment yet. A breaking change introduces `/api/v2/...`; v1 keeps working during the overlap.

## 2. Resources and verbs
The endpoint list is defined in `docs/api/contracts-v2-impact.md` section 3 (the v1 list was removed 2026-10-20). Summary:
| Area | Paths (under `/api`) | Details |
|---|---|---|
| Health, config | `/health`, `/app-config` | impact doc section 3 |
| Projects, portfolio | `/projects`, `/projects/{projectId}`, `/portfolio/projects`, `/portfolio/kpis`, `/portfolio/submittals` | section 3 |
| Register | `/projects/{projectId}/submittals` (+ `/{id}`, `/{id}/revisions`, `/{id}/comments`, `/{id}/attachments`) | sections 1.3-1.6, 5 |
| KPIs, export | `/projects/{projectId}/kpis`, `/projects/{projectId}/exports/submittals`, `/projects/{projectId}/exports/corrections` | section 1.7; exports in section 3b |
| Reference data | `/projects/{projectId}/reference-lists`, `/projects/{projectId}/filter-options`, `/portfolio/filter-options` | section 3 |
| Import, files, sync | `POST /imports/analyse`, `POST /imports/{uploadId}/commit` (D30, unified and old-format logs), `/files` (+ `/{fileId}`, `/undo`, `/reuse`, `DELETE`, D32), `/review-rows`, `/projects/{projectId}/source-files`, `.../sync-runs/{runId}` (+ `/confirm`, `/reject`), `POST /integrations/sharepoint/poll` | section 1.8, 3; the older upload, legacy-files, legacy-mapping, sync-run list, row-warnings, mapping-profiles and manual sync routes were removed 2026-12-18 |
| Issues, lessons learned | `/issues` (+ `/{issueId}`), `/lessons` (+ `/{lessonId}`) | company-wide, no project in path, body or answer (D46, ADR-0017 B); managed in the app (Q10) |
| Lessons review | `/lessons/{lessonId}/submit`, `/review`, `/change` | management review (ADR-0022): what the list and the single read answer depends on the caller; 404 for a lesson they may not see, 409 `LESSON_REVIEW_STATE` when its state does not allow the action |
| Subcontractor merges | `/subcontractor-merges` (+ `POST /{mergeId}/undo`) | company-wide, admins (ADR-0015 A2); undo is a POST because it needs a reason |

Names are plural nouns, kebab-case. Business actions that are not CRUD are sub-resources (`revisions`, `confirm`, `undo`).

## 3. Lists
Query parameters (all optional):
- `page` (1-based, default 1), `pageSize` (default 50, max 200).
- `sort` = `field` or `-field` (descending). Allowed fields are listed in the schema (e.g. `submittalRef`, `dateSubmitted`, `status`).
- `q` = free text, case-insensitive substring over reference and title.
- Filters: `logType`, `discipline` (canonical codes only, D48), `category`, `group`, `subcontractor`, `status`, `revisionState`, `location1-3` (SD only) accept one value or a comma-separated list (`status=B,UR`).
- Unknown parameters are rejected with 400 (`VALIDATION_FAILED`), never ignored.

Envelope:
```json
{ "items": [], "page": 1, "pageSize": 50, "total": 250, "totalPages": 5 }
```

Comments of a row (`GET /projects/{projectId}/submittals/{id}/comments`) take `page` and `pageSize` only, and their pages
count back from the newest: page 1 is the latest `pageSize` comments (so a comment just posted always shows), page 2 the
ones before them. Inside a page the items run oldest to newest; a client that shows older comments puts the higher page
above. `total` is the number of comments on the row.

## 3b. Exports (.xlsx, ADR-0031)
- Every export is **one project**: `GET /projects/{projectId}/exports/submittals` and `.../exports/corrections`. There is no
  portfolio export (the `/portfolio/exports/*` routes were removed 18 Dec 2026).
- An export takes the list's filters and sort, without `page` / `pageSize`, and a period of **whole months**:
  `fromMonth` / `toMonth` (`YYYY-MM`), both or none. None = the whole project; the same month twice = one month. One month
  alone, `toMonth` before `fromMonth`, a bad month, or the day parameters `from` / `to` give 400 `VALIDATION_FAILED`.
- The server turns the months into the first and the last day and applies the register's date rule (Date Submitted, or
  Planned Submission Date for NS rows). Corrections use the month the correction was made, in the business time zone (`BUSINESS_TIME_ZONE`).
- The answer is an attachment named by `submittalExportFileName` / `correctionExportFileName` in `packages/contracts`, e.g.
  `i128-SD-2026-01_to_2026-03.xlsx`, `i128-SD-all.xlsx`, `i128-corrections-2026-02.xlsx`.

## 4. Errors (RFC 7807, `application/problem+json`)
```json
{ "type": "about:blank", "title": "Submittal not found", "status": 404, "code": "NOT_FOUND", "detail": "...", "errors": [] }
```
`errors[]` entries carry `{ path, message, code? }` where `code` is the domain rule id (e.g. `STATUS_REQUIRED_WHEN_SUBMITTED`). Top-level `code` is a stable machine value the UI branches on: `VALIDATION_FAILED` (400, `errors[]` = `{ path, message }`),
`NOT_FOUND` (404), `CONFLICT` (409), `IMPORT_FILE_INVALID` (422), `FORBIDDEN` (403), `UNAUTHENTICATED` (401), `INTERNAL` (500),
`ISSUE_STATUS_TRANSITION_NOT_ALLOWED` (422, D57: an issue status change other than Open -> Closed, Closed -> Reopened,
Reopened -> Closed; re-sending the current status is no change). The full list is `PROBLEM_CODES` in contracts.
Never parse `title` or `detail` in code.

## 5. Data formats
- Dates with a time (`updatedAt`, `createdAt`, `appliedAt`): ISO 8601 UTC, `2026-09-30T08:15:00.000Z`.
- Calendar dates with no time (`dateSubmitted`, `dateReturned`, `plannedSubmissionDate`): `YYYY-MM-DD`.
- Ids are opaque strings (UUIDs). Codes (discipline, building, status) are the project's own code values, e.g. `STR`, `B2`, `UR`.
- Rates are unrounded fractions 0..1 computed by `@innovo/domain`; the UI formats them.
- JSON is camelCase. Nullable fields are explicit `null`, never missing.

## 6. Imports (idempotent)
1. `POST .../imports` stores nothing in the register. It parses the workbook and returns an `ImportPreview` with a `previewId`,
   `errors[]` (sheet, row, column, reason), counts and rows for `new`, `changed` (with field diffs) and `unchanged`.
2. `POST .../imports/{previewId}/confirm` with body `{ "snapshotMonth": "2026-09" }` (the preview proposes `reportMonth`; the user may correct it) applies exactly that preview and creates the `MonthlySnapshot` of that month. Rows stored but missing from the file are kept, never deleted; the preview counts them in `submittalsNotInFile`.
3. Re-importing the same file produces 0 new and 0 changed rows. Rows match on the upsert key (project, log type, `submittalRef`, `rev`) of ADR-0007 section 7 (this replaces the old `importKey` `reference|revisionNo|submittedAt`). If the same Ref. + Rev. appears twice in one file, both rows are kept (row order / Date Submitted is added to the key) and a `DUPLICATE_REF_REV` row warning is raised; it is no longer ignored. Rows that disappear from the file are soft-removed, never deleted. A correction that puts the return date before the submission date is a 400 field error on `dateReturned`; imports only warn.

4. Confirming the same preview twice returns the same `ImportResult` (idempotent) and creates no second snapshot.
   A preview that no longer exists answers 404; a preview made stale by edits made since answers 409 `CONFLICT`.

## 7. Security at the edge
Every route declares one permission (e.g. `submittals:read`, `submittals:write`, `imports:run`). The project in the path
is checked against the caller's memberships before any handler runs.

## 7b. Sessions, CSRF and the edge (backend, ADR-0013)
- **Session:** `POST /api/auth/login` sets `innovo_session` (random token; httpOnly, Secure, SameSite=Strict, `path=/`); the database keeps only its SHA-256 hash. Sliding idle expiry (`SESSION_IDLE_MINUTES`). Logout and a password reset end sessions server-side.
- **CSRF:** login also sets `innovo_csrf` (readable by the web app; an HMAC of the session with a server secret). Every write (POST, PUT, PATCH, DELETE) except login must send the same value in the `x-csrf-token` header, else 403 `FORBIDDEN` (rule code `CSRF_TOKEN_INVALID`). A browser `Origin` on a write must be an allowed origin (`ALLOWED_ORIGINS`, default: the API's own host), else 403 (`ORIGIN_NOT_ALLOWED`). The live web client must echo the cookie in the header.
- **Order of checks**: session (401), then the temporary-password allow-list (403 `PASSWORD_CHANGE_REQUIRED`; only `GET /me`, `POST /auth/change-password` and `POST /auth/logout` pass), then permission (403), then project scope (404).
- **Every route declares its access** in code (`@Public`, `@Authenticated`, `@RequirePermission`); a route without one is refused. The table of routes and permissions is `ENDPOINTS` in `packages/contracts/src/endpoints`; the generated OpenAPI file is `packages/contracts/openapi.json` (regenerate with `pnpm --filter @innovo/contracts openapi`) and is served at `/api/docs`.
- **Project scope:** a route with `:projectId` is allowed for an admin (any existing project) or a member of an ACTIVE project; otherwise 404 (never reveals that the project exists). Portfolio routes use the caller's visible project ids.
- **Errors:** one filter; typed domain errors map by `code` (`DOMAIN_ERROR_PROBLEM` in contracts), importer limit errors answer 422 `IMPORT_FILE_INVALID`, unknown failures answer 500 `INTERNAL` without the cause (it is logged with the `x-request-id`, which every response carries).

## 8. Log corrections (replaces the log edits gate)
Excel is the master: the API has no endpoint to create rows or revisions and none to patch a row. Only the Technical Manager (`submittal:correct`)
can correct an Input field of a row, as a field-level override with a mandatory reason, an audit trail and a "corrected" flag
(`POST .../submittals/{id}/corrections`, `GET .../corrections`, `.../correction-conflicts`). A later sync auto-resolves a correction when Excel equals it,
or raises a conflict for the Technical Manager. `ALLOW_LOG_EDITS` (default `true`) is a kill switch: when `false`, correction writes answer 403
`LOG_EDITS_DISABLED`; without the permission they answer 403 `FORBIDDEN`. Comments, attachments and issues are always allowed.
`GET /api/app-config` exposes the flag. Details: `contracts-v2-impact.md` section 11.1.

## 8b. Legacy rows and rates
Rows have `source: UNIFIED | LEGACY`; legacy rows are history only and appear only with `includeLegacy=true` (impact doc 11.2). Rates (fractions)
appear only in summary shapes (dashboards, tile strips); detailed endpoints return counts and raw values as Excel shows them (impact doc 11.4).

## 9. Changed 2026-10-20
The unified SD/MS templates synced from SharePoint (ADR-0007, ADR-0008) change the resources, filters, KPIs and the import flow of every project.
Full list of contract, mock and client changes and the migration order: `docs/api/contracts-v2-impact.md`. Section 2 is now a pointer table; section 6 is
updated for the upsert key and duplicate handling, and section 8 holds the correction model (R4, 2026-10-20).
