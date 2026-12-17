# ADR-0012: Technical Manager corrections as audited overrides on the Excel values
- Status: Accepted (clarified 2026-10-20, C1)
- Date: 2026-10-20
- Deciders: Product owner, Technical Department (answer to question Q9), architect

## Context
Q9 answer: "The excel will be the master record. For unexpected error, TM only may edit the system." The log rows come from
Excel by sync (ADR-0008) and are rebuilt from the file on every sync. A plain edit of a stored row would either be lost at the
next sync or silently override the master. Corrections must be rare, visible, explained and reversible.

## Options considered
1. **Edit the stored row in place.** Simple, but the next sync overwrites it, or the app must stop syncing that row.
2. **Write the correction back to the Excel file.** Keeps one source, but ADR-0008 forbids write-back (read-only access, file
   locks, users editing at the same time).
3. **Field-level override layer** on top of the Excel value, reconciled on every sync. The Excel value stays stored as read;
   the app shows and counts the effective value.

## Decision
Option 3.
- **Correction** = (row identity per ADR-0007 §7 / ADR-0011, field, Excel value at correction time, corrected value, **reason
  required**, who, when, status). Records are append-only. A withdrawal, a resolution or a new value for the same field is a new
  audit entry. The audit list shows who / when / old / new / reason.
- **Correctable fields:** Input columns of the row's mapping profile **except the identity fields** (Submittal Ref. No., Rev.);
  **Overdue Days is correctable** (it is read as an input, ADR-0007 §4). Calculated columns (L/S/X, Status, discipline, group,
  due date, delays, …) and custom fields are not correctable. They follow from the corrected inputs. **No row or revision is ever
  created in the app.** Retired legacy rows (ADR-0011) are read-only.
- **Effective value** = the correction while it is `ACTIVE` or `CONFLICT`, else the Excel value. `packages/domain`
  (`applyCorrections`) applies corrections **before** the rules, so Status, L/S/X, KPIs, exports and month-end snapshots
  (ADR-0010 A3) use effective values. The row shows a **"corrected in app"** badge, and the detail shows Excel vs corrected value.
- **Reconcile on every applied sync** (`packages/domain` `reconcileCorrections`, run by `submittals` in the sync transaction):
  - new Excel value = corrected value → `RESOLVED` (`AUTO_MATCHED`), the override disappears;
  - Excel value unchanged → stays `ACTIVE`;
  - Excel changed to another value → `CONFLICT`. It appears in the **conflict review list**; the correction stays effective until
    the Technical Manager chooses **keep correction** (stays `ACTIVE` with the new Excel value as its baseline) or **accept Excel**
    (`RESOLVED`, `ACCEPT_EXCEL`).
  - A row that leaves the file (soft-removed) takes its corrections with it; they apply again if the row returns.
- **Permission** `submittal:correct` (correct, withdraw, resolve conflicts) = **Technical Manager role only**. Admins do not get
  it by default.
- **Kill switch:** `ALLOW_LOG_EDITS` (deployment setting, **default `true`**, ADR-0009 A2). When `false`, every correction write
  is refused (403 `LOG_EDITS_DISABLED`); existing corrections stay in effect and conflicts wait.
- **Ownership:** `submittals` module (corrections table, use cases, conflict review). Rules in `packages/domain`; contracts by the
  API engineer; tables by the database engineer.

## Consequences
+ The Excel stays the master; every deviation is explicit, explained, audited and resolved against the next file.
+ KPIs and frozen months reflect the TM's correction while it is needed.
− Every sync must reconcile corrections, and the register reads effective values (repository joins the active overrides).
− ~~Overdue Days corrections will conflict often, because the Excel formula value changes as days pass.~~ **Resolved by C1:**
  Overdue Days corrections never raise a conflict.

## Clarifications
**C1 (2026-10-20) — team decisions on the open items (docs/05 §11.2).**
- **Overdue Days corrections** never raise a conflict when the Excel Overdue Days value changes. They stay in effect until the row
  gets a Date Returned in Excel (auto-resolved, `AUTO_MATCHED`) or the Technical Manager withdraws them.
- **Custom fields** (extra project columns) are not correctable.
- **Legacy rows** are identified with their source file in the key (ADR-0011); corrections attach to that identity.
- A correction in **`CONFLICT` stays in effect** until the Technical Manager keeps it or accepts Excel.
- **`ALLOW_LOG_EDITS=false`** blocks new corrections; existing corrections stay in effect.

## Amendments
**A1 (2026-11-26) — corrections serialise with the sync of their log (risk R-DB1, database test findings C1 / C2).**
- *Context.* The database tests (`apps/api/test/dbtests/tx-correction-sync.int.test.ts`) showed that a Technical
  Manager correction (create, withdraw, resolve a conflict) running at the same time as a sync of the same project + log
  could either lose the conflict (C1: the sync reconciled against the corrections it had read before the correction
  committed) or deadlock (C2: the two took row locks in opposite order).
- *Decision.* Every write to a log's rows or corrections takes one transaction-scoped PostgreSQL advisory lock per
  project + log type, named `sync:<projectId>:<logType>` by the shared helper `apps/api/src/database/queries/log-lock.queries.ts`
  (used by importing's run lock and by submittals). It is always the **first lock** in the transaction, before any row lock.
  - A sync holds it for its whole transaction. `ApplySync` also takes it as its first statement; the lock is re-entrant
    inside a sync run, so every caller of `ApplySync` serialises.
  - A correction reads the row or correction, takes the lock, then reads again. It waits **at most 10 s** (`lock_timeout`
    for this lock only). If the sync still holds the lock, nothing is written and the API answers **409 `SYNC_IN_PROGRESS`**;
    the web shows "A sync of this log is running. Nothing was changed; try again in a moment."
  - So a correction lands either before a sync, which then reconciles it under the rules above, or after it, on the new
    Excel values. The two never interleave.
- *Consequences.* (+) No lost conflicts and no deadlocks; the rules above (reconcile in the sync transaction, C1
  clarifications) are unchanged; no schema change. (−) During a sync of a log, which commits in seconds, the TM's
  correction on that log may be refused with 409 and must be retried. Corrections on other projects and logs are not
  affected. A stuck sync is bounded by the 60 s transaction limit.
- *Tests.* `tx-correction-sync.int.test.ts` (the former `it.fails` cases are now regression tests),
  `submittals/infrastructure/pg-log-lock.test.ts`, `importing/infrastructure/run-lock.test.ts`,
  `database/queries/log-lock.queries.test.ts`.

**A2 (2026-12-16) — a correction keeps the two review dates in order.**
- *Context.* A correction could put the Date Returned before the Date Submitted. The row then had no review time and its
  drawer said "Not submitted yet" on an approved submittal.
- *Decision.* Correcting Date Submitted or Date Returned is refused when the Date Returned would be before the Date
  Submitted: 400 `VALIDATION_FAILED`, `errors[0].code` `RETURNED_BEFORE_SUBMITTED`. The rule is `assertDatesInOrder` in
  `packages/domain`, checked on the effective row (the other date as corrected, else as in the Excel). The same day is
  allowed, and a blank date has no order.
- *Consequences.* Rows that come from the Excel with such dates are untouched (they are listed under "To fix in the
  Excel"). Withdrawing a correction or deciding a conflict is never refused for the dates: the Excel is the master.
