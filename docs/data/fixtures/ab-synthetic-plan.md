# Synthetic As Built log (fixture plan)

The **As Built (AB)** template is exactly the Shop Drawing template (D41, ADR-0015): same 29 columns A-AC, header row 9,
data from row 10, project cells C3-C6 / I3-I5, review days I4 (Rev 0) / I5 (resubmission), consultant codes, L/S/X and
Overdue Days read as written. Only the log sheet differs: **"AB Log"** (also accepted: "As Built Log", "As-Built Log",
"AsBuilt Log", "As Built", "As-Built"; case and repeated spaces ignored). No real As Built file exists yet, so this
synthetic log is the AB acceptance fixture. It is generated in the importer tests
(`packages/importer/src/fixtures/ab-synthetic.ts`); expected results: `ab-synthetic-expected.json`.

Project SYN1 "Synthetic AB Fixture", review days 14 / 7, report date **2026-10-19**, refs `SYN1-AB-<ref>`.

| Row | Ref | Rev | Category | Planned | Submitted | Returned | Code | Clear | Overdue | Case |
|----:|-----|----:|----------|---------|-----------|----------|------|-------|--------:|------|
| 10 | STR-0001 | 0 | 1.04 Concrete Works | 03-02 | 03-05 | 03-15 | A | Y | | L, A |
| 11 | STR-0002 | 0 | 1.05 Reinforcement | 03-09 | 03-10 | 03-20 | C | | | S |
| 12 | STR-0002 | 1 | 1.05 Reinforcement | | 04-01 | 04-08 | B | Y | | L, B with clear copy |
| 13 | ARC-0003 | 0 | 3.04 Tiling | 04-06 | 04-10 | 04-20 | B | N | | L, B, clear-copy flag |
| 14 | ARC-0004 | 0 | 3.07 Ceilings | 05-04 | 05-06 | 05-18 | Code 2 | | | L, B (normalised), clear-copy flag |
| 15 | FAC-0005 | 0 | 2.02 External Cladding | 06-01 | 06-03 | 06-15 | D | | | L, D |
| 16 | ARC-0006 | 0 | 3.08 Doors & Ironmongery | 06-15 | 06-20 | 07-01 | 3 | | | L, C (normalised) |
| 17 | LAN-0007 | 0 | 5.04 Softscape | 07-06 | 07-08 | 07-20 | e | | | L, E (normalised) |
| 18 | CIV-0008 | 0 | 5.01 Infrastructure & Utilities | 08-03 | 08-05 | 08-12 | TR | | | X (terminated) |
| 19 | ARC-0009 | 0 | 3.01 Partitions | 09-07 | 09-14 | | | | 21 | L, UR, overdue (Rev 0: 14 days) |
| 20 | STR-0010 | 0 | 1.09 Structural Steel | 09-21 | 09-28 | 10-05 | C | | | S |
| 21 | STR-0010 | 1 | 1.09 Structural Steel | | 10-08 | | | | 4 | L, UR, overdue (resubmission: 7 days) |
| 22 | ID-0011 | 0 | 3.09 Joinery | 10-05 | 10-12 | | | | | L, UR, within review |
| 23 | ID-0012 | 0 | 3.13 FF&E and Furnishings | 10-01 | | | | | | L, NS, late vs plan |
| 24 | ID-0013 | 0 | 3.14 Signage & Wayfinding | 11-02 | | | | | | L, NS, not yet due |
| 25 | ARC-0014 | 0 | (empty) | 09-01 | 09-08 | | | | | held for review: Category |
| 26 | ARC-0015 | 0 | 3.04 Tiling | | | | | | | held for review: no date |

All dates are 2026. Latest rows: 12 (A 1, B 3, C 1, D 1, E 1, UR 3, NS 2). Approved 4 / 12 = 33.3 %, revise / rejected 2,
under review 3, overdue 2 of 3 with the consultant, late vs plan 1 of 2 NS. Clear-copy flags: rows 13 and 14.
