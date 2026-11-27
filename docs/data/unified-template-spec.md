# Unified template — column dictionary (template v1, 17.10.2026)

Generated from the two templates in source-data/unified/. **Input** = typed by the engineer. **Calculated** = Excel formula; the app re-implements these rules in packages/domain and does not trust the cached Excel values, with one exception: **Overdue Days is read as-is** (ADR-0007 #4).
Header row = 9, group labels row = 8, first data row = 10. Project header cells: C3 Project Name, C4 Project Code, C5 Client, C6 Consultant, I3 Main Contractor, I4 Review Days Rev 0, I5 Review Days Resubmission, I6 Report Date (=TODAY()).
Discipline (F) is recomputed like every calculated column, and the result is one of the 9 canonical disciplines: the Lists' Default Discipline (old codes STR, FAC, ...) is resolved through the reference variants, and Excel's `?` becomes `OT` Others (D48, ADR-0017, import-mapping.md 8.1).

## Shop Drawing log (sheet "SD Log")

| Col | Header (row 9) | Group | Type | Rule / formula (row 78) |
|---|---|---|---|---|
| A | SN | IDENTIFICATION | Calculated | `=IF($B{r}="","",COUNTA($B$10:$B{r}))` |
| B | Submittal Ref. No. | IDENTIFICATION | Input |  |
| C | Rev. | IDENTIFICATION | Input |  |
| D | Latest / Superseded | IDENTIFICATION | Calculated | `=IF($B{r}="","",IF($V{r}="TR","X",IF(COUNTIFS($B$10:$B$1509,$B{r},$C$10:$C$1509,">"&$C{r})>0,"S","L")))` |
| E | Link to Folder | IDENTIFICATION | Input |  |
| F | Discipline | CLASSIFICATION | Calculated | `=IF($G{r}="","",IFERROR(VLOOKUP($G{r},Lists!$B$2:$E$47,4,FALSE),"?"))` |
| G | Category | CLASSIFICATION | Input |  |
| H | Location 1 – Phase / Package / Cluster | LOCATION | Input |  |
| I | Location 2 – Building / Block | LOCATION | Input |  |
| J | Location 3 – Zone / Part / Level | LOCATION | Input |  |
| K | Submittal Title / Description | DESCRIPTION | Input |  |
| L | Drawing No. | DESCRIPTION | Input |  |
| M | Drawing Title | DESCRIPTION | Input |  |
| N | No. of Sheets | DESCRIPTION | Input |  |
| O | Subcontractor | ORIGIN | Input |  |
| P | Subcon Transmittal No. | ORIGIN | Input |  |
| Q | Workflow Ref. | SUBMISSION | Input |  |
| R | Planned Submission Date | SUBMISSION | Input |  |
| S | Date Submitted | SUBMISSION | Input |  |
| T | Submission Delay (days) | SUBMISSION | Calculated | `=IF($R{r}="","",IF($S{r}="",IF($I$6>$R{r},$I$6-$R{r},""),$S{r}-$R{r}))` |
| U | Date Returned | CONSULTANT RESPONSE | Input |  |
| V | Consultant Code | CONSULTANT RESPONSE | Input |  |
| W | Status | CONSULTANT RESPONSE | Calculated | `=IF($V{r}<>"",$V{r},IF($S{r}<>"","UR",IF($R{r}<>"","NS","")))` |
| X | Status Description | CONSULTANT RESPONSE | Calculated | `=IF($W{r}="","",IFERROR(VLOOKUP($W{r},Lists!$J$2:$L$9,2,FALSE),""))` |
| Y | Days Under Review | CONSULTANT RESPONSE | Calculated | `=IF($S{r}="","",IF($U{r}="",$I$6,$U{r})-$S{r})` |
| Z | Overdue Days | CONSULTANT RESPONSE | Calculated | `=IF(OR($S{r}="",$U{r}<>""),"",IF($I$6-$S{r}>IF(OR($C{r}="",$C{r}=0),$I$4,$I$5),$I$6-$S{r}-IF(OR($C{r}="",$C{r}=0),$I$4,$I$5),""))` |
| AA | Clear Copy | REMARKS | Input |  |
| AB | BBS | REMARKS | Input |  |
| AC | Remarks | REMARKS | Input |  |

## As Built log (sheet "AB Log")

Added 20 Nov 2026 (D41, ADR-0015): the As Built template is **exactly the Shop Drawing template** above (same columns A-AC,
formulas, header cells C3-C6 / I3-I5, review days I4 / I5, Lists, Overdue Days as written); only the log sheet is named
`AB Log` (the importer also accepts `As Built Log`, `As-Built Log`, `AsBuilt Log`, `As Built`, `As-Built`). Profile `unified-ab` v1.

## Material Submittal log (sheet "MS Log")

| Col | Header (row 9) | Group | Type | Rule / formula (row 10; `$B$10` anchors are the first data row) |
|---|---|---|---|---|
| A | SN | IDENTIFICATION | Calculated | `=IF($B{r}="","",COUNTA($B$10:$B{r}))` |
| B | Submittal Ref. No. | IDENTIFICATION | Input |  |
| C | Rev. | IDENTIFICATION | Input |  |
| D | Latest / Superseded | IDENTIFICATION | Calculated | `=IF($B{r}="","",IF($U{r}="TR","X",IF(COUNTIFS($B$10:$B$1509,$B{r},$C$10:$C$1509,">"&$C{r})>0,"S","L")))` |
| E | Link to Folder | IDENTIFICATION | Input |  |
| F | Discipline | CLASSIFICATION | Calculated | `=IF($H{r}="","",IFERROR(VLOOKUP(INDEX(Lists!$F$2:$F$192,MATCH($H{r},Lists!$G$2:$G$192,0)),Lists!$B$2:$E$47,4,FALSE),"?"))` |
| G | Group | CLASSIFICATION | Calculated | `=IF($H{r}="","",IFERROR(VLOOKUP(INDEX(Lists!$F$2:$F$192,MATCH($H{r},Lists!$G$2:$G$192,0)),Lists!$B$2:$C$47,2,FALSE),"Check item"))` |
| H | Material Item | CLASSIFICATION | Input |  |
| I | Material Description | DESCRIPTION | Input |  |
| J | Manufacturer | MATERIAL SOURCE | Input |  |
| K | Subcontractor | MATERIAL SOURCE | Input |  |
| L | Subcon Transmittal No. | MATERIAL SOURCE | Input |  |
| M | Date Received from Subcon | MATERIAL SOURCE | Input |  |
| N | Aconex / Workflow Ref. | SUBMISSION | Input |  |
| O | Planned Submission Date | SUBMISSION | Input |  |
| P | Date Submitted | SUBMISSION | Input |  |
| Q | Submission Delay (days) | SUBMISSION | Calculated | `=IF($O{r}="","",IF($P{r}="",IF($I$6>$O{r},$I$6-$O{r},""),$P{r}-$O{r}))` |
| R | Due Date | SUBMISSION | Calculated | `=IF($P{r}="","",$P{r}+IF(OR($C{r}="",$C{r}=0),$I$4,$I$5))` |
| S | Date Returned | CONSULTANT RESPONSE | Input |  |
| T | Consultant Response Ref. | CONSULTANT RESPONSE | Input |  |
| U | Consultant Code | CONSULTANT RESPONSE | Input |  |
| V | Status | CONSULTANT RESPONSE | Calculated | `=IF($U{r}<>"",$U{r},IF($P{r}<>"","UR",IF($O{r}<>"","NS","")))` |
| W | Status Description | CONSULTANT RESPONSE | Calculated | `=IF($V{r}="","",IFERROR(VLOOKUP($V{r},Lists!$J$2:$L$9,2,FALSE),""))` |
| X | Days Under Review | CONSULTANT RESPONSE | Calculated | `=IF($P{r}="","",IF($S{r}="",$I$6,$S{r})-$P{r})` |
| Y | Overdue Days | CONSULTANT RESPONSE | Calculated | `=IF(OR($P{r}="",$S{r}<>""),"",IF($I$6-$P{r}>IF(OR($C{r}="",$C{r}=0),$I$4,$I$5),$I$6-$P{r}-IF(OR($C{r}="",$C{r}=0),$I$4,$I$5),""))` |
| Z | Next Action | CONSULTANT RESPONSE | Calculated | `=IF($V{r}="","",IFERROR(VLOOKUP($V{r},Lists!$J$2:$L$9,3,FALSE),""))` |
| AA | Sample Required | SAMPLE & SUSTAINABILITY | Input |  |
| AB | Sample Ref. / Location | SAMPLE & SUSTAINABILITY | Input |  |
| AC | Sustainability Review | SAMPLE & SUSTAINABILITY | Input |  |
| AD | Transmittal to Subcon | CLOSE-OUT | Input |  |
| AE | Date Sent to Subcon | CLOSE-OUT | Input |  |
| AF | Remarks | CLOSE-OUT | Input |  |

Note: in this copy of the Shop Drawing template the formulas start at row 78 (copy mistake). Real project files have them in every data row; formulas above were taken from row 78.
