# ADR-0024: History of a submittal: who had it, and what each file changed
- Status: Accepted (owner decision 14 Dec 2026: build what the comparison with the Technical Department promises)
- Date: 2026-12-15
- Deciders: product owner; architect

## Context
A sync replaces the values of a row, so nobody could see afterwards what a new file changed. The register also did not say
who holds a submittal now and how long each party had it, although the logs carry the dates.

## Decision
1. **One endpoint**, `GET /projects/{id}/submittals/{submittalId}/history` (`submittals:read`), over every revision of the
   same Ref. (the same rows as the revision history). The drawer shows it in the tab "History".
2. **Who had it** is calculated on reading, never stored (`holderStages`, `packages/domain`), from the effective dates:
   received from the subcontractor → Innovo; submitted → consultant; returned → Innovo; sent to the subcontractor → them.
   A revision with a code but no usable return date shows no consultant time: its length is not known.
   A code other than C and D ends the review: nobody holds it any more. A date before the previous one is skipped. SD and
   As Built logs have no subcontractor dates, so a rejected drawing stays with Innovo until it is submitted again.
3. **What changed** is stored at sync: one row of `submittal_changes` per input column whose Excel value differs
   (`fieldChangesOf`), in the transaction of the sync. Not recorded: new and removed rows, calculated columns, Overdue
   Days (it moves every day by itself), and differences of letter case or outer spaces only.
4. The records hold **what the files said**. Corrections in the app keep their own history (ADR-0012).
5. **Append-only** (trigger, no UPDATE / DELETE grant). Row-level security as for the rows. They go only with their row:
   `app_purge_file_corrections` (D32) and `app_purge_project_corrections` (D34) delete them first.
6. **Nothing is made up for the past**: files read before this change left no records; the screen says so.

## Options considered
- **Comparing the stored source files on reading**: slow, and deleted or replaced files break it. Rejected.
- **`audit_log`**: it records what people do; a first sync after months would bury it. Rejected.

## Consequences
- The time of a change is when the file was read, not when somebody typed it.
- A new version of a file that changes many rows writes many records (in batches of 1,000); an unchanged file writes none.
- The answer holds at most the 200 newest changes.
