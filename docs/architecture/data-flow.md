# Data flows

How data moves through the platform: the Excel import pipeline, the SharePoint sync, month-end close, the submittal
lifecycle and sign-in. Business rules: [docs/05-unified-template-brief.md](../05-unified-template-brief.md); decisions:
ADR-0007 (import contract), ADR-0008 (SharePoint sync and holds), ADR-0010 (snapshots), ADR-0011 (legacy importer),
ADR-0012 (corrections), ADR-0013 (accounts).

## 1. Excel import pipeline
Every log file, whether it was uploaded by hand or downloaded from SharePoint, goes through the same `SyncFile` use case
of the `importing` module. Uploads run it in the api process (behind a bounded worker-thread pool); SharePoint files run it
in the worker as the `importing.sync-file` job.

```mermaid
flowchart TB
  subgraph ANALYSE["1. Analyse — POST /api/imports/analyse (sync:run)"]
    UP["multipart upload<br/>size limit, type by magic bytes,<br/>zip-bomb pre-scan, macro workbooks refused"]
    STORE["bytes stored through StoragePort"]
    PARSE["packages/importer in a worker thread<br/>(120 s timeout, heap cap)<br/>header cells C3–C6, I3–I5; columns by header text<br/>via the mapping profile; Lists sheet"]
    PREVIEW["manifest: project (from C4), log type,<br/>row counts, warnings, rows to review"]
    UP --> STORE --> PARSE --> PREVIEW
  end
  subgraph COMMIT["2. Commit — POST /api/imports/{uploadId}/commit"]
    RULES["packages/domain<br/>row keys, L/S/X, status, discipline / group;<br/>Overdue Days kept as read"]
    DIFF["diff against the stored rows<br/>of the project + log type"]
    HOLD{"hold?"}
  end
  subgraph TX["3. Sync transaction (one PostgreSQL transaction)"]
    LOCK["advisory lock sync:project:logType<br/>(then lists:project)"]
    UPS["submittals: upsert rows on row_key,<br/>soft-remove missing rows,<br/>retire legacy rows on a confirmed switch"]
    REC["submittals: reconcile corrections<br/>Excel = correction → RESOLVED<br/>Excel unchanged → still ACTIVE<br/>Excel changed → CONFLICT"]
    RM["rebuild read-model columns<br/>from the effective values"]
    RUN["sync run + warnings + skipped rows;<br/>file ACTIVE, previous one SUPERSEDED"]
    LOCK --> UPS --> REC --> RM --> RUN
  end
  KPI["4. Committed: the KPI counts, the register index<br/>and the log version were written with the rows"]
  REJ["file rejected<br/>(missing required column or Project Code)<br/>last good data stays live"]
  WAIT["run NEEDS_CONFIRMATION<br/>nothing applied, last good data stays live<br/>Import page: Needs your attention"]
  PREVIEW --> RULES
  PARSE -->|invalid| REJ
  RULES --> DIFF --> HOLD
  HOLD -->|no| LOCK
  HOLD -->|yes| WAIT
  WAIT -->|"confirmed (sync:run, ADR-0008; a held legacy run: legacy:import; LEGACY_SWITCH: legacy:switch)"| LOCK
  RUN --> KPI
```
Holds (ADR-0008 A1 / A3), thresholds configurable by environment variable:
| Hold | When |
|---|---|
| `MANY_ROWS_REMOVED` | the diff would soft-remove more than 20 % of the records (`SYNC_HOLD_MANY_REMOVED_PERCENT`) |
| `EMPTY_FILE_WOULD_REMOVE_ALL` | an empty file would remove every record |
| `TOO_MANY_SKIPPED` | more than 25 % of the rows were skipped (`SYNC_HOLD_TOO_MANY_SKIPPED_PERCENT`) |
| `LEGACY_SWITCH` | first unified sync of a project + log type that still has legacy rows; shows how many will be retired |

Other outcomes:
- **Unknown Project Code** → a new **pending** project, visible to admins only until approved.
- **Rows missing required data** are held as "rows to review"; an admin accepts them (stored with
  `accepted_with_missing_data`) or rejects them. Rows without a Submittal Ref. No. are skipped and listed.
- **The same file again** changes nothing (idempotent on `(project_id, row_key)`; unchanged content is detected by
  SHA-256 and not parsed again).
- **Failure** in the transaction rolls everything back; the failed run is recorded afterwards in its own transaction.
- **Undo import** (admin, requirement D31) takes an import back; the Files list shows it as Undone.

### Transitional legacy path (ADR-0011)
An admin (`legacy:import`) uploads an old-format log, choosing project, log type and a per-project **legacy mapping
profile** (header positions, aliases, value maps for status, discipline, category, location, MEP exclusion). The same
pipeline runs with that profile: SD drawing rows are combined into one submittal per Ref. + Rev., all revisions are
imported, MEP rows are skipped (`MEP_EXCLUDED`), and Overdue is calculated and flagged (`overdue_source = CALCULATED`).
When the unified file for that log type first syncs, the `LEGACY_SWITCH` hold applies; after confirmation the legacy
rows get `retired_at` (read-only history) and further legacy uploads for that project + log type are refused.

## 2. SharePoint sync
```mermaid
sequenceDiagram
  autonumber
  participant CRON as pg-boss schedule (worker)
  participant SP as integrations/sharepoint
  participant G as Microsoft Graph
  participant IM as importing
  participant Q as pg-boss queue
  participant DB as PostgreSQL
  CRON->>SP: integrations/sharepoint.poll (every SHAREPOINT_POLL_MINUTES)
  SP->>DB: read delta link per watched folder (integration_state)
  loop SD, MS and AB folders
    SP->>G: GET delta (since the stored link)
    G-->>SP: changed items + new delta link
    SP->>SP: compare eTag with the known source file
    SP->>DB: store the new delta link
    SP-)IM: SourceFileChanged (per new file version)
  end
  IM->>Q: send importing.sync-file (key = source file, one active)
  Q->>IM: run job (worker, as SYSTEM)
  IM->>G: download the file version
  IM->>IM: SyncFile pipeline (section 1)
```
- Authentication (`SHAREPOINT_AUTH`): `app` = an Entra ID app registration with `Sites.Selected` read on the site
  (client credentials, production); `delegated` = a developer's device-code sign-in for development and demos (the
  refresh token is stored encrypted with `SHAREPOINT_TOKEN_KEY`).
- The Graph client exists only in `integrations/sharepoint/infrastructure`; `importing` sees only `SourceFilesPort`.
- With `SHAREPOINT_ENABLED=false` nothing polls and manual upload keeps working. An admin can trigger "poll now"
  (`POST /api/integrations/sharepoint/poll`). `submittals sharepoint-check` (CLI in the api image) verifies token, site,
  library and folders in one step.

## 3. Technical Manager correction
```mermaid
sequenceDiagram
  autonumber
  actor TM as Technical Manager
  participant API as api (submittals)
  participant DB as PostgreSQL
  TM->>API: POST /projects/{p}/submittals/{id}/corrections {field, value, reason}
  API->>API: submittal:correct? ALLOW_LOG_EDITS? input column? reason given?
  API->>DB: BEGIN, then advisory lock sync:p:logType (wait ≤ 10 s, else 409 SYNC_IN_PROGRESS)
  API->>DB: insert correction (ACTIVE), update overrides, rebuild read model, audit entry
  Note over API,DB: the log's KPI counts, register index and version are written in the same transaction
  API->>DB: COMMIT
  Note over API,DB: the next sync reconciles it: RESOLVED, still ACTIVE, or CONFLICT for the TM to decide
```

## 4. Month-end close
```mermaid
sequenceDiagram
  autonumber
  actor A as Admin
  participant API as api (reporting)
  participant D as packages/domain
  participant DB as PostgreSQL
  A->>API: GET /months/awaiting-close
  API-->>A: ended months not yet closed
  A->>API: POST /projects/{p}/snapshots/{month}/close (snapshot:close)
  API->>API: month ended? (else 409 MONTH_NOT_ENDED)
  API->>DB: read the last good effective rows of the project + log type
  API->>D: buildMonthEndSnapshot(rows, settings, month)
  D-->>API: KPIs, breakdowns, 12-month progress, frozen L rows
  API->>DB: insert month_snapshots (version n) + month_snapshot_rows (append-only)
  Note over A,API: re-close: snapshot:reclose with a required reason inserts version n + 1
```
- The job `reporting.month-end` drafts the month that ended (1st to 5th) and freezes a draft nobody confirmed after five
  days; an admin confirms a draft with one click (ADR-0010 A4). There is no update or delete path.
- Values are the **effective** ones (corrections applied; each corrected field also keeps its Excel value); legacy rows of
  projects not yet switched are included, retired rows are not; held runs are excluded.
- Progress and month-to-month comparisons read the newest version of each closed month; the current month is "live"
  and ended months not yet closed are "not closed". Exports (Excel, PDF) are generated from the stored snapshot.
- The portfolio view of a closed month sums the project snapshots of one log type and recomputes the rates.

## 5. Submittal lifecycle
The app derives the lifecycle from the log rows; it never runs its own workflow and creates no rows or revisions.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> NS: Planned date set
  NS --> UR: Date Submitted filled
  [*] --> UR: submitted directly
  UR --> A: code A
  UR --> B: code B
  UR --> E: code E
  UR --> C: code C
  UR --> D: code D
  UR --> TR: code TR
  A --> [*]: closed (approved)
  B --> [*]: closed (approved, clear copy if needed)
  E --> [*]: closed (for information)
  TR --> [*]: terminated, row marked X
  C --> NextRev: revise and resubmit
  D --> NextRev: rejected, resubmit
  NextRev: new row, same Ref. No., Rev + 1
  NextRev --> UR
  note right of NextRev
    The older revision becomes S (superseded).
    KPIs count only the latest revision (L).
  end note
```
| Status | Meaning | KPI bucket |
|---|---|---|
| NS | planned, not submitted | Not submitted (late vs plan when the submission delay > 0) |
| UR | submitted, no consultant code yet | Under review |
| A, B | approved, approved as noted | Approved |
| C, D | revise and resubmit, rejected | Revise / Rejected |
| E | for information / record | counted in the total |
| TR | terminated (row becomes X) | excluded |

## 6. Sign-in and session
```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant W as web (Next.js)
  participant A as api (identity + auth guard)
  participant DB as PostgreSQL
  U->>W: open /login
  U->>W: e-mail + password
  W->>A: POST /api/auth/login (same origin, Origin checked)
  A->>A: per-address rate limit, argon2 queue (else 429 + Retry-After)
  A->>DB: find user by e-mail (context AUTH)
  A->>A: argon2id verify (dummy hash for unknown e-mails)
  alt wrong password
    A->>DB: failed_login_count + 1, login attempt, 5 in a row → locked 15 min
    A-->>W: 401 (423 ACCOUNT_LOCKED when locked)
  else correct
    A->>DB: create session (SHA-256 of a random token), reset counter, login attempt
    A-->>W: Set-Cookie __Host-innovo_session (httpOnly, Secure, SameSite=Strict) + __Host-innovo_csrf
  end
  W-->>U: first sign-in: change-password page (mustChangePassword)
  U->>W: any page
  W->>A: GET /api/me with cookies (writes also send x-csrf-token)
  A->>DB: app_session_by_token_hash() — idle and absolute expiry
  A->>A: CSRF + Origin on writes, permission, project scope (404)
  A->>DB: queries with app.user_id / app.user_role (RLS)
  A-->>W: data
```
- Sessions are server-side: idle timeout `SESSION_IDLE_MINUTES` (sliding, default 120), absolute limit
  `SESSION_ABSOLUTE_HOURS` (default 12). Logout, password change, admin reset and role or status changes end the user's
  sessions at once.
- While `mustChangePassword` is set, every other route answers 403 `PASSWORD_CHANGE_REQUIRED` until the user has set
  a new password.
- Details of passwords, permissions and headers: [security.md](security.md).
