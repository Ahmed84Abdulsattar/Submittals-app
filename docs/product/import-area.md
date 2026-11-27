# Import area v2: files, review and projects (product owner, 19 Nov 2026)

Requirements D32–D35. Replaces the Import page layout of D24/D30/D31 where they differ.
Plain words only on screen: no "sync run", "source file", "superseded", "pending project", "legacy profile".

## 1. Uploaded files (D32) — page `/import/files` (nav: Import → Files)
One table of **every file ever uploaded or synced, all projects**, newest first. Filters: Project, Log
(Shop Drawings / Material), Status, Uploaded by, date. Columns: File name · Project · Log · Format (Current
template / Old format) · Uploaded by · Uploaded at (+ Excel last saved) · Status · Submittals (added / changed /
removed) · **Rows to review** (count, link) · actions.
Statuses (with a one-line tooltip each):
- **In use** — the dashboard and register read this file now. A file becomes In use when you click Import.
- **Replaced** — a newer file for the same project and log is In use; kept for history.
- **Undone** — an admin undid it; its submittals were taken out.
- **Waiting for you** — a SharePoint sync that needs an admin decision (Confirm / Reject).
- **Refused** — the file could not be read (reason shown).
Row click → **File detail** (`/import/files/[fileId]`): summary of what it did; the rows-to-review list; its import
history (each time it was read, by whom, what changed) — this replaces the "Sync runs" table; actions.

Actions (admins, each with a confirm dialog that says exactly what will happen, audited):
- **Undo import** (In use only): "The previous file <name> will be used again." or, when there is none, "Project
  <code> will have no <log> submittals until you upload a file." — never a silent empty dashboard.
- **Use this file again** (Replaced / Undone): makes it In use again (its rows come back).
- **Delete** (any status): removes the file **and its submittals** for good. If it is In use, the previous file is
  used again (or the log becomes empty — said in the dialog). History in the audit log stays.

## 2. Rows to review (D33)
Only a row **without a Submittal Ref. No.** is always skipped (listed, not reviewable). Every other incomplete row
(missing Rev, Category / Material Item, dates, unknown status text…) is **held for review**, not dropped:
- It is **not counted** on dashboards until an admin accepts it.
- Admins see a "Rows to review" list per file (and a total badge on Import): sheet · row · Ref · what is missing.
- **Accept** → the row is imported as written (missing values shown as "–", flagged "accepted with missing
  data"); **Reject** → stays out. Accept / Reject one, several, or all. Audited. A newer file re-reads the rows:
  a decision on the same Ref + Rev is kept if the row is unchanged.
- MEP rows stay excluded (not reviewable).

## 3. Projects (D34) — page `/projects` (nav: Admin → Projects; admins)
Table of all projects: Code · Name · Status (Active / Pending / Archived) · Shop Drawings file · Material file
(name + status) · Submittals · Rows to review · Last import · Members.
Project detail (`/projects/[code]/settings`): edit name (quotes trimmed), review days (Rev 0 / resubmission),
rejection target; **status**: Activate / Archive (archived = hidden from dashboards, read-only) / Approve (pending);
members (who can see it); the project's files (same table, filtered) and rows to review; "Upload a file for this
project". Pending is only for projects that arrive from SharePoint or a non-admin.

## 4. Import page layout (D35)
`/import` = a hub: header "Import" + **Upload Excel**. Below, three clear cards:
1. **Needs your attention**: waiting SharePoint syncs and rows to review (counts + links), or "All clear".
2. **Recent files** (last 5, link "All files").
3. **SharePoint connection** (admins).
"Sync runs", "Source files" and "Pending projects" sections are removed (their content lives in Files, File detail
and Projects).
