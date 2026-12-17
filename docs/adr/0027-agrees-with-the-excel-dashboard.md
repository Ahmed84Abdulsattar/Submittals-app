# ADR-0027: The app checks its figures against the Excel's own Dashboard

Date: 2026-12-17 · Status: accepted (amends ADR-0007 §4)

## Context
The product owner's rule is that every figure of the template is exactly the template's (docs/05 §5). Until now only a test and
people comparing two screens checked it. ADR-0007 §4 used the values Excel keeps beside its formulas in that test only, and
the `Dashboard` sheet was ignored on import.

## Decision
1. **What is read.** On import of a unified file the importer also reads the values Excel saved on the `Dashboard` sheet: Total,
   Approved (A + B), Under review (UR), Revise / rejected (C + D), Overdue and Approval rate. Where they are is data of the
   mapping profile (`dashboard`: the sheet and the label of each figure). They are found by label, not by fixed cell, and the value is the cell
   under the label. Only the first label from the top counts, because the tables lower down repeat the words.
2. **What they are compared with.** The app's figures for the rows of the same file, **before corrections** made in the app and
   without rows still held for review. Both sides are kept with the file (`source_files.dashboard_figures`) when it is imported,
   and again when an admin accepts or rejects a held row of the file in use.
3. **The rule** is `compareWithDashboard` in `packages/domain`, computed on read. Counts must be equal; the rate may differ by
   0.05 percentage points (rounding). Result: AGREES, DIFFERS (with both values of each figure) or NOT_SAVED (nothing differs, but
   Excel did not save every value).
4. **Where it is shown.** File page (admins) and the project banner (everyone who sees the project), for the file in use of each log.
5. **The app never changes a figure to match**, and a difference never holds or refuses a file. It is a signal for people.

Left out: **Late vs plan** (changes with the day), old-format files (no such sheet), refused files. Files imported before this
change have nothing to compare until they are imported again.

## Consequences
- Rows held for review (D33) make a file differ: Excel counts them. The file page says so and how many wait.
- A file written by another program, or saved without calculating, has no values: "Dashboard figures not saved by Excel".
- A tile with an error or without a saved value is "not saved"; the number of another table is never taken instead. If a new template
  version renames a label, the result is NOT_SAVED until the label is added to its profile.
- Checked by hand against the two v1 templates (17 Dec 2026): on both, the labels are "Total Submittals" (A4), "Approved (A + B)" (C4),
  "Under Review" (E4), "Revise / Rejected" (G4), "Overdue w/ Consultant" (I4) and "Approval Rate" (M4), each with a formula and its
  saved value in row 5. The tests use workbooks built in the test.
- The values are never used as figures, so ADR-0007 §4 still holds: formulas are recalculated, only Overdue Days is read as saved.
