# Legacy project logs — findings and mappings

Extracted from the 'Logs Review' sheets of the two unified templates (prepared by the Technical Department after reviewing i120, i121, i125, i128, i129, i134 and Watermaster).
The transitional legacy importer (open question 5, answered) is specified in `legacy-import-mapping.md`: it uses these mappings as legacy profiles (`kind: legacy`, admin picks project + profile at upload, MEP rows skipped as `MEP_EXCLUDED`). Raw files: source-data/legacy/.

## Shop drawings


### REVIEW OF EXISTING PROJECT LOGS  ·  SHOP DRAWINGS


### KEY FINDINGS

- **Category held in 5 different fields** — i121 uses 'Package' (60 values), i120 'Drawing Type' (81), i129 'Sub Package' (16), i125 'Element' (39) and i128 'Elements' (82): 278 distinct values in total, many being the same item with different spelling or case (e.g. 'BLock Work', 'BLOCK WORK', 'Block Work', 'Block Work & Plaster'; 'reinforcement' / 'Reinforcement'). Unified into 46 categories numbered by group in building sequence — see 'Category Mapping'.
- **Status column used as free text** — Distinct status values: i121 = 20, i129 = 16, i120 = 14, i128 = 13, i134 = 6 (numeric codes) — against 8 codes actually needed. Entries like 'Not in use - C', 'Replied by Mr. Abdallah', 'submitted SHD-INT-0451', 'fyi', 'Cancelled' break the summary counts. Unified: status codes only; record state moves to 'Latest / Superseded' (L / S / X); comments go to Remarks.
- **Different code meanings** — Under-review code is 'AWA' in i120 and 'UR' elsewhere; i134 uses numbers (Code 1–4) instead of letters, and its Code 3 is called 'Rejected'. i121 calls B 'Approved with Comments', others 'Approved as Noted'. i120 / i129 define C as 'Not Approved, Revise and Resubmit'. Unified definitions are in the Lists sheet.
- **Review period and overdue logic differ** — i120 flags overdue after 7 days; i125, i128 and i129 after 14 days; i134 after 14 days for Rev 0 and 7 days for resubmissions; i125 also tracks 6 working days per the BP contract plus calendar days (3 'days' columns). Due date exists only in i121. Unified: two review-period inputs per project (Rev 0 / resubmission), Due Date / Days Under Review / Overdue Days calculated.
- **Discipline codes are not standard** — STU / STR / Structural, ARC / AR / Arch., INT / ID, LAN / LS, VET / VT / VTR / Conveying, plus XAD, BMU, PRW, OT, CIVIL, General. Unified to 8 codes: GEN, STR, CIV, ARC, FAC, ID, VT, LAN.
- **MEP excluded** — MEP drawings found in civil logs (i134: ≈330 Electrical / ELV / Plumbing / HVAC / Fire Fighting; i120: 'Public Area – MEP Package', light fittings, decorative lights) are excluded from this log and marked 'Omitted (MEP)' in the mapping.
- **Location captured inconsistently** — i120 'Level' has 296 distinct free-text values ('L4 to 20', 'GF to L3', 'L2, 4-20 , 22-59'…). i121 uses Mansion / Area / Type, i125 Area, i128 Building, i129 Zone + Level. Unified as an address of 3 lines in the final template (the old 4th line, Level, is merged into Line 3): Phase / Package / Cluster → Building / Block → Zone / Area / Part → Level, with standard level codes and ranges written From-To (see tables below).
- **Information missing in most logs** — Consultant response reference (only i121), date received from subcontractor (i121, i129), due date (i121), next action (none). Added to the unified log.
- **Summary blocks embedded above each log** — Each log has its own summary layout at the top with different status rows and some division-by-zero errors (Watermaster). Moved to a separate Dashboard sheet driven by formulas.
- **i134 (DWC Building 501) – most different log** — Uses numeric codes (Code 1 Approved, Code 2 Approved as Noted, Code 3 'Rejected' but actually re-submitted as next revision, Code 4 Information) written in two cases ('Code 2' / 'CODE 2'). Record state has a third value W = Withdrawn. Civil and MEP are in one register (≈330 MEP drawings: Electrical, ELV, Plumbing, HVAC, Fire Fighting) – these should move to the MEP log. No category, building, zone or level columns (location only inside the drawing title), no Aconex reference. Overdue rule differs by revision: Rev 0 after 14 days, resubmissions after 7 days – adopted in the unified log as two review-period inputs. Its 'Overall Summary' sheet shows broken-reference errors in every row except shop drawings. Unified mapping: Code 1→A, Code 2→B, Code 3→C (or D if the consultant really means rejected), Code 4→E, W→X with status TR.
- **Watermaster shop drawing log is empty** — The Watermaster file contains headers only (no shop drawing records), so it is not listed in the column mapping.

### COLUMN MAPPING  ·  unified column vs. source header in each project log  ( — = not tracked )

| # | Unified Column | i120 St. Regis Residences | i121 Elysian Mansions | i125 Ghaf Woods P08/P09/P13 | i128 New Dubai Police Academy | i129 HBRCH Hospital | i134 DWC Building 501 |
|---|---|---|---|---|---|---|---|
| 1 | SN | SR. NO. | Submission No. | S/N | SN | Sl# | — |
| 2 | Submittal Ref. No. | SD SUBMITTAL REFERANCE NO. | Cover Sheet Transmittal No. | SUBMITTAL REF NO. | SHOP DRAWING REFERENCE | SD SUBMITTAL REFERANCE NO. | SD REF# |
| 3 | Rev. | REVISION | Rev | REVISION | REV | Rev. | REV. NO. (+ REV. NO.2 for drawing rev.) |
| 4 | Latest / Superseded | LATEST / SUPERSEDE | Latest | LATEST/ SUPERSEDE | LATEST/ SUPERSEDE | LATEST / SUPERSEDE | LATEST (L / S / W) |
| 5 | Discipline | DISCPLINE | Discipline | DISCPLINE | DISCIPLINE | Discipline | DISCIPLINE |
| 6 | Category | Drawing Type | Package | — | — | Sub Package | — |
| 7 | Location 1 – Phase / Package / Cluster | — | Area prefix (mansion type: MA, ART, MU, CA, LE) | PACKAGE (P08 / P09) | — | — | — |
| 8 | Location 2 – Building / Block | — | Mansion No. (V01, V27-V26…) | AREA (A1-004, C-002…) | Building (AC – Academy…) | — | (in drawing title: Rotunda, Arrival Corridor, Bridge) |
| 9 | Location 3 – Zone / Part / Level | ZONE | Type (T1…T10) | — | — | Zone | (in drawing title: Part 1…11) |
| 10 | (merged into Location 3) | LEVEL | Level | — | — | LEVEL | (in drawing title) |
| 11 | Submittal Title / Description | SHOP DRAWING SUBMITTAL SUBJECT | Description | Drawing Description | TRANSMITTAL DESCRIPTION | SHOP DRAWING SUBMITTAL SUBJECT | TRANSMITTAL DESCRIPTION |
| 12 | Drawing No. | SHOP DRAWING NO. | Drawing Number | DRAWING REF NO. | DRAWING REF NO. | SHOP DRAWING NO. | MIDP SHOP DRAWING REFERENCE |
| 13 | Drawing Title | DRAWING TITLE | TITLE | SHOP DRAWING DESCRIPTION | SHOP DRAWING DESCRIPTION | DRAWING TITLE | SHOP DRAWING DESCRIPTION |
| 14 | No. of Sheets | — | — | NO. OF SHEETS | — | — | — |
| 15 | Subcontractor | SUBCONTRACTOR | Sub-Contractor | SUBCON | SUBCON | Originator | SUB-CONT |
| 16 | Subcon Transmittal No. | SUBCONTRACTOR TRANSMITTAL NO. | Drawing Received Ref No. from Subcon | SUBCON TRANSMITTAL NO. | SUBCON TRANSMITTAL NO. | — | SCR Number (Subcontractors) |
| 17 | Workflow Ref. | UNIFIER | Workflow Ref. No. | ACONEX REF NO. | ACONEX REF NO. | Aconex Ref# + WF Ref: No | — |
| 18 | Date Submitted | DATE SUBMITTED | Submitted Date | DATE SUBMITTED | DATE SUBMITTED | DATE SUBMITTED | SUBMITTED DATE |
| 19 | Date Returned | DATE RETURNED | Reply Date | DATE RETURNED | DATE RETURNED | DATE RETURNED | RECEIVED DATE |
| 20 | Consultant Code → Status (auto) | STATUS | Status | STATUS | STATUS | STATUS | STATUS (Code 1–4 / UR) |
| 21 | Status Description | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) |
| 22 | Days Under Review | ELAPSED DAYS | No. of Days responded | DAYS UNDER REVIEW (3 columns) | DAYS UNDER REVIEW | ELAPSED DAYS | DURATION / ELAPSED DAYS |
| 23 | Overdue Days | — (new: auto) | No. of Days Over Due | — (new: auto) | — (new: auto) | Over Due (helper columns) | (summary only: Rev 0 >14 d, Rev 1+ >7 d) |
| 24 | BBS | — | BBS | — | BBS | — | — |
| 25 | Remarks | REMARKS | Remarks | REMARKS | REMARKS | REMARKS | REMARKS |
| 26 | Link to Folder | — | — | LINK | LINK TO FOLDER | — | — |

### LOCATION  ·  how each project's location fields map to the 4 address lines

| # | Project | Line 1 – Phase / Package / Cluster | Line 2 – Building / Block | Line 3 – Zone / Area / Part | Line 4 – Level (merged into Location 3 in the unified template) | Examples found in the log |
|---|---|---|---|---|---|---|
| 1 | i120 St. Regis Residences | — | — | ZONE (1…9, Podium, FOH, BOH, P1…P5) | LEVEL | 296 free-text levels: GF · L3 · L4 to 20 · Basement 5 · Penthouse A · GF to L3 · L2, 4-20, 22-59 |
| 2 | i121 Elysian Mansions | Mansion type (MA Maia, ART Artis, MU Muse, CA Calia, LE Leia) | Mansion No. (V01, V06, V27-V26, ALL VILLA) | Type (T1…T10, T1-T2-T3) | Level | AREA = CA.00 / MU.T1 (type + variant) · Level GFL, F01, B01, LRF, URF |
| 3 | i125 Ghaf Woods P08/P09/P13 | PACKAGE (P08, P09) | AREA (A1-004, B-003, C-002) | — (parts written inside Area: 'B-003 PART 13 & 14') | — (in title) | Area also holds lists: 'C001, C002 & C009' → use Line 2 = first block, others in title |
| 4 | i128 New Dubai Police Academy | — | Building (AC – Academy, B2 – Barracks, GS – Grandstand…) | — | — (in title) | Building code + name in two columns (Column1 + Building) |
| 5 | i129 HBRCH Hospital | — | — | Zone (Zone-01…09, Gen., Mock-up) | LEVEL | LGF, GFL, B02, TYP, ALL, ranges B02-B01, GFL-L03 |
| 6 | i134 DWC Building 501 | — | — (title: Rotunda 1–4, Arrival Corridor, Arrival Bridge) | — (title: Part 1…11) | — (title: Ground / First / Second floor) | No location columns – location only inside the shop drawing description |

### LEVEL CODES  ·  conversion of the level formats found to the standard code

| # | Standard code | Meaning | Written in old logs as |
|---|---|---|---|
| 1 | B01…B05 | Basement levels | B01, B02, Basement 1…5, -B0 |
| 2 | LG | Lower ground | LGF |
| 3 | GF | Ground floor | GF, GFL, GLF, Ground Floor, -GF |
| 4 | MZ | Mezzanine | Mezzanine |
| 5 | PD | Podium | Podium, Podium 1, Podium 3 |
| 6 | L01…L80 | Upper floors | L1, L01, F01, F02, 1st floor, 3 FLR, 20th Floor |
| 7 | PH | Penthouse | Penthouse A, Penthouse B |
| 8 | RF / URF | Roof / upper roof | RF, RFL, LR, LRF, Roof, Lower Roof, URF, Upper Roof |
| 9 | TYP | Typical floors | TYP, Typical |
| 10 | ALL / GEN | All levels / not level-specific | ALL, GEN, General, NA, ZZZ |
| 11 | From-To | Range of levels | L4 to 20 → L04-L20 · GF to L3 → GF-L03 · B02-B01 → B02-B01 · Basement 5 to L35 → B05-L35 |

### STATUS VALUES FOUND IN SOURCE LOGS  →  unified code

| # | Project log | Distinct values | Values found (count) |
|---|---|---|---|
| 1 | i120 St. Regis Residences | 14 | B (11695)  ·  C (3094)  ·  E (341)  ·  fyi (146)  ·  A (125)  ·  AWA (82)  ·  for reference (44)  ·  D (43)  ·  FYI (8)  ·  B+R (7)  ·  Terminated (3)  ·  submitted SHD-INT-0451 (2)  ·  submitted SHD-INT-0304 (2)  ·  submitted in SHD-INT-0403 (1) |
| 2 | i121 Elysian Mansions | 20 | B (6010)  ·  C (1506)  ·  D (139)  ·  TERMINATED (76)  ·  Terminated (39)  ·  A (33)  ·  Not in use - C (24)  ·  REVIEWED (19)  ·  Not in use (12)  ·  not in use (11)  ·  Reviewed (11)  ·  UR (5)  ·  Not in use -D (4)  ·  NOT IN USE - B (3)  ·  Not in use-C (2)  ·  Not in Use (1)  ·  Not in use - B (1)  ·  not in USE (1)  ·  REVISE & RESUBMIT (1)  ·  Not in use - D (1) |
| 3 | i125 Ghaf Woods P08/P09/P13 | 5 | B (5419)  ·  C (1045)  ·  A (54)  ·  D (23)  ·  UR (19) |
| 4 | i128 New Dubai Police Academy | 13 | B (6721)  ·  C (2986)  ·  UR (186)  ·  D (176)  ·  not in use (170)  ·  Cancelled (101)  ·  cancelled (85)  ·  Terminated (55)  ·  c (19)  ·  Not in use (5)  ·  terminated (5)  ·  E (3)  ·  closed (2) |
| 5 | i129 HBRCH Hospital | 16 | UR (1919)  ·  B (1769)  ·  C (1564)  ·  E (56)  ·  Replied by Mr. Abdallah (49)  ·  terminated (26)  ·  Replied by abdallah on 15/4/26 (25)  ·  terminated to update consultant details (21)  ·  Reference (12)  ·  Replied by abdallah on 17/4/26 (11)  ·  replied by abdallah on 19/1/26 (8)  ·  Rejected by Mr. Abdallah (5)  ·  Terminated (5)  ·  Replied by abdallah on 16/4/26 (4)  ·  A (1)  ·  awaiting 3rd party approval (1) |
| 6 | i134 DWC Building 501 | 6 | Code 2 (390)  ·  Code 3 (349)  ·  UR (315)  ·  CODE 2 (108)  ·  CODE 3 (84)  ·  Code 4 (30)   ← numeric codes: 1 Approved, 2 Approved as Noted, 3 Rejected (re-submitted), 4 Information |

## Material submittals


### REVIEW OF EXISTING PROJECT LOGS  ·  MATERIAL SUBMITTALS


### KEY FINDINGS

- **No category in material logs** — None of the 8 material logs has a Category / Package column (i129 has 'Sub Package' with 12 broad values such as ID, STR, Façade). Materials can only be found by reading the description (≈3,000 distinct descriptions across all logs). Unified: Category + Material Item dropdowns — 46 categories, 191 material items.
- **Status 'D' has two meanings** — D = Rejected in i120, i121, i128 and i129, i134 uses numbers (its Code 3 = Rejected, Code 4 = Information), and D = Information in the i125 logs (P08/P09, P13 and Watermaster). Combined reports would count i125 'information' items as rejections. Unified: D = Rejected, E = For Information / Record.
- **Status column used as free text** — i121 WP5 has 11 values ('NOT IN USE - C', 'Internally Rejected', 'TERMINATED'…), i120 'returned by Mirage in Unifier 17.06.2026', i129 'terminated as per Mr. Abdallah'. Unified: codes only + Latest / Superseded = X for items not in use.
- **Manufacturer / supplier / subcontractor mixed** — i128 and i129 combine supplier with manufacturer; i125 combines subcontractor with supplier; Watermaster has no manufacturer. Unified: three separate columns.
- **Sample tracking inconsistent** — i120 records the number of samples, i121 a sample reference (WP6 only), i128 Yes / No, Watermaster 'N/A'. Unified: Sample Required (Y / N) + Sample Ref. / Location.
- **Sustainability review partial** — Only i121 WP5 (BREEAM / ALPIN) and Watermaster (LEED consultant) track it. Unified: one optional column for LEED / BREEAM / Estidama review.
- **Applicability by phase / building** — i125 uses 'Project Phase' (P08, P08 & P09, P08, P09 & P13); i121 splits the log into two sheets (WP5 buildings, WP6 landscape). Unified: one sheet + 'Applicable Building / Area' + Group filter.
- **Review period and overdue logic differ** — i120 overdue after 7 days, i134 14 days for Rev 0 and 7 for resubmissions, others 14; due date only in i121; i125 tracks working and calendar days separately. Unified: two review-period inputs per project (Rev 0 / resubmission).
- **i134 (DWC Building 501) – most different log** — Numeric status codes (Code 1–4) instead of letters; record state includes W (Withdrawn) and a stray 'D' / lower-case 's'. Manufacturer and supplier combined in one column, subcontractor names typed inconsistently (Sika / SIKA, ARTIC GREEN / Arctic Green technical). Includes ≈150 MEP material submittals (Electrical, HVAC, Plumbing, ELV, Fire Fighting, SAS) that belong to the MEP log. MIDP document number is tracked (ISO 19650 numbering) – keep it in the 'Submittal Ref. No.' or Remarks. Resubmissions reviewed in 7 days vs 14 for Rev 0 – adopted as a second review-period input.
- **Out of scope** — i120 file also contains an As-Built log (ASB Master Log); Watermaster material log has 4 records only.

### COLUMN MAPPING  ·  unified column vs. source header in each project log  ( — = not tracked )

| # | Unified Column | i120 St. Regis Residences | i121 Elysian Mansions | i125 Ghaf Woods P08/P09/P13 | i125 Watermaster | i128 New Dubai Police Academy | i129 HBRCH Hospital | i134 DWC Building 501 |
|---|---|---|---|---|---|---|---|---|
| 1 | SN | SR. NO. | Sr. No. | SN | SN | SN | SR. NO. | — |
| 2 | Submittal Ref. No. | MATERIAL SUBMITTAL REFERANCE NO. | Material Submittal Ref. No. | SUBMITTAL REF NO. | SUBMITTAL REF NO. (P08) / (P09) | SUBMITTAL REF NO. | MATERIAL SUBMITTAL REFERANCE NO. | MS REF# |
| 3 | Rev. | REVISION NO. | Rev | REVISION | REVISION | REVISION | REVISION NO. | REV. NO. |
| 4 | Latest / Superseded | LATEST / SUPERSEDE | Latest/ Superseded | LATEST/ SUPERSEDE | LATEST/ SUPERSEDE | LATEST/ SUPERSEDE | LATEST / SUPERSEDE | LATEST (L / S / W) |
| 5 | Discipline | DISCIPLINE | Discipline | DISCIPLINE | DISCPLINE | DISCIPLINE | DISCIPLINE | DISCIPLINE |
| 6 | Group | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | Package (ARC / STR) | — (new: auto) |
| 7 | Category (removed – derived from Material Item) | — | — | — | — | — | Sub Package | — |
| 8 | Material Item | — | — | — | — | — | — | — |
| 9 | Material Description | DESCRIPTION | Description | DESCRIPTION | DESCRIPTION | DESCRIPTION | DESCRIPTION | SUBJECT/DESCRIPTION |
| 10 | Spec Section / Finish Code (removed) | — | — | — | — | — | — | — |
| 11 | Applicable Building / Area (removed) | — | (sheet split WP5 / WP6) | PROJECT PHASE | Package | — | — | — |
| 12 | Manufacturer | MANUFACTURER | Manufacturer | MANUFACTURER | — | SUPPLIER / MANUFACTURER (combined) | MANUFACTURER / SUPPLIER (combined) | MANUFACTURER / SUPPLIER (combined) |
| 13 | Supplier (removed) | — | SUPPLIER | — | — | — | — | — |
| 14 | Subcontractor | SUBCONTRACTOR | Sub-Contractor | SUBCONTRACTOR/ SUPPLIER (combined) | SUBCONTRACTOR/ SUPPLIER | SUBCONTRACTOR | Originator | SUB-CONT |
| 15 | Subcon Transmittal No. | SUBCONTRACTOR TRANSMITTAL NO. | Supplier/ Sub-Contractor Ref. | SUBCONTRACTOR TRANSMITTAL NO. | SUBCONTRACTOR TRANSMITTAL / DOCUMENT NO. | SUBCONTRACTOR TRANSMITTAL NO. | SUBCONTRACTOR TRANSMITTAL NO. | — |
| 16 | Date Received from Subcon | date received from Subcon. | Received Date from Sub Cont. | — | — | — | date received from Subcon. | DATE RECVD. SUBCON. |
| 17 | Aconex / Workflow Ref. | UNIFIER NO. | Workflow Ref. No. | ACONEX REF NO. | ACONEX REF NO. | ACONEX REF NO. | WF Ref: No. | — |
| 18 | Date Submitted | DATE SUBMITTED | Date Submitted | DATE SUBMITTED | DATE SUBMITTED | DATE SUBMITTED | DATE SUBMITTED | SUBMITTED DATE |
| 19 | Due Date | — (new: auto) | Due Date | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) |
| 20 | Date Returned | DATE RETURNED | Date Returned | DATE RETURNED | DATE RETURNED | DATE RETURNED | DATE RETURNED | RECEIVED DATE |
| 21 | Consultant Response Ref. | — | Aconex Ref. for Status | — | CONSULTANT ACONEX # | — | — | — |
| 22 | Consultant Code → Status (auto) | STATUS | Status | STATUS | STATUS | STATUS | STATUS | STATUS (Code 1–4 / UR) |
| 23 | Status Description | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) |
| 24 | Days Under Review | ELAPSED DAYS | — (new: auto) | DAYS UNDER REVIEW (3 columns) | DAYS UNDER REVIEW | DAYS UNDER REVIEW | ELAPSED DAYS | DURATION / ELAPSED DAYS |
| 25 | Overdue Days | — (new: auto) | Over Due | — (new: auto) | — (new: auto) | — (new: auto) | Over Due | (summary only: Rev 0 >14 d, Rev 1+ >7 d) |
| 26 | Next Action | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) | — (new: auto) |
| 27 | Sample Required | NO. OF MATERIAL SAMPLE SUBMITTED | — | — | SAMPLE | Sample | — | — |
| 28 | Sample Ref. / Location | sample recvd. Date | SAMPLE REFERENCE (WP6 only) | — | — | — | sample recvd. Date | — |
| 29 | Sustainability Review | — | BREEAM/ALPIN REVIEW STATUS (WP5 only) | — | LEED CONSULTANT RESPONSE | — | — | — |
| 30 | Transmittal to Subcon | — | Aconex ref. forwarded to Subcon | — | SIE TRANSMITTAL for P09 | — | Ref No. to Subcon | — |
| 31 | Date Sent to Subcon | — | — | — | — | — | — | — |
| 32 | Remarks | REMARKS | Remarks | REMARKS | REMARKS | REMARKS | REMARKS | REMARKS |
| 33 | Link to Folder | — | — | LINK | — | LINK TO FOLDER | — | — |

### STATUS VALUES FOUND IN SOURCE LOGS  →  unified code

| # | Project log | Distinct values | Values found (count) |
|---|---|---|---|
| 1 | i120 St. Regis Residences | 8 | B (683)  ·  C (258)  ·  D (50)  ·  E (9)  ·  returned by Mirage in Unifier 17.06.2026 (9)  ·  AWA (6)  ·  A (3)  ·  terminated (1) |
| 2 | i121 Elysian Mansions – WP5 | 11 | B (354)  ·  C (133)  ·  NOT IN USE - C (40)  ·  D (12)  ·  TERMINATED (7)  ·  NOT IN USE - D (6)  ·  terminated (4)  ·  E (1)  ·  Internally Rejected (1)  ·  Terminated (1)  ·  UR (1) |
| 3 | i121 Elysian Mansions – WP6 | 6 | B (298)  ·  C (196)  ·  A (14)  ·  D (8)  ·  Not in Use - C (6)  ·  TERMINATED (2) |
| 4 | i125 Ghaf Woods P13 | 4 | B (141)  ·  C (30)  ·  UR (10)  ·  D (5)   ← here D = Information, not Rejected |
| 5 | i125 Ghaf Woods P08 & P09 | 4 | B (323)  ·  C (98)  ·  D (8)  ·  UR (7)   ← here D = Information, not Rejected |
| 6 | i125 Watermaster | 2 | C (3)  ·  B (2) |
| 7 | i128 New Dubai Police Academy | 7 | B (522)  ·  C (215)  ·  not in use (110)  ·  D (34)  ·  UR (5)  ·  cancelled (2)  ·  not (1) |
| 8 | i129 HBRCH Hospital | 9 | B (308)  ·  C (105)  ·  UR (5)  ·  D (4)  ·  terminated as per Mr. Abdallah (4)  ·  A (1)  ·  rejected by Mr. Hany (1)  ·  rejected by Mr. Abdallah (1)  ·  Cancelled Revised to ARC (1) |
| 9 | i134 DWC Building 501 | 5 | Code 2 (168)  ·  Code 3 (108)  ·  UR (54)  ·  Code 4 (16)  ·  CODE 2 (2)   ← numeric codes: 1 Approved, 2 Approved as Noted, 3 Rejected (re-submitted), 4 Information |
