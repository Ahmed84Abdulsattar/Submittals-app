> **Superseded by docs/05 for template, codes and KPI rules.** Kept as history of the i128 September log.

# 01 — Domain Brief (from the technical department's files)

Source files analysed:
- `i128 - Engineering Log - Sep.xlsx` (15 sheets)
- `i128_dashboard.html` (static dashboard, September 2026)

> Items marked **[CONFIRM]** must be checked with the technical department before the data model is frozen.

## 1. Project context
| Field | Value |
|---|---|
| Project | Dubai Police Academy — Site **i-128** ("2 Towers + Podium") |
| Client | Emaar |
| Construction Manager / Consultant | Mirage |
| Lead Consultant | KEO International Consultants |
| Design Architect | Yazdani Studio |
| Contractor (us) | INNOVO |

Parties are **data per project**, not constants — the app must support future projects.

## 2. Workbook sheets → app modules
| Sheet | What it holds | Becomes |
|---|---|---|
| Shop Drawing log (~1,194 rows) | One row per shop-drawing submittal revision | `submittals` (type = SHOP_DRAWING) |
| Material log (~503 rows) | One row per material submittal revision | `submittals` (type = MATERIAL) |
| Detailed Summary | Per subcontractor/supplier: activity, prequalification, award dates, counts | `subcontractors` + `reporting` |
| Overall Engineering Summary | Totals by Direct work / Domestic subcon / Provisional sum | `reporting` (computed, not stored) |
| Dashboard, Audit Report Charts, New Form Audit Report Charts | KPI tiles & charts | `reporting` + web dashboard |
| Progress Comparison | Month-over-month (Apr→Sep) | `reporting` monthly **snapshots** |
| Area of Concern | Technical issues: action by, target date, status, suggestion | `issues` (type = CONCERN) |
| Impact Log (~165 rows) | Title, building, reference letter, status, EI No., risk, affected activities, originator | `issues` (type = IMPACT) |
| Organization Chart | Technical team members | `identity` (users & roles) |
| Index, Sheet1 | Navigation / scratch (`#NAME?` errors) | ignore |

## 3. Core entity: Submittal (log columns)
| Excel column | Field | Notes |
|---|---|---|
| INNOVO Reference | `reference` | e.g. `23772210-M-STR-DWG-002`, `23772210-M-STR-00100-008`. Pattern: `<projectNo>-M-<DISC>-<seq>` — two formats exist |
| Rev | `revisionNo` | Mixed int/string ("1", 1). Same reference + higher rev = new **Revision** |
| Discipline | `disciplineCode` | STR, ARC, INT, LS, OT, RF (+ "AR" typo → normalise to ARC). **No MEP** (confirmed) |
| Building | `buildingCode` | 31 codes: B1, B2, B3, FT, AA, VA, SA, MK, MG, AC, GS, BB, AT, CL, AB, GY, DT, GE, ETS, PR, EG, IP, PW, GF, PS, IN … ; also combined "B2 & B3" and "All" → many-to-many |
| Description | `title` | free text |
| Status | `reviewStatus` | **Only B, C, UR** (confirmed). B = Approved · C = Revise & resubmit (counted as *Rejected* in KPIs) · UR = Under review. Any other value → import error |
| Plan submission date | `plannedSubmissionDate` | often empty |
| Submitted On | `submittedAt` | |
| Responded On | `respondedAt` | |
| Days Elapse | — | **computed** = respondedAt − submittedAt (or today − submittedAt if open) |
| Total / Planned / Submitted / Approved / Revised & Resubmit / Pending with Engineer | — | 0/1 flags in Excel → **derived** from status; never stored |

Log rows are grouped by header rows (e.g. "Domestic Packages", "Miscellanies Mobilization Layouts…") → these map to a **Package** (scope: DIRECT / DOMESTIC_SUBCON / PROVISIONAL_SUM) linked to a **Subcontractor**.

## 4. Workflow (state machine)
```
(new row) → UR (Under review) → B (Approved)            → closed
                              → C (Revise & resubmit)  → a NEW ROW is added for the next revision (rev+1) → UR …
```
- **Every row counts as one submittal** (confirmed). A drawing submitted 3 times = 3 submittals. We still link rows with the same
  reference so the user can see a drawing's revision history, but KPIs count rows.
- Status codes stay **configurable per project** (table, not enum), seeded with B / C / UR for i-128.

## 5. KPIs — business rules (confirmed) and reference numbers
Rules, implemented once in `reporting/domain`:
- Total submittals = number of rows (Shop Drawing log + Material log); section-header rows are not submittals
- Approved = rows with status B · Rejected = rows with C · Under review = rows with UR
- % Approved = Approved ÷ Total · % Rejected = Rejected ÷ Submitted (target < **10%** per month)
- Days elapsed = Responded On − Submitted On (or today − Submitted On while UR)

**Counted from the September log rows** (this is what the app will show; use as importer acceptance test):
| KPI | Shop Dwg | Material | Total |
|---|---|---|---|
| Total submittals (rows) | **1,192** | **503** | **1,695** |
| Approved (B) | 1,128 | 486 | 1,614 |
| Rejected (C) | 20 | 11 | 31 |
| Under review (UR) | 44 | 6 | 50 |

⚠️ The workbook's summary sheets show different figures (Total 1,720 · Approved 1,637 · Rejected 30 · Under review 48;
Shop Dwg 1,207 / Material 513). They are not calculated from the log rows, so the app's numbers will differ from the old summary
until the technical department confirms where the extra ~25 items come from (e.g. planned-but-not-logged items or manual adjustments).
This is a known, documented difference, not an importer bug.

Monthly trend (from the summary sheet): Apr 1,449 → May 1,496 → Jun 1,681 → Jul 1,622 → Sep 1,720 (Aug missing). In the app,
each import creates a **monthly snapshot**, so the trend builds itself from now on; historical months can be entered once by hand.

## 6. Existing dashboard (HTML) — screens to reproduce
Tabs: **Dashboard** (6 KPI tiles, donut, category, SD vs Material) · **Progress** (Apr→Sep trend, approval-rate trend) · **Pipeline** (submittal funnel) · **Subcontractors** (per-subcon table) · **Open Issues** (concerns + NS items).
Current styling: Poppins, navy `#0B1628` / blue `#1B4FD8` — to be **replaced by the brand guidelines**.

## 7. Data-quality issues the importer must handle
- Header rows mixed with data rows; very wide sheets (800–1,100 columns, mostly empty)
- Trailing spaces in codes (`"AA "`), typo variants (`AR`/`ARC`), combined buildings (`B2 & B3`)
- Rev stored as both string and number
- Numbers displayed as dates (`1900-01-21` = 21) in Detailed Summary
- Formula errors `#DIV/0!`, `#NAME?`
- Date-printed headers disagree (Shop Drawing log "Printed on 2026-07-29" vs date 2026-09-30)
Every rejected row goes to an **import report** (row, column, reason) — never silently dropped.

## 8. Users & roles (proposed) [CONFIRM]
| Role | Can |
|---|---|
| Document Controller | create/edit submittals, upload files, import Excel |
| Engineer | view, comment, update status from consultant response |
| Technical Manager | everything + approve monthly snapshot, manage issues |
| Management / Viewer | dashboards & reports, read only |
| Admin | users, projects, code lists |

## 8b. Main user flow (confirmed)
1. Each month the technical team **imports an Excel workbook** in the same format as the September file.
2. The app shows it as the **dashboard** (same tabs as the existing HTML dashboard, in Innovo branding).
3. Users can **edit** the data in the app: change status/dates/description, add a new row or revision, fix mistakes.
4. Re-importing next month's file updates the data (matched on reference + rev + submitted date) and shows a preview of what changes first.
5. Users can **export** the current data back to Excel.

## 9. Out of scope for v1 (suggested)
Direct consultant portal login, (Office 365 login is an option, not required — see ADR-0002), e-signatures, Aconex/ERP integration (design the `integrations` port so it can be added later).
