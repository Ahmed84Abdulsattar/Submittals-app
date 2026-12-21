# ADR-0009: Module boundaries for the SharePoint sync and the log-edit flag
- Status: Accepted
- Date: 2026-10-20
- Deciders: Architect, engineering team

## Context
ADR-0008 decides *that* logs are synced from SharePoint through a `SourceFilesPort`; ADR-0007 decides *how* a file is read.
Neither says which backend module owns which part, how a closed on-prem server runs without Microsoft Graph, or how the UI
learns whether log fields may be edited (question Q9; answered, see A2). The Graph client is a cloud SDK and must stay inside an adapter
(CONTRIBUTING.md §2b, ADR-0002).

## Options considered
1. **Everything in `importing`** (Graph adapter, polling, parsing, upsert). One module, but it would mix a vendor SDK and
   credentials with business pipeline code, and a second source (e.g. a network share) would grow the same module.
2. **`integrations/sharepoint` owns where files come from; `importing` owns what happens to them.** Two modules joined by a
   port and one event.
3. Graph adapter inside `files`. Reuses storage, but `files` is about attachments and has no notion of watched folders or deltas.

## Decision
Option 2.
- `apps/api/src/modules/integrations/sharepoint` (owner: data engineer) holds `SourceFilesPort` (application/ports, exported by
  `index.ts`), the Graph adapter (the only place that imports a Graph/Entra SDK), the manual-upload adapter (files stored through
  `StoragePort`), watched-folder config, delta tokens, encrypted delegated tokens, and the pg-boss polling job.
  It emits `SourceFileChanged`; it knows nothing about templates, rows or KPIs.
- `importing` (owner: data engineer) owns SOURCE_FILE, SYNC_RUN, ROW_WARNING and mapping profiles, and runs the pipeline of
  docs/02 §6: download through `SourceFilesPort` → `packages/importer` → `packages/domain` → `submittals` use cases → `LogSynced`
  or `SyncFailed`. Syncs of the same file run one at a time.
- `SHAREPOINT_ENABLED=false` (default) disables the Graph adapter and polling; manual upload always works. This is the mode for
  a closed on-prem server and for development before a login exists.
- `ALLOW_LOG_EDITS` (default `false` [**`true` since A2**]) is enforced by the API (log-field writes refused with a typed domain error) and returned in
  the API's settings response so the UI hides edit controls; the mock reads `NEXT_PUBLIC_ALLOW_LOG_EDITS` instead. Comments and
  attachments are not log fields and are always allowed.
- Revision state, Status, discipline and group are computed by `packages/domain` during the sync and stored as read-model
  columns (rebuilt for the whole file every sync, never edited), so filters and indexes work. Date-dependent values are computed
  at query time. Monthly progress is computed from row dates; there is no snapshot table in data model v2 [**superseded 2026-10-20 by A1 / ADR-0010**].

## Consequences
+ A new file source (another SharePoint site, a network share) is one more `SourceFilesPort` adapter; `importing` is unchanged.
+ The vendor SDK, its credentials and its network access are isolated in one folder that can be switched off.
− One more module and event to wire and test (contract test of `SourceFilesPort` against both adapters).
− If in-app editing of log fields is enabled later, the stored computed columns and the "Excel is master" upsert need a conflict
  review queue (ADR-0008 §5); write a new ADR then.

## Amendment A1 (2026-10-20, product-owner decisions D7, D8)
- The sentence "there is no snapshot table in data model v2" is **superseded by ADR-0010**: frozen month-end snapshots are
  kept (owned by `reporting`; computed by `packages/domain`). Live monthly progress is still derived from row dates.
- A project created from an unknown Project Code (C4) gets status **pending**: `importing` stores its data, but the project is
  visible to admins only and left out of the portfolio until an admin approves it and assigns users (`projects` / `identity`).
  *(17 Dec 2026, D70)* A SharePoint file creates the project **ACTIVE**, and makes a pending project of its code active.
  *(18 Dec 2026)* No pending step any more: every new project is ACTIVE (an upload of an unknown code is for admins only), and
  a SharePoint file no longer changes the status of a project left pending from before (an admin activates it).

## Amendment A2 (2026-10-20, Q9 answer; ADR-0012)
- `ALLOW_LOG_EDITS` is now a **deployment kill switch for Technical Manager corrections, default `true`** (mock:
  `NEXT_PUBLIC_ALLOW_LOG_EDITS`, default `true`). When `false`, correction writes get 403 `LOG_EDITS_DISABLED`; existing
  corrections stay in effect. It no longer gates row or revision creation, which does not exist.
- New permission **`submittal:correct`** (correct, withdraw, resolve conflicts) = **Technical Manager role only**, not admin.
- The "conflict review queue" consequence above is now ADR-0012 (owned by `submittals`; `importing` calls its reconcile use
  case inside the sync transaction).
- `importing` also runs the transitional legacy path (ADR-0011): manual legacy uploads with legacy profiles and the
  `LEGACY_SWITCH` hold.
