# ADR-0008: Sync submittal logs from SharePoint
- Status: Accepted (connection details pending; amendment A1 accepted by the product owner 2026-10-20, decision D6)
- Date: 2026-10-20

## Context
Logs are stored as Excel files in SharePoint (one folder for Shop Drawings, one for Materials, one file per project).
The dashboard must update automatically when a file is saved. IT is not available until deployment.

## Decision
1. **Microsoft Graph API** via a `SourceFilesPort` (backend `integrations/sharepoint` adapter). Manual upload stays as a second adapter.
2. **Change detection:** poll each watched folder every N minutes (default 5) using the Graph **delta** query and the file eTag;
   download only changed files. Optional later: Graph change notifications (webhooks) when the server is reachable from the internet.
3. **Two auth modes, one setting** `SHAREPOINT_AUTH`:
   - `delegated` (development/demo): the developer signs in once (device-code flow); refresh token stored encrypted on the server.
   - `app` (production): Entra ID app registration with **Sites.Selected** (read) on the one site; client ID/secret from config.
4. **Pipeline:** detect → download → parse (packages/importer, ADR-0007) → validate → recompute → diff → upsert → refresh KPIs
   → write a sync log entry (file, version/eTag, rows added/changed/removed, errors). A failed file never replaces the last good data.
5. **Excel is the master** for log data (confirmed, Q9; Technical Manager corrections: amendment A2): users edit log rows in Excel/SharePoint; the app
   allows app-only data (comments, attachments, follow-ups). If in-app editing of log fields is later required, add a conflict review queue.
6. **No write-back** to SharePoint in v1.

## Consequences
+ Works on Azure and on a closed on-prem server (needs outbound HTTPS to graph.microsoft.com and login.microsoftonline.com only; amended 2026-10-20).
+ Development can start now with the developer's login; production needs a 15-minute IT task (see docs/ops/it-handoff.md).
− Polling means updates appear within N minutes, not instantly.

## Amendments
**A1 (2026-10-20) — sync holds. Status: accepted (product owner, 2026-10-20, requirement D6).** Raised by the data team and the
API engineer (`docs/data/import-mapping.md` §9–10, `docs/api/contracts-v2-impact.md` §1.8, §3).
It extends the last-good-data rule of point 4. A file that parses and validates but looks dangerous is **held**: it is not applied,
and its sync run gets status `NEEDS_CONFIRMATION` with the reason. The last good data stays live until a user with `sync:run` confirms
(the run is applied as parsed) or rejects it (the run is discarded), through `POST .../sync-runs/{runId}/confirm` or `.../reject`.
Holds:
- `MANY_ROWS_REMOVED` — the file would soft-remove more than 20% of the project's existing records for that log type;
- `EMPTY_FILE_WOULD_REMOVE_ALL` — the file has 0 records while the project has some;
- `TOO_MANY_SKIPPED` — more than 25% of the rows were skipped (missing mandatory fields).
A file with 0 rows for a new project (e.g. the empty SD template) is valid and not held. Architect additions (part of the same
proposal): the thresholds are configuration, not constants; a newer version of the same file (new eTag or upload) discards a
held run and is evaluated on its own.
Excel stays the master: a hold protects against an accidental save (deleted rows, wrong file), it is not an approval workflow.

**A2 (2026-10-20) — §5 Technical Manager corrections (Q9 answer, ADR-0012).** The Excel stays the master. "For unexpected
error, TM only may edit the system": the conflict review queue foreseen in §5 is now defined by ADR-0012. A correction is a
field-level, audited override (reason required) on top of the synced value; every applied sync reconciles it (auto-resolve when
Excel now matches, conflict when Excel changed the field to something else). Still no write-back (§6).

**A3 (2026-10-20) — hold `LEGACY_SWITCH` (ADR-0011).** A fourth hold in the A1 list: the first unified sync of a project + log
type that still has active legacy rows waits in `NEEDS_CONFIRMATION` and shows how many legacy rows will be retired. A
user with `legacy:switch` (admin role, ADR-0011) confirms it (the legacy rows are retired as read-only history) or rejects it (the legacy data stays live).

**A4 (2026-12-17) — nothing is lost, and projects come by themselves (D70).**
*(2026-12-18, product owner: no approval step. Every new project is ACTIVE, also from the Import page; a SharePoint file no
longer activates a project left pending from before, an admin does in its settings.)*
- *Daily listing:* once in 24 hours the poll also announces every file in the watched folders. A version already read is skipped
  without a download, so only a version whose reading was lost is read. Deleting a file or a project in the app while its Excel
  stays in SharePoint therefore lasts a day at most: remove the Excel there first.
- *Expired change link:* when Graph no longer accepts the stored delta link (410 or a `resync…` code), the same poll lists the
  folders again and stores the new link. A file that left its folder in that time is not marked as missing.
  *(2026-12-18)* Now it is: every complete listing (first poll, expired link, daily listing) is announced with the ids it found
  and its start time (`SourceFilesGone.listed`), and importing notes as missing every known SharePoint file that is not in it.
  A file written after the listing started is left to the next one, and a listing that fails or stops early marks nothing.
- *Versions read once (2026-12-18):* a SharePoint version whose bytes equal the file in use (also a log first uploaded by hand)
  is recorded on that file (item id and eTag), so it is not downloaded again every day. A version whose reading failed is
  still tried again, but each new failure updates the record of the earlier one (same file and run) instead of adding one.
- *Projects:* a file with an unknown Project Code creates an ACTIVE project at once; a known code updates that project. The example
  code or an empty cell creates nothing: the file is listed for the admins under "Needs your attention". The holds of A1 and A3 stay.
- *Size:* a file above the import limit is refused without being downloaded.

**A5 (2026-12-21) — the delegated sign-in is for one API process (development and demos only).**
- In `SHAREPOINT_AUTH=delegated` the device-code sign-in (`integrations/sharepoint/infrastructure/graph/device-code-sign-in.ts`)
  keeps the flow that is waiting for the user **in the memory of the API process** that started it; only the refresh token
  it gets is stored (encrypted, `integration_state`). With two API replicas, the status request can reach the replica that
  did not start the flow and report "not signed in" until the user starts again on the right one.
- This is accepted because delegated mode is for **development and demos only** (one API process); production uses
  `SHAREPOINT_AUTH=app` (Entra ID app registration, Sites.Selected), which has no sign-in flow and no per-process state.
  The Azure configuration sets `app` (`infra/azure/main.bicep`); a single-VM deployment sets it in its environment file
  (the default is `delegated`, for development). Before delegated mode were ever used with more than one API
  replica, the waiting flow would move to `integration_state` (device code, expiry, interval) so every replica can poll it.
