/**
 * Fixed vocabulary of the unified templates (docs/05 §2, §4). These are the template's own code sets, not project data:
 * which status counts as approved, the review days and the code lists are per project (`ProjectSettings`).
 */

/**
 * Which log a row belongs to: Shop Drawing (`SD Log`), Material Submittal (`MS Log`) or As Built (`AB Log`, ADR-0015).
 * Log types are never combined (D40): every KPI, register and snapshot is for one log type.
 */
export type LogType = 'SD' | 'MS' | 'AB';
export const LOG_TYPES: readonly LogType[] = ['SD', 'MS', 'AB'];

/** "Shop Drawings", "Materials", "As Built": the name of a log wherever a screen or an export shows it. */
export const LOG_TYPE_NAMES: Readonly<Record<LogType, string>> = { SD: 'Shop Drawings', MS: 'Materials', AB: 'As Built' };

/**
 * The log inside a sentence ("no Shop Drawing submittals", "looks like a Material log"): singular on purpose, where
 * `LOG_TYPE_NAMES` is the heading.
 */
export const LOG_TYPE_SINGULAR_NAMES: Readonly<Record<LogType, string>> = { SD: 'Shop Drawing', MS: 'Material', AB: 'As Built' };

/** Template family of a log type: As Built uses exactly the Shop Drawing template (columns and rules, D41). */
export type TemplateKind = 'SD' | 'MS';

const TEMPLATE_OF: Readonly<Record<LogType, TemplateKind>> = { SD: 'SD', MS: 'MS', AB: 'SD' };

export function templateKindOf(logType: LogType): TemplateKind {
  return TEMPLATE_OF[logType];
}

/** True for the logs built on the Shop Drawing template (SD, AB): Category column, locations, clear copy, BBS. */
export function usesShopDrawingTemplate(logType: LogType): boolean {
  return templateKindOf(logType) === 'SD';
}

/** L = latest revision, S = superseded by a higher Rev. of the same Ref., X = terminated (status TR). */
export type RevisionState = 'L' | 'S' | 'X';
export const REVISION_STATES: readonly RevisionState[] = ['L', 'S', 'X'];

/** A consultant code as entered in the log, after normalising ("Code 2" -> B, "4" -> E, "W" -> TR). */
export type ConsultantCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'TR';
export const CONSULTANT_CODES: readonly ConsultantCode[] = ['A', 'B', 'C', 'D', 'E', 'TR'];

/**
 * Status of a row: the consultant code, else UR (submitted, no code) or NS (planned, not submitted).
 * A row with neither date nor code has no status (null): it is in the Total only.
 */
export type Status = ConsultantCode | 'UR' | 'NS';
export const STATUSES: readonly Status[] = ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS'];

/**
 * KPI bucket of a status. Which status falls in which bucket is project data (`StatusCodeDefinition.category`);
 * unified v1: A+B APPROVED, UR UNDER_REVIEW, C+D REJECTED (Revise / Rejected), NS NOT_SUBMITTED, E+TR OTHER.
 */
export type KpiCategory = 'APPROVED' | 'UNDER_REVIEW' | 'REJECTED' | 'NOT_SUBMITTED' | 'OTHER';

/** Where a row came from: the unified template or a transitional legacy log (ADR-0011). */
export type RowSource = 'UNIFIED' | 'LEGACY';

/** Overdue Days is read from the Excel (unified) or calculated by `calculatedOverdueDays` (legacy, ADR-0011). */
export type OverdueSource = 'EXCEL' | 'CALCULATED';

/** Discipline / group / category shown for a value the project's Lists do not know (docs/05 §4 rule 8). */
export const UNKNOWN_CLASSIFICATION = '?';

/** Breakdown key for a blank Subcontractor (docs/05 §10.2). */
export const NO_SUBCONTRACTOR = '(none)';

/** Breakdown key for a blank Location 2 – Building / Block (docs/05 §10.4). */
export const LOCATION_NOT_SET = '(not set)';
